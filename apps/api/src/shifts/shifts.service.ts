import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, between, eq, lte, gte, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Actor } from '../common/actor.js';
import { notifyEmployeeUsers } from '../notifications/notify.js';
import { DatabaseService } from '../db/database.service.js';
import { employees, leaveRequests, shiftAssignments, shiftTemplates } from '../db/schema.js';
import type { z } from 'zod';
import type { createShiftTemplateSchema, upsertAssignmentSchema } from './shifts.dto.js';

type CreateTemplate = z.infer<typeof createShiftTemplateSchema>;
type UpsertAssignment = z.infer<typeof upsertAssignmentSchema>;

@Injectable()
export class ShiftsService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  listTemplates(actor: Actor) {
    return this.db
      .select()
      .from(shiftTemplates)
      .where(eq(shiftTemplates.companyId, actor.companyId))
      .orderBy(asc(shiftTemplates.startTime), asc(shiftTemplates.name));
  }

  async createTemplate(actor: Actor, input: CreateTemplate) {
    const [existing] = await this.db
      .select({ id: shiftTemplates.id })
      .from(shiftTemplates)
      .where(and(eq(shiftTemplates.companyId, actor.companyId), eq(shiftTemplates.name, input.name)))
      .limit(1);
    if (existing) throw new ConflictException('Bu adda bir vardiya şablonu zaten var');

    const [created] = await this.db
      .insert(shiftTemplates)
      .values({ companyId: actor.companyId, name: input.name, startTime: input.startTime, endTime: input.endTime })
      .returning();
    return created;
  }

  // Görünürlük: İK ve patron tüm şirketi; çalışan kendini ve doğrudan ekibini görür.
  async listAssignments(actor: Actor, from: string, to: string) {
    const conditions = [
      eq(shiftAssignments.companyId, actor.companyId),
      between(shiftAssignments.workDate, from, to),
    ];
    if (actor.role === 'employee') {
      if (!actor.employeeId) return [];
      conditions.push(
        or(eq(shiftAssignments.employeeId, actor.employeeId), eq(employees.managerId, actor.employeeId))!,
      );
    }

    return this.db
      .select({
        id: shiftAssignments.id,
        employeeId: shiftAssignments.employeeId,
        employeeName: employees.fullName,
        workDate: shiftAssignments.workDate,
        templateId: shiftTemplates.id,
        templateName: shiftTemplates.name,
        startTime: shiftTemplates.startTime,
        endTime: shiftTemplates.endTime,
      })
      .from(shiftAssignments)
      .innerJoin(employees, eq(employees.id, shiftAssignments.employeeId))
      .innerJoin(shiftTemplates, eq(shiftTemplates.id, shiftAssignments.templateId))
      .where(and(...conditions))
      .orderBy(asc(shiftAssignments.workDate), asc(employees.fullName));
  }

  // Yalnızca İK. templateId null ise atama silinir. Onaylı izin gününe vardiya konamaz.
  async upsertAssignment(actor: Actor, input: UpsertAssignment) {
    const [employee] = await this.db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.id, input.employeeId), eq(employees.companyId, actor.companyId)))
      .limit(1);
    if (!employee) throw new NotFoundException('Çalışan bulunamadı');

    if (input.templateId === null) {
      await this.db
        .delete(shiftAssignments)
        .where(
          and(
            eq(shiftAssignments.employeeId, input.employeeId),
            eq(shiftAssignments.workDate, input.workDate),
          ),
        );
      return { removed: true };
    }

    const [template] = await this.db
      .select({ id: shiftTemplates.id })
      .from(shiftTemplates)
      .where(and(eq(shiftTemplates.id, input.templateId), eq(shiftTemplates.companyId, actor.companyId)))
      .limit(1);
    if (!template) throw new NotFoundException('Vardiya şablonu bulunamadı');

    const [onLeave] = await this.db
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, input.employeeId),
          eq(leaveRequests.status, 'approved'),
          lte(leaveRequests.startDate, input.workDate),
          gte(leaveRequests.endDate, input.workDate),
        ),
      )
      .limit(1);
    if (onLeave) throw new ConflictException('Çalışan o gün onaylı izinde');

    const [saved] = await this.db
      .insert(shiftAssignments)
      .values({
        companyId: actor.companyId,
        employeeId: input.employeeId,
        templateId: input.templateId,
        workDate: input.workDate,
      })
      .onConflictDoUpdate({
        target: [shiftAssignments.employeeId, shiftAssignments.workDate],
        set: { templateId: input.templateId, updatedAt: sql`now()` },
      })
      .returning();

    await notifyEmployeeUsers(this.db, actor.companyId, input.employeeId, {
      type: 'shift_assigned',
      title: 'Vardiya ataması',
      body: `${input.workDate} tarihine vardiya atandı`,
    });
    return saved;
  }
}
