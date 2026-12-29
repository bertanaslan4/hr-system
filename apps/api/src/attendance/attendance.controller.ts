import { Body, Controller, Get, Header, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Audit } from '../audit/audit.decorator.js';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import {
  clockSchema,
  listQuerySchema,
  manualRecordSchema,
  monthQuerySchema,
  updateRecordSchema,
} from './attendance.dto.js';
import { AttendanceService } from './attendance.service.js';
import { RequireModule } from '../modules/modules.decorator.js';

const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

const hm = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

@RequireModule('attendance')
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get('today')
  @Roles('employee', 'hr', 'boss')
  today(@CurrentActor() actor: Actor) {
    return this.attendance.today(actor);
  }

  @Post('clock-in')
  @Roles('employee', 'hr', 'boss')
  clockIn(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.attendance.clockIn(actor, parseOrBadRequest(clockSchema, body ?? {}));
  }

  @Post('clock-out')
  @Roles('employee', 'hr', 'boss')
  clockOut(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.attendance.clockOut(actor, parseOrBadRequest(clockSchema, body ?? {}));
  }

  @Get()
  @Roles('employee', 'hr', 'boss')
  list(@CurrentActor() actor: Actor, @Query() query: unknown) {
    const { from, to, employeeId } = parseOrBadRequest(listQuerySchema, query);
    return this.attendance.list(actor, from, to, employeeId);
  }

  @Get('puantaj')
  @Roles('hr', 'boss')
  puantaj(@CurrentActor() actor: Actor, @Query() query: unknown) {
    const { month } = parseOrBadRequest(monthQuerySchema, query);
    return this.attendance.puantaj(actor, month);
  }

  // Excel uyumlu CSV: BOM, noktalı virgül ayırıcı, süreler hh:mm ve dakika olarak.
  @Get('puantaj.csv')
  @Roles('hr', 'boss')
  @Header('Cache-Control', 'no-store')
  async puantajCsv(@CurrentActor() actor: Actor, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const { month } = parseOrBadRequest(monthQuerySchema, query);
    const rows = await this.attendance.puantaj(actor, month);
    const header = [
      'Çalışan',
      'Çalışılan gün',
      'Çalışılan süre',
      'Çalışılan dakika',
      'Geç kalma (dk)',
      'Erken çıkış (dk)',
      'Fazla mesai (dk)',
      'Planlı gün',
      'Eksik gün',
      'Açık kayıt',
    ];
    const lines = [
      header.map(csvCell).join(';'),
      ...rows.map((r) =>
        [
          r.employeeName,
          r.workDays,
          hm(r.workedMinutes),
          r.workedMinutes,
          r.lateMinutes,
          r.earlyLeaveMinutes,
          r.overtimeMinutes,
          r.scheduledDays,
          r.missingDays,
          r.openRecords,
        ]
          .map(csvCell)
          .join(';'),
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="puantaj-${month}.csv"`);
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  // Bordro/muhasebe için dışa aktarım: puantaj özeti + ayda başlayan onaylı izin günleri. Yalnızca İK.
  @Get('payroll.csv')
  @Roles('hr')
  @Header('Cache-Control', 'no-store')
  @Audit({ action: 'attendance.payroll_export', entityType: 'attendance' })
  async payrollCsv(@CurrentActor() actor: Actor, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    const { month } = parseOrBadRequest(monthQuerySchema, query);
    const [rows, leaveDays] = await Promise.all([
      this.attendance.puantaj(actor, month),
      this.attendance.approvedLeaveDaysByEmployee(actor.companyId, month),
    ]);
    const header = [
      'Çalışan',
      'Çalışılan gün',
      'Çalışılan dakika',
      'Fazla mesai (dk)',
      'Geç kalma (dk)',
      'Erken çıkış (dk)',
      'Planlı gün',
      'Eksik gün',
      'Açık kayıt',
      'Onaylı izin günü (başlangıç ayına göre)',
    ];
    const lines = [
      header.map(csvCell).join(';'),
      ...rows.map((r) =>
        [
          r.employeeName,
          r.workDays,
          r.workedMinutes,
          r.overtimeMinutes,
          r.lateMinutes,
          r.earlyLeaveMinutes,
          r.scheduledDays,
          r.missingDays,
          r.openRecords,
          leaveDays.get(r.employeeId) ?? 0,
        ]
          .map(csvCell)
          .join(';'),
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="bordro-${month}.csv"`);
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  @Post('manual')
  @Roles('hr')
  @Audit({ action: 'attendance.manual_create', entityType: 'attendance' })
  createManual(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.attendance.createManual(actor, parseOrBadRequest(manualRecordSchema, body));
  }

  @Put(':id')
  @Roles('hr')
  @Audit({ action: 'attendance.update', entityType: 'attendance', idParam: 'id' })
  update(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.attendance.update(actor, id, parseOrBadRequest(updateRecordSchema, body));
  }
}
