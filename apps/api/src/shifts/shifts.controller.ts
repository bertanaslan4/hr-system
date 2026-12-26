import { Body, Controller, Get, Post, Put, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import {
  createShiftTemplateSchema,
  listAssignmentsQuerySchema,
  upsertAssignmentSchema,
} from './shifts.dto.js';
import { ShiftsService } from './shifts.service.js';
import { RequireModule } from '../modules/modules.decorator.js';

@RequireModule('shifts')
@Controller()
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @Get('shift-templates')
  @Roles('employee', 'hr', 'boss')
  listTemplates(@CurrentActor() actor: Actor) {
    return this.shifts.listTemplates(actor);
  }

  @Post('shift-templates')
  @Roles('hr')
  createTemplate(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.shifts.createTemplate(actor, parseOrBadRequest(createShiftTemplateSchema, body));
  }

  @Get('shift-assignments')
  @Roles('employee', 'hr', 'boss')
  listAssignments(@CurrentActor() actor: Actor, @Query() query: unknown) {
    const { from, to } = parseOrBadRequest(listAssignmentsQuerySchema, query);
    return this.shifts.listAssignments(actor, from, to);
  }

  @Put('shift-assignments')
  @Roles('hr')
  upsertAssignment(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.shifts.upsertAssignment(actor, parseOrBadRequest(upsertAssignmentSchema, body));
  }
}
