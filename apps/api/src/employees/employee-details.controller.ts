import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { employeeDetailsSchema } from './employee-details.dto.js';
import { EmployeeDetailsService } from './employee-details.service.js';

@Controller('employees')
export class EmployeeDetailsController {
  constructor(private readonly details: EmployeeDetailsService) {}

  @Get(':id/details')
  @Roles('employee', 'hr')
  get(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.details.get(actor, parseOrBadRequest(z.uuid(), id));
  }

  @Put(':id/details')
  @Roles('hr')
  save(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.details.save(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(employeeDetailsSchema, body));
  }
}
