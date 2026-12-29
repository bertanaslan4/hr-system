import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, between, eq, isNull, desc } from 'drizzle-orm';
import { requireEmployee, type Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { attendanceRecords, employees, leaveRequests, shiftAssignments, shiftTemplates, workLocations } from '../db/schema.js';
import { distanceMeters } from './geo.js';
import { istanbulToday } from '../leave/leave.service.js';
import {
  dayMetrics,
  istanbulDay,
  monthRange,
  type DayMetrics,
  type ShiftWindow,
} from './attendance.calc.js';
import type { ClockInput, ManualRecordInput, UpdateRecordInput } from './attendance.dto.js';

type ShiftRow = ShiftWindow & { name: string };

type AttendanceRow = {
  id: string;
  employeeId: string;
  employeeName: string;
  workDate: string;
  clockInAt: Date;
  clockOutAt: Date | null;
  source: 'self' | 'hr';
  note: string | null;
  shift: ShiftRow | null;
} & DayMetrics;

@Injectable()
export class AttendanceService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  // Çalışanın bugünkü kaydı, açık (çıkışı yapılmamış) kaydı ve bugünkü vardiyası.
  async today(actor: Actor) {
    const { employeeId } = requireEmployee(actor);
    const date = istanbulToday();
    const [todayRecord] = await this.db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.employeeId, employeeId), eq(attendanceRecords.workDate, date)))
      .limit(1);
    const openRecord = await this.findOpenRecord(employeeId);
    const shift = await this.shiftFor(employeeId, date);
    return { date, todayRecord: todayRecord ?? null, openRecord: openRecord ?? null, shift };
  }

  async clockIn(actor: Actor, input: ClockInput) {
    const { employeeId } = requireEmployee(actor);
    await this.assertActiveEmployee(actor.companyId, employeeId);
    await this.assertWithinWorkLocation(actor.companyId, employeeId, input);

    const date = istanbulToday();
    const [todayRecord] = await this.db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.employeeId, employeeId), eq(attendanceRecords.workDate, date)))
      .limit(1);
    if (todayRecord) throw new ConflictException('Bugün için zaten giriş kaydı var');

    if (await this.findOpenRecord(employeeId)) {
      throw new ConflictException('Açık bir giriş kaydınız var. Önce çıkış yapın');
    }

    try {
      const [created] = await this.db
        .insert(attendanceRecords)
        .values({
          companyId: actor.companyId,
          employeeId,
          workDate: date,
          clockInAt: new Date(),
          clockInLat: input.latitude ?? null,
          clockInLng: input.longitude ?? null,
          source: 'self',
        })
        .returning();
      return created;
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('Bugün için zaten giriş kaydı var');
      }
      throw error;
    }
  }

  async clockOut(actor: Actor, input: ClockInput) {
    const { employeeId } = requireEmployee(actor);
    await this.assertActiveEmployee(actor.companyId, employeeId);
    await this.assertWithinWorkLocation(actor.companyId, employeeId, input);

    const open = await this.findOpenRecord(employeeId);
    if (!open) throw new ConflictException('Açık giriş kaydı bulunamadı');

    const [updated] = await this.db
      .update(attendanceRecords)
      .set({
        clockOutAt: new Date(),
        clockOutLat: input.latitude ?? null,
        clockOutLng: input.longitude ?? null,
        updatedAt: new Date(),
      })
      .where(and(eq(attendanceRecords.id, open.id), isNull(attendanceRecords.clockOutAt)))
      .returning();
    if (!updated) throw new ConflictException('Kayıt zaten kapatılmış');
    return updated;
  }

  // Görünürlük: İK ve patron tüm şirketi (isteğe bağlı çalışan filtresiyle); çalışan yalnızca kendini.
  async list(actor: Actor, from: string, to: string, employeeId?: string): Promise<AttendanceRow[]> {
    const conditions = [eq(attendanceRecords.companyId, actor.companyId), between(attendanceRecords.workDate, from, to)];
    if (actor.role === 'employee') {
      if (!actor.employeeId) return [];
      conditions.push(eq(attendanceRecords.employeeId, actor.employeeId));
    } else if (employeeId) {
      conditions.push(eq(attendanceRecords.employeeId, employeeId));
    }

    const rows = await this.db
      .select({
        id: attendanceRecords.id,
        employeeId: attendanceRecords.employeeId,
        employeeName: employees.fullName,
        workDate: attendanceRecords.workDate,
        clockInAt: attendanceRecords.clockInAt,
        clockOutAt: attendanceRecords.clockOutAt,
        source: attendanceRecords.source,
        note: attendanceRecords.note,
      })
      .from(attendanceRecords)
      .innerJoin(employees, eq(employees.id, attendanceRecords.employeeId))
      .where(and(...conditions))
      .orderBy(asc(attendanceRecords.workDate), asc(employees.fullName));

    const shifts = await this.shiftsInRange(actor.companyId, from, to);
    return rows.map((r) => {
      const shift = shifts.get(`${r.employeeId}|${r.workDate}`) ?? null;
      return { ...r, shift, ...dayMetrics(r.workDate, r.clockInAt, r.clockOutAt, shift) };
    });
  }

  // Aylık puantaj özeti: çalışan başına çalışılan süre, geç kalma, erken çıkış, fazla mesai ve eksik gün.
  // Bordro için: ay içinde BAŞLAYAN onaylı izin günleri (çalışan başına). Ay sınırını aşan izinler başlangıç ayına yazılır.
  async approvedLeaveDaysByEmployee(companyId: string, month: string): Promise<Map<string, number>> {
    const { from, to } = monthRange(month);
    const rows = await this.database.db
      .select({ employeeId: leaveRequests.employeeId, days: leaveRequests.days })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.companyId, companyId),
          eq(leaveRequests.status, 'approved'),
          between(leaveRequests.startDate, from, to),
        ),
      );
    const totals = new Map<string, number>();
    for (const r of rows) totals.set(r.employeeId, (totals.get(r.employeeId) ?? 0) + r.days);
    return totals;
  }

  async puantaj(actor: Actor, month: string) {
    const { from, to } = monthRange(month);
    const today = istanbulToday();
    const rows = await this.list(actor, from, to);
    const scheduled = await this.scheduleRows(actor.companyId, from, to);

    const byEmployee = new Map<
      string,
      {
        employeeId: string;
        employeeName: string;
        workDays: number;
        workedMinutes: number;
        lateMinutes: number;
        earlyLeaveMinutes: number;
        overtimeMinutes: number;
        openRecords: number;
        scheduledDays: number;
        missingDays: number;
        recordDates: Set<string>;
      }
    >();
    const ensure = (employeeId: string, employeeName: string) => {
      let entry = byEmployee.get(employeeId);
      if (!entry) {
        entry = {
          employeeId,
          employeeName,
          workDays: 0,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          openRecords: 0,
          scheduledDays: 0,
          missingDays: 0,
          recordDates: new Set(),
        };
        byEmployee.set(employeeId, entry);
      }
      return entry;
    };

    for (const r of rows) {
      const e = ensure(r.employeeId, r.employeeName);
      e.workDays += 1;
      e.recordDates.add(r.workDate);
      e.workedMinutes += r.workedMinutes ?? 0;
      e.lateMinutes += r.lateMinutes;
      e.earlyLeaveMinutes += r.earlyLeaveMinutes;
      e.overtimeMinutes += r.overtimeMinutes;
      if (!r.clockOutAt) e.openRecords += 1;
    }

    for (const s of scheduled) {
      if (s.workDate > today) continue; // gelecek vardiyalar henüz eksik sayılmaz
      const e = ensure(s.employeeId, s.employeeName);
      e.scheduledDays += 1;
      if (!e.recordDates.has(s.workDate)) e.missingDays += 1;
    }

    return [...byEmployee.values()]
      .map(({ recordDates: _ignored, ...entry }) => entry)
      .sort((a, b) => a.employeeName.localeCompare(b.employeeName, 'tr'));
  }

  // Yalnızca İK. Çalışan adına manuel kayıt (ör. telefon bozuldu, kağıt puantaj).
  async createManual(actor: Actor, input: ManualRecordInput) {
    const [employee] = await this.db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.id, input.employeeId), eq(employees.companyId, actor.companyId)))
      .limit(1);
    if (!employee) throw new NotFoundException('Çalışan bulunamadı');

    const clockInAt = new Date(input.clockInAt);
    if (istanbulDay(clockInAt) !== input.workDate) {
      throw new BadRequestException('Giriş saati kaydın tarihinde olmalı');
    }

    const [existing] = await this.db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.employeeId, input.employeeId), eq(attendanceRecords.workDate, input.workDate)))
      .limit(1);
    if (existing) throw new ConflictException('Bu gün için kayıt zaten var. Mevcut kaydı düzeltin');

    const [created] = await this.db
      .insert(attendanceRecords)
      .values({
        companyId: actor.companyId,
        employeeId: input.employeeId,
        workDate: input.workDate,
        clockInAt,
        clockOutAt: input.clockOutAt ? new Date(input.clockOutAt) : null,
        source: 'hr',
        note: input.note,
        editedBy: actor.employeeId,
        editedAt: new Date(),
      })
      .returning();
    return created;
  }

  // Yalnızca İK. Düzeltme notu zorunlu; denetim için düzenleyen ve zaman kaydedilir.
  async update(actor: Actor, id: string, input: UpdateRecordInput) {
    const [record] = await this.db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.id, id), eq(attendanceRecords.companyId, actor.companyId)))
      .limit(1);
    if (!record) throw new NotFoundException('Kayıt bulunamadı');

    const clockInAt = input.clockInAt ? new Date(input.clockInAt) : record.clockInAt;
    const clockOutAt =
      input.clockOutAt === undefined ? record.clockOutAt : input.clockOutAt ? new Date(input.clockOutAt) : null;
    if (istanbulDay(clockInAt) !== record.workDate) {
      throw new BadRequestException('Giriş saati kaydın tarihinde olmalı');
    }
    if (clockOutAt && clockOutAt < clockInAt) throw new BadRequestException('Çıkış girişten önce olamaz');

    const [updated] = await this.db
      .update(attendanceRecords)
      .set({
        clockInAt,
        clockOutAt,
        note: input.note,
        editedBy: actor.employeeId,
        editedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, id))
      .returning();
    return updated;
  }

  // Çalışana konum atanmışsa giriş/çıkış yalnızca o konumun yarıçapı içinden yapılabilir.
  // Konum atanmamış çalışanlar için kontrol yapılmaz.
  private async assertWithinWorkLocation(companyId: string, employeeId: string, input: ClockInput) {
    const [location] = await this.db
      .select({
        name: workLocations.name,
        latitude: workLocations.latitude,
        longitude: workLocations.longitude,
        radiusMeters: workLocations.radiusMeters,
      })
      .from(employees)
      .innerJoin(workLocations, eq(workLocations.id, employees.workLocationId))
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)))
      .limit(1);
    if (!location) return;

    if (input.latitude === undefined || input.longitude === undefined) {
      throw new BadRequestException('Konum bilgisi gerekli: konumunuzu paylaşıp tekrar deneyin');
    }
    const distance = distanceMeters(
      { latitude: input.latitude, longitude: input.longitude },
      { latitude: location.latitude, longitude: location.longitude },
    );
    if (distance > location.radiusMeters) {
      throw new ForbiddenException(
        `"${location.name}" konumunun dışındasınız (yaklaşık ${Math.round(distance)} m). İzin verilen mesafe: ${location.radiusMeters} m.`,
      );
    }
  }

  private async assertActiveEmployee(companyId: string, employeeId: string) {
    const [employee] = await this.db
      .select({ status: employees.status })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)))
      .limit(1);
    if (!employee) throw new NotFoundException('Çalışan bulunamadı');
    if (employee.status !== 'active') throw new ForbiddenException('Çalışan kaydınız pasif');
  }

  private async findOpenRecord(employeeId: string) {
    const [open] = await this.db
      .select({ id: attendanceRecords.id, workDate: attendanceRecords.workDate, clockInAt: attendanceRecords.clockInAt })
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.employeeId, employeeId), isNull(attendanceRecords.clockOutAt)))
      .orderBy(desc(attendanceRecords.workDate))
      .limit(1);
    return open ?? null;
  }

  private async shiftFor(employeeId: string, date: string): Promise<ShiftRow | null> {
    const [row] = await this.db
      .select({ name: shiftTemplates.name, startTime: shiftTemplates.startTime, endTime: shiftTemplates.endTime })
      .from(shiftAssignments)
      .innerJoin(shiftTemplates, eq(shiftTemplates.id, shiftAssignments.templateId))
      .where(and(eq(shiftAssignments.employeeId, employeeId), eq(shiftAssignments.workDate, date)))
      .limit(1);
    return row ?? null;
  }

  private async scheduleRows(companyId: string, from: string, to: string) {
    return this.db
      .select({
        employeeId: shiftAssignments.employeeId,
        employeeName: employees.fullName,
        workDate: shiftAssignments.workDate,
      })
      .from(shiftAssignments)
      .innerJoin(employees, eq(employees.id, shiftAssignments.employeeId))
      .where(and(eq(shiftAssignments.companyId, companyId), between(shiftAssignments.workDate, from, to)));
  }

  private async shiftsInRange(companyId: string, from: string, to: string) {
    const rows = await this.db
      .select({
        employeeId: shiftAssignments.employeeId,
        workDate: shiftAssignments.workDate,
        name: shiftTemplates.name,
        startTime: shiftTemplates.startTime,
        endTime: shiftTemplates.endTime,
      })
      .from(shiftAssignments)
      .innerJoin(shiftTemplates, eq(shiftTemplates.id, shiftAssignments.templateId))
      .where(and(eq(shiftAssignments.companyId, companyId), between(shiftAssignments.workDate, from, to)));
    return new Map(
      rows.map((r) => [`${r.employeeId}|${r.workDate}`, { name: r.name, startTime: r.startTime, endTime: r.endTime }]),
    );
  }
}
