import { Body, Controller, Get, Header, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Audit } from '../audit/audit.decorator.js';
import { csvDocument } from '../common/csv.js';
import { type Actor, CurrentActor, parseOrBadRequest, requireEmployee } from '../common/actor.js';
import { Roles } from '../auth/auth.guard.js';
import {
  createLeaveRequestSchema,
  leaveRequestIdSchema,
  listLeaveRequestsQuerySchema,
} from './leave.dto.js';
import { LeaveService } from './leave.service.js';
import { RequireModule } from '../modules/modules.decorator.js';

// Patron (boss) salt okunur: yalnızca listeleme yapabilir.
@RequireModule('leave')
@Controller('leave-requests')
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  @Post()
  @Roles('employee', 'hr')
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.leave.create(requireEmployee(actor), parseOrBadRequest(createLeaveRequestSchema, body));
  }

  // İzin talepleri CSV olarak (İK). Filtre: status (isteğe bağlı).
  @Get('export.csv')
  @Roles('hr')
  @Header('Cache-Control', 'no-store')
  @Audit({ action: 'leave.export', entityType: 'leave_request' })
  async exportCsv(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response) {
    const rows = await this.leave.list(actor);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="izin-talepleri.csv"');
    return csvDocument(
      ['Calisan', 'Unvan', 'Izin turu', 'Baslangic', 'Bitis', 'Gun', 'Durum', 'Talep tarihi'],
      rows.map((r) => [
        r.employeeName,
        r.employeeTitle,
        r.leaveTypeName,
        r.startDate,
        r.endDate,
        r.days,
        r.status,
        new Date(r.createdAt).toISOString().slice(0, 10),
      ]),
    );
  }

  @Get()
  @Roles('employee', 'hr', 'boss')
  list(@CurrentActor() actor: Actor, @Query() query: unknown) {
    const { status } = parseOrBadRequest(listLeaveRequestsQuerySchema, query);
    return this.leave.list(actor, status);
  }

  @Patch(':id/approve')
  @Roles('employee', 'hr')
  approve(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.leave.approve(requireEmployee(actor), parseOrBadRequest(leaveRequestIdSchema, id));
  }

  @Patch(':id/reject')
  @Roles('employee', 'hr')
  reject(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.leave.reject(requireEmployee(actor), parseOrBadRequest(leaveRequestIdSchema, id));
  }

  @Patch(':id/cancel')
  @Roles('employee', 'hr')
  cancel(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.leave.cancel(requireEmployee(actor), parseOrBadRequest(leaveRequestIdSchema, id));
  }
}
