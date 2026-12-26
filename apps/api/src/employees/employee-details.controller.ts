import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { Audit } from '../audit/audit.decorator.js';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { employeeDetailsSchema } from './employee-details.dto.js';
import { EmployeeDetailsService } from './employee-details.service.js';

@Controller('employees')
export class EmployeeDetailsController {
  constructor(private readonly details: EmployeeDetailsService) {}

  @Get(':id/details')
  @Roles('employee', 'hr')
  @Audit({ action: 'employee_details.view', entityType: 'employee', idParam: 'id' })
  get(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.details.get(actor, parseOrBadRequest(z.uuid(), id));
  }

  @Put(':id/details')
  @Roles('hr')
  @Audit({ action: 'employee_details.update', entityType: 'employee', idParam: 'id' })
  save(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.details.save(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(employeeDetailsSchema, body));
  }
}
