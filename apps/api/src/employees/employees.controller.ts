import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Audit } from '../audit/audit.decorator.js';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { csvDocument } from '../common/csv.js';
import {
  createEmployeeSchema,
  offboardEmployeeSchema,
  resetPasswordSchema,
  updateEmployeeSchema,
} from './employees.dto.js';
import { EmployeesService } from './employees.service.js';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  @Roles('employee', 'hr', 'boss')
  list(@CurrentActor() actor: Actor) {
    return this.employees.list(actor);
  }

  // Tüm çalışanlar (eski çalışanlar dahil) CSV olarak. Kişisel veri olduğu için denetim kaydına yazılır.
  @Get('export.csv')
  @Roles('hr')
  @Header('Cache-Control', 'no-store')
  @Audit({ action: 'employee.export', entityType: 'employee' })
  async exportCsv(@CurrentActor() actor: Actor, @Res({ passthrough: true }) res: Response) {
    const rows = await this.employees.list(actor);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="calisanlar.csv"');
    return csvDocument(
      ['Ad Soyad', 'E-posta', 'Unvan', 'Calisma tipi', 'Durum', 'Ise giris', 'Isten cikis'],
      rows.map((r) => [
        r.fullName,
        r.email,
        r.title,
        r.workType,
        r.status,
        r.hiredAt,
        r.terminatedAt ? new Date(r.terminatedAt).toISOString().slice(0, 10) : '',
      ]),
    );
  }

  @Post()
  @Roles('hr')
  @Audit({ action: 'employee.create', entityType: 'employee' })
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.employees.create(actor, parseOrBadRequest(createEmployeeSchema, body));
  }

  @Patch(':id')
  @Roles('hr')
  @Audit({ action: 'employee.update', entityType: 'employee', idParam: 'id' })
  update(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    const employeeId = parseOrBadRequest(z.uuid(), id);
    return this.employees.update(actor, employeeId, parseOrBadRequest(updateEmployeeSchema, body));
  }

  @Post(':id/offboard')
  @Roles('hr')
  @Audit({ action: 'employee.offboard', entityType: 'employee', idParam: 'id' })
  offboard(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.employees.offboard(actor, id, parseOrBadRequest(offboardEmployeeSchema, body));
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @Roles('hr')
  @Audit({ action: 'employee.password_reset', entityType: 'employee', idParam: 'id' })
  resetPassword(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    const employeeId = parseOrBadRequest(z.uuid(), id);
    const { password } = parseOrBadRequest(resetPasswordSchema, body);
    return this.employees.resetPassword(actor, employeeId, password);
  }
}
