import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { hashPassword } from '../auth/password.js';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import {
  assetAssignments,
  attendanceRecords,
  employees,
  leaveRequests,
  shiftAssignments,
  users,
} from '../db/schema.js';
import { istanbulToday } from '../leave/leave.service.js';
import type { CreateEmployeeInput, OffboardEmployeeInput, UpdateEmployeeInput } from './employees.dto.js';
import { assertPlanCapacity } from '../plans/plan-limits.js';

const managers = alias(employees, 'managers');

function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (typeof e === 'object' && e !== null && 'code' in e ? (e as { code: unknown }).code : undefined);
  const cause = typeof err === 'object' && err !== null && 'cause' in err ? (err as { cause: unknown }).cause : undefined;
  return code(err) === '23505' || code(cause) === '23505';
}

@Injectable()
export class EmployeesService {
  constructor(private readonly database: DatabaseService) {}

  // Görünürlük: İK ve patron şirket genelini görür; çalışan yalnızca kendini ve doğrudan ekibini görür.
  async list(actor: Actor) {
    const conditions = [eq(employees.companyId, actor.companyId)];
    if (actor.role === 'employee') {
      if (!actor.employeeId) return [];
      conditions.push(
        or(eq(employees.id, actor.employeeId), eq(employees.managerId, actor.employeeId))!,
      );
    }

    return this.database.db
      .select({
        id: employees.id,
        fullName: employees.fullName,
        email: employees.email,
        title: employees.title,
        workType: employees.workType,
        status: employees.status,
        workLocationId: employees.workLocationId,
        hiredAt: employees.hiredAt,
        terminatedAt: employees.terminatedAt,
        terminationReason: employees.terminationReason,
        managerId: employees.managerId,
        managerName: managers.fullName,
        hasAccount: sql<boolean>`exists (select 1 from ${users} where ${users.employeeId} = ${employees.id})`,
        hasPhoto: sql<boolean>`${employees.photoKey} is not null`,
      })
      .from(employees)
      .leftJoin(managers, eq(managers.id, employees.managerId))
      .where(and(...conditions))
      .orderBy(asc(employees.fullName));
  }

  // Yalnızca İK. İsteğe bağlı olarak giriş hesabı (çalışan rolünde) da oluşturulur; hepsi tek işlemde.
  async create(actor: Actor, input: CreateEmployeeInput) {
    const db = this.database.db;

    if (input.managerId) {
      const [manager] = await db
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.id, input.managerId), eq(employees.companyId, actor.companyId)))
        .limit(1);
      if (!manager) throw new NotFoundException('Yönetici bulunamadı');
    }

    await assertPlanCapacity(db, actor.companyId);

    const [sameEmail] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.companyId, actor.companyId), eq(employees.email, input.email)))
      .limit(1);
    if (sameEmail) throw new ConflictException('Bu e-posta ile bir çalışan zaten var');

    if (input.account) {
      const [sameAccount] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`lower(${users.email})`, input.email))
        .limit(1);
      if (sameAccount) throw new ConflictException('Bu e-posta ile bir giriş hesabı zaten var');
    }

    const passwordHash = input.account ? await hashPassword(input.account.password) : null;

    try {
      return await db.transaction(async (tx) => {
        const [employee] = await tx
          .insert(employees)
          .values({
            companyId: actor.companyId,
            fullName: input.fullName,
            email: input.email,
            title: input.title,
            workType: input.workType,
            managerId: input.managerId,
            hiredAt: input.hiredAt,
          })
          .returning();

        if (passwordHash) {
          await tx.insert(users).values({
            companyId: actor.companyId,
            employeeId: employee.id,
            email: input.email,
            passwordHash,
            role: 'employee',
          });
        }
        return employee;
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Çalışan veya hesap zaten var');
      throw err;
    }
  }

  // Yalnızca İK. Çalışan silinmez: durumu pasif olur, çıkış tarihi ve nedeni saklanır.
  // Açık zimmet veya açık puantaj kaydı varken çıkış yapılamaz; gelecek tarihli vardiyalar kaldırılır.
  async offboard(actor: Actor, employeeId: string, input: OffboardEmployeeInput) {
    return this.database.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(employees)
        .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
        .for('update')
        .limit(1);
      if (!current) throw new NotFoundException('Çalışan bulunamadı');
      if (current.status === 'inactive') throw new ConflictException('Çalışan zaten eski çalışan');
      if (input.terminatedAt < current.hiredAt) {
        throw new BadRequestException('Çıkış tarihi işe giriş tarihinden önce olamaz');
      }
      if (input.terminatedAt > istanbulToday()) {
        throw new BadRequestException('Çıkış tarihi bugünden sonra olamaz');
      }

      const [openAsset] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(assetAssignments)
        .where(and(eq(assetAssignments.employeeId, employeeId), sql`${assetAssignments.returnedAt} is null`));
      if (openAsset && openAsset.count > 0) {
        throw new ConflictException(`Üzerinde ${openAsset.count} zimmet var. Önce zimmetleri iade alın`);
      }

      const [openAttendance] = await tx
        .select({ id: attendanceRecords.id })
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.employeeId, employeeId), sql`${attendanceRecords.clockOutAt} is null`))
        .limit(1);
      if (openAttendance) {
        throw new ConflictException('Açık bir puantaj girişi var. Önce kaydı düzeltip çıkışını girin');
      }

      const [updated] = await tx
        .update(employees)
        .set({
          status: 'inactive',
          terminatedAt: input.terminatedAt,
          terminationReason: input.reason,
          updatedAt: new Date(),
        })
        .where(eq(employees.id, employeeId))
        .returning();

      await tx
        .update(leaveRequests)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(and(eq(leaveRequests.employeeId, employeeId), eq(leaveRequests.status, 'pending')));

      await tx
        .update(users)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(users.employeeId, employeeId));

      const removedShifts = await tx
        .delete(shiftAssignments)
        .where(and(eq(shiftAssignments.employeeId, employeeId), sql`${shiftAssignments.workDate} > ${input.terminatedAt}`))
        .returning({ id: shiftAssignments.id });

      return { ...updated, removedFutureShifts: removedShifts.length };
    });
  }

  // Yalnızca İK. Yönetici döngüsü engellenir; e-posta değişirse giriş hesabı da güncellenir;
  // pasife alınan çalışanın giriş hesabı devre dışı kalır.
  async update(actor: Actor, employeeId: string, input: UpdateEmployeeInput) {
    return this.database.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(employees)
        .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
        .for('update')
        .limit(1);
      if (!current) throw new NotFoundException('Çalışan bulunamadı');

      if (input.managerId) {
        if (input.managerId === employeeId) {
          throw new BadRequestException('Çalışan kendi yöneticisi olamaz');
        }
        const [manager] = await tx
          .select({ id: employees.id })
          .from(employees)
          .where(and(eq(employees.id, input.managerId), eq(employees.companyId, actor.companyId)))
          .limit(1);
        if (!manager) throw new NotFoundException('Yönetici bulunamadı');

        // Yeni yöneticinin üst zincirinde bu çalışan varsa döngü oluşur.
        let cursor: string | null = input.managerId;
        for (let depth = 0; cursor && depth < 100; depth++) {
          if (cursor === employeeId) {
            throw new ConflictException('Yönetim zinciri döngü oluşturur');
          }
          const [row] = await tx
            .select({ managerId: employees.managerId })
            .from(employees)
            .where(eq(employees.id, cursor))
            .limit(1);
          cursor = row?.managerId ?? null;
        }
      }

      const [linkedUser] = await tx.select().from(users).where(eq(users.employeeId, employeeId)).limit(1);

      if (input.email && input.email !== current.email) {
        const [sameEmail] = await tx
          .select({ id: employees.id })
          .from(employees)
          .where(
            and(
              eq(employees.companyId, actor.companyId),
              eq(employees.email, input.email),
              ne(employees.id, employeeId),
            ),
          )
          .limit(1);
        if (sameEmail) throw new ConflictException('Bu e-posta ile bir çalışan zaten var');

        const [sameAccount] = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(sql`lower(${users.email})`, input.email),
              linkedUser ? ne(users.id, linkedUser.id) : undefined,
            ),
          )
          .limit(1);
        if (sameAccount) throw new ConflictException('Bu e-posta ile bir giriş hesabı zaten var');
      }

      const values: Partial<typeof employees.$inferInsert> = { updatedAt: new Date() };
      if (input.fullName !== undefined) values.fullName = input.fullName;
      if (input.email !== undefined) values.email = input.email;
      if (input.title !== undefined) values.title = input.title;
      if (input.workType !== undefined) values.workType = input.workType;
      if (input.managerId !== undefined) values.managerId = input.managerId;
      if (input.hiredAt !== undefined) values.hiredAt = input.hiredAt;
      if (input.status !== undefined) {
        values.status = input.status;
        // Yeniden aktifleştirmede eski çıkış bilgisi temizlenir.
        values.terminatedAt = null;
        values.terminationReason = null;
      }

      const [updated] = await tx.update(employees).set(values).where(eq(employees.id, employeeId)).returning();

      if (linkedUser) {
        const userValues: Partial<typeof users.$inferInsert> = {};
        if (input.email !== undefined) userValues.email = input.email;
        if (input.status !== undefined) userValues.isActive = true;
        if (Object.keys(userValues).length > 0) {
          await tx
            .update(users)
            .set({ ...userValues, updatedAt: new Date() })
            .where(eq(users.id, linkedUser.id));
        }
      }
      return updated;
    });
  }

  // Yalnızca İK. Çalışanın giriş hesabına geçici parola atar; kullanıcı bir sonraki girişte değiştirmek zorunda.
  // Eski oturumları geçersiz kılar.
  async resetPassword(actor: Actor, employeeId: string, password: string) {
    const [account] = await this.database.db
      .select({ id: users.id })
      .from(users)
      .innerJoin(employees, eq(employees.id, users.employeeId))
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, actor.companyId)))
      .limit(1);
    if (!account) throw new NotFoundException('Bu çalışanın giriş hesabı yok');

    await this.database.db
      .update(users)
      .set({
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
        passwordChangedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, account.id));
    return { ok: true };
  }
}
