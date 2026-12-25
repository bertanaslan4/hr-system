import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, gte, ne, sql, sum } from 'drizzle-orm';
import { DatabaseService } from '../db/database.service.js';
import { companies, employees, loginEvents, plans, users } from '../db/schema.js';
import { istanbulToday } from '../leave/leave.service.js';
import type { CreatePlanInput, UpdateCompanyInput, UpdatePlanInput } from './admin.dto.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Süper admin şirketleri: platform kaydı (Saha İK Platform) listelenmez.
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
