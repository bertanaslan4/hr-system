import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Audit } from '../audit/audit.decorator.js';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import { RequireModule } from '../modules/modules.decorator.js';
import {
  assignWorkLocationSchema,
  createWorkLocationSchema,
  updateWorkLocationSchema,
} from './work-locations.dto.js';
import { WorkLocationsService } from './work-locations.service.js';

@Controller()
@RequireModule('attendance')
@Roles('hr')
export class WorkLocationsController {
  constructor(private readonly locations: WorkLocationsService) {}

  @Get('work-locations')
  list(@CurrentActor() actor: Actor) {
    return this.locations.list(actor);
  }

  @Post('work-locations')
  @Audit({ action: 'work_location.create', entityType: 'work_location' })
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.locations.create(actor, parseOrBadRequest(createWorkLocationSchema, body));
  }

  @Patch('work-locations/:id')
  @HttpCode(200)
  @Audit({ action: 'work_location.update', entityType: 'work_location', idParam: 'id' })
  update(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.locations.update(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(updateWorkLocationSchema, body));
  }

  @Delete('work-locations/:id')
  @HttpCode(200)
  @Audit({ action: 'work_location.delete', entityType: 'work_location', idParam: 'id' })
  remove(@CurrentActor() actor: Actor, @Param('id') id: string) {
    return this.locations.remove(actor, parseOrBadRequest(z.uuid(), id));
  }

  @Patch('employees/:id/work-location')
  @HttpCode(200)
  @Audit({ action: 'employee.work_location', entityType: 'employee', idParam: 'id' })
  assign(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    const { workLocationId } = parseOrBadRequest(assignWorkLocationSchema, body);
    return this.locations.assign(actor, parseOrBadRequest(z.uuid(), id), workLocationId);
  }
}
