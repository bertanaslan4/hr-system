import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, between, desc, eq, gte, inArray, lte, or, sql, sum } from 'drizzle-orm';
import type { Actor, EmployeeActor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { employees, leaveBalances, leaveRequests, leaveTypes, publicHolidays } from '../db/schema.js';
import type { CreateLeaveRequestInput } from './leave.dto.js';
import { notifyCompanyRoles, notifyEmployeeUsers } from '../notifications/notify.js';

// Karar bekleyen (henüz son onaylanmamış) talepler: bakiyeden ayrılmış sayılır.
const OPEN_STATUSES = ['pending', 'manager_approved'] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

// Takvim günü, iki uç dahil. (Yıllık izin İş Kanunu'nda takvim günü üzerinden sayılır.)
export function inclusiveDays(startDate: string, endDate: string): number {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  return Math.round((end - start) / DAY_MS) + 1;
}

// Bugünün tarihi (Türkiye saati), YYYY-MM-DD.
export function istanbulToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
}

// Hafta sonu (cumartesi, pazar) veya tatil olmayan günlerin sayısı. Hafta içi çalışıldığı varsayılır.
export function countWorkingDays(startDate: string, endDate: string, holidays: Set<string>): number {
  let count = 0;
  const day = new Date(`${startDate}T00:00:00Z`);
  const last = Date.parse(`${endDate}T00:00:00Z`);
  for (; day.getTime() <= last; day.setUTCDate(day.getUTCDate() + 1)) {
    const dow = day.getUTCDay();
    const iso = day.toISOString().slice(0, 10);
    if (dow !== 0 && dow !== 6 && !holidays.has(iso)) count++;
  }
  return count;
}

@Injectable()
export class LeaveService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  // İzin türleri ve (çalışan hesabıysa) bu yılki kalan bakiye. Bekleyen talepler kalandan düşülür.
  async listLeaveTypes(actor: Actor) {
    const types = await this.db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.companyId, actor.companyId))
      .orderBy(leaveTypes.name);
    if (!actor.employeeId) {
      return types.map((t) => ({ id: t.id, name: t.name, paid: t.paid, excludeNonWorkingDays: t.excludeNonWorkingDays, remainingDays: null as number | null }));
    }
    const year = Number(istanbulToday().slice(0, 4));
    const balances = await this.db
      .select()
      .from(leaveBalances)
      .where(and(eq(leaveBalances.employeeId, actor.employeeId), eq(leaveBalances.year, year)));
    const pending = await this.db
      .select({ leaveTypeId: leaveRequests.leaveTypeId, total: sum(leaveRequests.days) })
      .from(leaveRequests)
      .where(and(eq(leaveRequests.employeeId, actor.employeeId), inArray(leaveRequests.status, [...OPEN_STATUSES])))
      .groupBy(leaveRequests.leaveTypeId);
    return types.map((t) => {
      const balance = balances.find((b) => b.leaveTypeId === t.id);
      const reserved = Number(pending.find((p) => p.leaveTypeId === t.id)?.total ?? 0);
      return {
        id: t.id,
        name: t.name,
        paid: t.paid,
        excludeNonWorkingDays: t.excludeNonWorkingDays,
        remainingDays: balance ? balance.totalDays - balance.usedDays - reserved : null,
      };
    });
  }

  async create(actor: EmployeeActor, input: CreateLeaveRequestInput) {
    const [leaveType] = await this.db
      .select()
      .from(leaveTypes)
      .where(and(eq(leaveTypes.id, input.leaveTypeId), eq(leaveTypes.companyId, actor.companyId)))
      .limit(1);
    if (!leaveType) throw new NotFoundException('İzin türü bulunamadı');

    const days = leaveType.excludeNonWorkingDays
      ? await this.countWorkingDaysFor(actor.companyId, input.startDate, input.endDate)
      : inclusiveDays(input.startDate, input.endDate);
    if (days <= 0) {
      throw new BadRequestException('Seçilen tarihler çalışma günü içermiyor');
    }
    const year = Number(input.startDate.slice(0, 4));

    // Aynı tarihlerde bekleyen veya onaylı talep varsa çakışma.
    const [overlap] = await this.db
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, actor.employeeId),
          sql`${leaveRequests.status} in ('pending', 'manager_approved', 'approved')`,
          lte(leaveRequests.startDate, input.endDate),
          gte(leaveRequests.endDate, input.startDate),
        ),
      )
      .limit(1);
    if (overlap) throw new ConflictException('Bu tarihlerde bekleyen veya onaylı bir talep var');

    // Bakiye takip ediliyorsa: kullanılan + bekleyen talepler dahil yeterli mi?
    const [balance] = await this.db
      .select()
      .from(leaveBalances)
      .where(
        and(
          eq(leaveBalances.employeeId, actor.employeeId),
          eq(leaveBalances.leaveTypeId, leaveType.id),
          eq(leaveBalances.year, year),
        ),
      )
      .limit(1);
    if (!balance && leaveType.defaultDays > 0) {
      throw new UnprocessableEntityException(`${year} yılı için bu izin türünde bakiye tanımlı değil`);
    }
    if (balance) {
      const [pending] = await this.db
        .select({ total: sum(leaveRequests.days) })
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.employeeId, actor.employeeId),
            eq(leaveRequests.leaveTypeId, leaveType.id),
            inArray(leaveRequests.status, [...OPEN_STATUSES]),
          ),
        );
      const reserved = Number(pending?.total ?? 0);
      const remaining = balance.totalDays - balance.usedDays - reserved;
      if (days > remaining) {
        throw new UnprocessableEntityException(`Yetersiz bakiye: kalan ${remaining} gün, talep ${days} gün`);
      }
    }

    const [created] = await this.db
      .insert(leaveRequests)
      .values({
        companyId: actor.companyId,
        employeeId: actor.employeeId,
        leaveTypeId: leaveType.id,
        startDate: input.startDate,
        endDate: input.endDate,
        days,
        reason: input.reason,
      })
      .returning();

    // Yeni talep: doğrudan yöneticiye bildirim.
    const [requester] = await this.db
      .select({ name: employees.fullName, managerId: employees.managerId })
      .from(employees)
      .where(eq(employees.id, actor.employeeId))
      .limit(1);
    if (requester?.managerId) {
      await notifyEmployeeUsers(this.db, actor.companyId, requester.managerId, {
        type: 'leave_requested',
        title: 'Yeni izin talebi',
        body: `${requester.name} · ${leaveType.name} · ${days} gün (${input.startDate} – ${input.endDate})`,
      });
    }
    return created;
  }

  // Görünürlük: çalışan yalnızca kendi ve doğrudan ekibinin taleplerini görür;
  // İK ve patron şirket genelini görür (patron salt okunur).
  private async countWorkingDaysFor(companyId: string, startDate: string, endDate: string): Promise<number> {
    const holidays = await this.db
      .select({ holidayDate: publicHolidays.holidayDate })
      .from(publicHolidays)
      .where(and(eq(publicHolidays.companyId, companyId), between(publicHolidays.holidayDate, startDate, endDate)));
    return countWorkingDays(startDate, endDate, new Set(holidays.map((h) => h.holidayDate)));
  }

  // Talep sahibi iptal eder. Bekleyen talep her zaman iptal edilebilir; onaylı talep yalnızca henüz başlamadıysa
  // iptal edilir ve kullanılan bakiye geri eklenir.
  async cancel(actor: EmployeeActor, requestId: string) {
    return this.db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.id, requestId),
            eq(leaveRequests.companyId, actor.companyId),
            eq(leaveRequests.employeeId, actor.employeeId),
          ),
        )
        .for('update')
        .limit(1);
      if (!request) throw new NotFoundException('İzin talebi bulunamadı');

      if (request.status === 'approved') {
        if (request.startDate <= istanbulToday()) {
          throw new ConflictException('Başlamış veya geçmiş bir izin iptal edilemez');
        }
        const year = Number(request.startDate.slice(0, 4));
        const [balance] = await tx
          .select()
          .from(leaveBalances)
          .where(
            and(
              eq(leaveBalances.employeeId, request.employeeId),
              eq(leaveBalances.leaveTypeId, request.leaveTypeId),
              eq(leaveBalances.year, year),
            ),
          )
          .for('update')
          .limit(1);
        if (balance) {
          await tx
            .update(leaveBalances)
            .set({ usedDays: Math.max(0, balance.usedDays - request.days), updatedAt: new Date() })
            .where(eq(leaveBalances.id, balance.id));
        }
      } else if (request.status !== 'pending' && request.status !== 'manager_approved') {
        throw new ConflictException(`Talep zaten ${request.status} durumda`);
      }

      const [updated] = await tx
        .update(leaveRequests)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(leaveRequests.id, requestId))
        .returning();

      // İptal: talep sahibinin yöneticisine bildirim.
      const [owner] = await tx
        .select({ name: employees.fullName, managerId: employees.managerId })
        .from(employees)
        .where(eq(employees.id, request.employeeId))
        .limit(1);
      if (owner?.managerId) {
        await notifyEmployeeUsers(tx, actor.companyId, owner.managerId, {
          type: 'leave_cancelled',
          title: 'İzin talebi iptal edildi',
          body: `${owner.name} · ${request.startDate} – ${request.endDate}`,
        });
      }
      return updated;
    });
  }

  async list(actor: Actor, status?: 'pending' | 'manager_approved' | 'approved' | 'rejected' | 'cancelled') {
    const conditions = [eq(leaveRequests.companyId, actor.companyId)];
    if (status) conditions.push(eq(leaveRequests.status, status));
    if (actor.role === 'employee') {
      if (!actor.employeeId) return [];
      conditions.push(
        or(eq(leaveRequests.employeeId, actor.employeeId), eq(employees.managerId, actor.employeeId))!,
      );
    }

    const rows = await this.db
      .select({
        id: leaveRequests.id,
        status: leaveRequests.status,
        startDate: leaveRequests.startDate,
        endDate: leaveRequests.endDate,
        days: leaveRequests.days,
        reason: leaveRequests.reason,
        createdAt: leaveRequests.createdAt,
        decidedAt: leaveRequests.decidedAt,
        employeeId: employees.id,
        employeeName: employees.fullName,
        employeeTitle: employees.title,
        managerId: employees.managerId,
        leaveTypeId: leaveTypes.id,
        leaveTypeName: leaveTypes.name,
      })
      .from(leaveRequests)
      .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
      .where(and(...conditions))
      .orderBy(desc(leaveRequests.createdAt));

    // Onay düğmesini yalnızca yönetici görsün diye canDecide hesaplanır; managerId dışarı çıkmaz.
    return rows.map(({ managerId, ...row }) => ({
      ...row,
      canCancel:
        row.employeeId === actor.employeeId &&
        (row.status === 'pending' ||
          row.status === 'manager_approved' ||
          (row.status === 'approved' && row.startDate > istanbulToday())),
      // Yönetici ilk aşamada (pending), İK son aşamada (manager_approved) karar verir.
      // Yöneticisi olmayan çalışanın talebinde İK tek aşamada karar verir.
      canDecide:
        (row.status === 'pending' &&
          actor.role !== 'boss' &&
          actor.employeeId !== null &&
          managerId === actor.employeeId) ||
        (actor.role === 'hr' && (row.status === 'manager_approved' || (row.status === 'pending' && managerId === null))),
    }));
  }

  // Çok aşamalı onay: yönetici ilk karar verir (pending -> manager_approved), İK son kararı verir
  // (manager_approved -> approved). Yöneticisi olmayan çalışanın talebinde İK tek aşamada karar verir.
  // Yönetici reddederse talep doğrudan reddedilir.
  async approve(actor: Actor, requestId: string) {
    return this.decide(actor, requestId, 'approved');
  }

  async reject(actor: Actor, requestId: string) {
    return this.decide(actor, requestId, 'rejected');
  }

  private async decide(actor: Actor, requestId: string, decision: 'approved' | 'rejected') {
    return this.db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(leaveRequests)
        .where(and(eq(leaveRequests.id, requestId), eq(leaveRequests.companyId, actor.companyId)))
        .for('update')
        .limit(1);
      if (!request) throw new NotFoundException('İzin talebi bulunamadı');

      const [employee] = await tx
        .select({ managerId: employees.managerId })
        .from(employees)
        .where(eq(employees.id, request.employeeId))
        .limit(1);
      const managerId = employee?.managerId ?? null;
      const isManager = actor.employeeId !== null && managerId === actor.employeeId;
      const isHr = actor.role === 'hr';

      let stage: 'manager' | 'final';
      if (request.status === 'pending') {
        if (isManager) {
          stage = 'manager';
        } else if (managerId === null && isHr) {
          stage = 'final';
        } else {
          throw new ForbiddenException(
            managerId === null ? 'Bu talebi yalnızca İK onaylayabilir' : 'Yalnızca doğrudan yönetici karar verebilir',
          );
        }
      } else if (request.status === 'manager_approved') {
        if (!isHr) throw new ForbiddenException('Yönetici onayı alındı; son karar İK tarafından verilir');
        stage = 'final';
      } else {
        throw new ConflictException(`Talep zaten ${request.status} durumda`);
      }

      // Yönetici onayı: talep İK'ya geçer, bakiye henüz düşülmez.
      if (stage === 'manager' && decision === 'approved') {
        const [updated] = await tx
          .update(leaveRequests)
          .set({
            status: 'manager_approved',
            managerDecidedBy: actor.employeeId,
            managerDecidedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(and(eq(leaveRequests.id, requestId), eq(leaveRequests.status, 'pending')))
          .returning();
        if (updated) {
          await notifyCompanyRoles(tx, actor.companyId, ['hr'], {
            type: 'leave_pending_hr',
            title: 'Yönetici onayladı, İK onayı bekliyor',
            body: `${request.startDate} – ${request.endDate} (${request.days} gün)`,
          });
        }
        return updated;
      }

      // Son karar: İK onayı, İK reddi veya yöneticinin reddi.
      if (decision === 'approved') {
        const year = Number(request.startDate.slice(0, 4));
        const [leaveType] = await tx
          .select({ defaultDays: leaveTypes.defaultDays })
          .from(leaveTypes)
          .where(eq(leaveTypes.id, request.leaveTypeId))
          .limit(1);
        const [balance] = await tx
          .select()
          .from(leaveBalances)
          .where(
            and(
              eq(leaveBalances.employeeId, request.employeeId),
              eq(leaveBalances.leaveTypeId, request.leaveTypeId),
              eq(leaveBalances.year, year),
            ),
          )
          .for('update')
          .limit(1);
        if (!balance && leaveType && leaveType.defaultDays > 0) {
          throw new UnprocessableEntityException(`${year} yılı için bu izin türünde bakiye tanımlı değil`);
        }
        if (balance) {
          const remaining = balance.totalDays - balance.usedDays;
          if (request.days > remaining) {
            throw new UnprocessableEntityException(
              `Yetersiz bakiye: kalan ${remaining} gün, talep ${request.days} gün`,
            );
          }
          await tx
            .update(leaveBalances)
            .set({ usedDays: balance.usedDays + request.days, updatedAt: new Date() })
            .where(eq(leaveBalances.id, balance.id));
        }
      }

      const [updated] = await tx
        .update(leaveRequests)
        .set({
          status: decision,
          decidedBy: actor.employeeId,
          decidedAt: new Date(),
          ...(stage === 'manager' ? { managerDecidedBy: actor.employeeId, managerDecidedAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(leaveRequests.id, requestId),
            inArray(leaveRequests.status, ['pending', 'manager_approved']),
          ),
        )
        .returning();

      // Son karar: talep sahibine bildirim.
      if (updated) {
        await notifyEmployeeUsers(tx, actor.companyId, request.employeeId, {
          type: 'leave_decided',
          title: decision === 'approved' ? 'İzin talebiniz onaylandı' : 'İzin talebiniz reddedildi',
          body: `${request.startDate} – ${request.endDate} (${request.days} gün)`,
        });
      }
      return updated;
    });
  }
}
