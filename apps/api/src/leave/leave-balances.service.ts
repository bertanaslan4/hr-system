import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, inArray, sql, sum } from 'drizzle-orm';
import { DatabaseService } from '../db/database.service.js';
import { employees, leaveBalances, leaveRequests, leaveTypes } from '../db/schema.js';
import type { UpsertBalanceInput } from './leave-balances.dto.js';

@Injectable()
export class LeaveBalancesService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  // Bir çalışanın bir yıldaki tüm izin türleri için bakiye özeti. Bakiye kaydı olmayan türler 0 gün ile gelir.
  async listForEmployee(companyId: string, employeeId: string, year: number) {
    await this.assertEmployee(companyId, employeeId);
    const types = await this.db
      .select()
      .from(leaveTypes)
      .where(eq(leaveTypes.companyId, companyId))
      .orderBy(leaveTypes.name);
    const balances = await this.db
      .select()
      .from(leaveBalances)
      .where(and(eq(leaveBalances.employeeId, employeeId), eq(leaveBalances.year, year)));
    const pending = await this.db
      .select({ leaveTypeId: leaveRequests.leaveTypeId, total: sum(leaveRequests.days) })
      .from(leaveRequests)
      .where(and(eq(leaveRequests.employeeId, employeeId), inArray(leaveRequests.status, ['pending', 'manager_approved'])))
      .groupBy(leaveRequests.leaveTypeId);

    return types.map((t) => {
      const balance = balances.find((b) => b.leaveTypeId === t.id);
      const pendingDays = Number(pending.find((p) => p.leaveTypeId === t.id)?.total ?? 0);
      const totalDays = balance?.totalDays ?? 0;
      const usedDays = balance?.usedDays ?? 0;
      return {
        leaveTypeId: t.id,
        leaveTypeName: t.name,
        hasRecord: Boolean(balance),
        totalDays,
        usedDays,
        pendingDays,
        remainingDays: totalDays - usedDays - pendingDays,
      };
    });
  }

  // İK tanımlı toplam hakkı ayarlar. Kullanılmış günden küçük olamaz; yoksa oluşturulur.
  async upsert(companyId: string, input: UpsertBalanceInput) {
    await this.assertEmployee(companyId, input.employeeId);
    const [leaveType] = await this.db
      .select({ id: leaveTypes.id })
      .from(leaveTypes)
      .where(and(eq(leaveTypes.id, input.leaveTypeId), eq(leaveTypes.companyId, companyId)))
      .limit(1);
    if (!leaveType) throw new NotFoundException('İzin türü bulunamadı');

    const [existing] = await this.db
      .select()
      .from(leaveBalances)
      .where(
        and(
          eq(leaveBalances.employeeId, input.employeeId),
          eq(leaveBalances.leaveTypeId, input.leaveTypeId),
          eq(leaveBalances.year, input.year),
        ),
      )
      .limit(1);
    if (existing && input.totalDays < existing.usedDays) {
      throw new BadRequestException(`Toplam hak kullanılan günden (${existing.usedDays}) az olamaz`);
    }

    const [saved] = await this.db
      .insert(leaveBalances)
      .values({
        employeeId: input.employeeId,
        leaveTypeId: input.leaveTypeId,
        year: input.year,
        totalDays: input.totalDays,
      })
      .onConflictDoUpdate({
        target: [leaveBalances.employeeId, leaveBalances.leaveTypeId, leaveBalances.year],
        set: { totalDays: input.totalDays, updatedAt: sql`now()` },
      })
      .returning();
    return saved;
  }

  private async assertEmployee(companyId: string, employeeId: string) {
    const [row] = await this.db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)))
      .limit(1);
    if (!row) throw new NotFoundException('Çalışan bulunamadı');
  }
}
