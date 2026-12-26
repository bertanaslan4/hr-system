import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, gte, ne, sql, sum } from 'drizzle-orm';
import { DatabaseService } from '../db/database.service.js';
import { hashPassword } from '../auth/password.js';
import { companies, companyModules, employees, loginEvents, plans, users } from '../db/schema.js';
import { ensureCompanyModules, moduleStates } from '../modules/company-modules.js';
import { CORE_MODULES, isModuleKey, MODULE_KEYS, type ModuleKey } from '../modules/module-keys.js';
import { istanbulToday } from '../leave/leave.service.js';
import type {
  CreateCompanyInput,
  CreatePlanInput,
  CreateHrUserInput,
  UpdateCompanyInput,
  UpdateCompanyModulesInput,
  UpdateCompanyUserInput,
  UpdatePlanInput,
} from './admin.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Süper admin şirketleri: platform kaydı (b-HR Platform) listelenmez.
const notPlatformCompany = sql`not exists (select 1 from ${users} where ${users.companyId} = ${companies.id} and ${users.role} = 'platform_admin')`;

function isUniqueViolation(err: unknown): boolean {
  const code = (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
  return code === '23505';
}

@Injectable()
export class AdminService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  // Genel bakış: kullanıcı, şirket, paket gelirleri ve son 30 günün günlük aktif kullanıcıları.
  async overview() {
    const today = istanbulToday();
    const since = new Date(Date.now() - 30 * DAY_MS);
    const dayExpr = sql<string>`to_char(${loginEvents.createdAt} at time zone 'Europe/Istanbul', 'YYYY-MM-DD')`;

    const series = await this.db
      .select({ day: dayExpr, activeUsers: sql<number>`count(distinct ${loginEvents.userId})::int` })
      .from(loginEvents)
      .where(gte(loginEvents.createdAt, since))
      .groupBy(dayExpr)
      .orderBy(dayExpr);

    const [monthly] = await this.db
      .select({ total: sql<number>`count(distinct ${loginEvents.userId})::int` })
      .from(loginEvents)
      .where(gte(loginEvents.createdAt, since));

    const statusRows = await this.db
      .select({ status: companies.subscriptionStatus, total: count() })
      .from(companies)
      .where(notPlatformCompany)
      .groupBy(companies.subscriptionStatus);
    const byStatus: Record<string, number> = { trial: 0, active: 0, suspended: 0 };
    for (const row of statusRows) byStatus[row.status] = Number(row.total);

    const [memberCount] = await this.db
      .select({ total: count() })
      .from(users)
      .where(ne(users.role, 'platform_admin'));
    const [employeeCount] = await this.db
      .select({ total: count() })
      .from(employees)
      .where(eq(employees.status, 'active'));

    const [mrr] = await this.db
      .select({ total: sum(plans.monthlyPriceKurus) })
      .from(companies)
      .innerJoin(plans, eq(plans.id, companies.planId))
      .where(and(eq(companies.subscriptionStatus, 'active'), notPlatformCompany));

    return {
      today,
      dailyActiveUsers: series.find((d) => d.day === today)?.activeUsers ?? 0,
      monthlyActiveUsers: Number(monthly?.total ?? 0),
      companies: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus },
      members: { users: Number(memberCount?.total ?? 0), activeEmployees: Number(employeeCount?.total ?? 0) },
      monthlyRecurringKurus: Number(mrr?.total ?? 0),
      series,
    };
  }

  // Şirket tablosu: paket, durum, çalışan ve kullanıcı sayıları, son 30 gün aktif kullanıcı, son giriş.
  async listCompanies() {
    return this.db
      .select({
        id: companies.id,
        name: companies.name,
        status: companies.subscriptionStatus,
        planId: companies.planId,
        planName: plans.name,
        createdAt: companies.createdAt,
        employeeCount: sql<number>`(select count(*)::int from ${employees} where ${employees.companyId} = ${companies.id} and ${employees.status} = 'active')`,
        userCount: sql<number>`(select count(*)::int from ${users} where ${users.companyId} = ${companies.id} and ${users.role} <> 'platform_admin')`,
        activeUsers30d: sql<number>`(select count(distinct ${loginEvents.userId})::int from ${loginEvents} where ${loginEvents.companyId} = ${companies.id} and ${loginEvents.createdAt} >= now() - interval '30 days')`,
        lastLoginAt: sql<Date | null>`(select max(${loginEvents.createdAt}) from ${loginEvents} where ${loginEvents.companyId} = ${companies.id})`,
      })
      .from(companies)
      .leftJoin(plans, eq(plans.id, companies.planId))
      .where(notPlatformCompany)
      .orderBy(companies.name);
  }

  async updateCompany(companyId: string, input: UpdateCompanyInput) {
    if (input.planId) {
      const [plan] = await this.db.select({ id: plans.id }).from(plans).where(eq(plans.id, input.planId)).limit(1);
      if (!plan) throw new NotFoundException('Paket bulunamadı');
    }
    const values: Partial<typeof companies.$inferInsert> = { updatedAt: new Date() };
    if (input.planId !== undefined) values.planId = input.planId;
    if (input.subscriptionStatus !== undefined) values.subscriptionStatus = input.subscriptionStatus;
    const [updated] = await this.db.update(companies).set(values).where(eq(companies.id, companyId)).returning();
    if (!updated) throw new NotFoundException('Şirket bulunamadı');
    return updated;
  }

  // Yeni şirket: tüm modüller açık, varsa ilk İK yöneticisi (ilk girişte parola değiştirir).
  async createCompany(input: CreateCompanyInput) {
    if (input.planId) {
      const [plan] = await this.db.select({ id: plans.id }).from(plans).where(eq(plans.id, input.planId)).limit(1);
      if (!plan) throw new NotFoundException('Paket bulunamadı');
    }
    try {
      return await this.db.transaction(async (tx) => {
        const [company] = await tx
          .insert(companies)
          .values({ name: input.name, planId: input.planId })
          .returning();
        if (!company) throw new BadRequestException('Şirket oluşturulamadı');
        await ensureCompanyModules(tx, company.id);
        if (input.hr) {
          await tx.insert(users).values({
            companyId: company.id,
            email: input.hr.email,
            role: 'hr',
            passwordHash: await hashPassword(input.hr.password),
            mustChangePassword: true,
          });
        }
        return company;
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Bu e-posta ile zaten bir hesap var');
      throw err;
    }
  }

  // Şirket detayı: paket, durum, modül anahtarları ve İK yöneticileri.
  async companyDetail(companyId: string) {
    const [row] = await this.db
      .select({
        id: companies.id,
        name: companies.name,
        status: companies.subscriptionStatus,
        planId: companies.planId,
        planName: plans.name,
        createdAt: companies.createdAt,
      })
      .from(companies)
      .leftJoin(plans, eq(plans.id, companies.planId))
      .where(and(eq(companies.id, companyId), notPlatformCompany))
      .limit(1);
    if (!row) throw new NotFoundException('Şirket bulunamadı');

    const modules = await moduleStates(this.db, companyId, MODULE_KEYS);
    const hrUsers = await this.db
      .select({
        id: users.id,
        email: users.email,
        isActive: users.isActive,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.companyId, companyId), eq(users.role, 'hr')))
      .orderBy(users.email);
    return { ...row, modules, hrUsers };
  }

  // Modül açma/kapama. Çekirdek modül kapatılamaz.
  async updateCompanyModules(companyId: string, input: UpdateCompanyModulesInput) {
    await this.assertCompany(companyId);
    const entries = Object.entries(input.modules);
    for (const [key, enabled] of entries) {
      if (!isModuleKey(key)) throw new BadRequestException(`Bilinmeyen modül: ${key}`);
      if (!enabled && CORE_MODULES.includes(key as ModuleKey)) {
        throw new BadRequestException(`${key} çekirdek modül olduğu için kapatılamaz`);
      }
    }
    await this.db.transaction(async (tx) => {
      await ensureCompanyModules(tx, companyId);
      for (const [key, enabled] of entries) {
        await tx
          .update(companyModules)
          .set({ enabled, updatedAt: new Date() })
          .where(and(eq(companyModules.companyId, companyId), eq(companyModules.moduleKey, key as ModuleKey)));
      }
    });
    return moduleStates(this.db, companyId, MODULE_KEYS);
  }

  async createHrUser(companyId: string, input: CreateHrUserInput) {
    await this.assertCompany(companyId);
    try {
      const [created] = await this.db
        .insert(users)
        .values({
          companyId,
          email: input.email,
          role: 'hr',
          passwordHash: await hashPassword(input.password),
          mustChangePassword: true,
        })
        .returning({ id: users.id, email: users.email, isActive: users.isActive });
      return created;
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Bu e-posta ile zaten bir hesap var');
      throw err;
    }
  }

  async updateHrUser(companyId: string, userId: string, input: UpdateCompanyUserInput) {
    const [updated] = await this.db
      .update(users)
      .set({ isActive: input.isActive, updatedAt: new Date() })
      .where(and(eq(users.id, userId), eq(users.companyId, companyId), eq(users.role, 'hr')))
      .returning({ id: users.id, isActive: users.isActive });
    if (!updated) throw new NotFoundException('İK kullanıcısı bulunamadı');
    return updated;
  }

  // Parola sıfırlama: kullanıcı bir sonraki girişte değiştirmek zorunda; eski oturumlar geçersiz.
  async resetHrPassword(companyId: string, userId: string, password: string) {
    const [updated] = await this.db
      .update(users)
      .set({
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
        passwordChangedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, userId), eq(users.companyId, companyId), eq(users.role, 'hr')))
      .returning({ id: users.id });
    if (!updated) throw new NotFoundException('İK kullanıcısı bulunamadı');
    return { ok: true };
  }

  private async assertCompany(companyId: string) {
    const [row] = await this.db
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.id, companyId), notPlatformCompany))
      .limit(1);
    if (!row) throw new NotFoundException('Şirket bulunamadı');
  }

  // Paketler ve her pakette kaç şirket olduğu (ayrı sorguda sayılır).
  async listPlans() {
    const rows = await this.db.select().from(plans).orderBy(plans.sortOrder, plans.name);
    const counts = await this.db
      .select({ planId: companies.planId, total: count() })
      .from(companies)
      .where(notPlatformCompany)
      .groupBy(companies.planId);
    return rows.map((p) => ({
      ...p,
      companyCount: Number(counts.find((c) => c.planId === p.id)?.total ?? 0),
    }));
  }

  async createPlan(input: CreatePlanInput) {
    try {
      const [created] = await this.db.insert(plans).values(input).returning();
      return created;
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Bu kodda bir paket zaten var');
      throw err;
    }
  }

  async updatePlan(planId: string, input: UpdatePlanInput) {
    const [updated] = await this.db
      .update(plans)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(plans.id, planId))
      .returning();
    if (!updated) throw new NotFoundException('Paket bulunamadı');
    return updated;
  }
}
