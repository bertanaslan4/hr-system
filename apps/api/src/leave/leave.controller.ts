import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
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
