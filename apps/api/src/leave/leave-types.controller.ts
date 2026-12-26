import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor } from '../common/actor.js';
import { LeaveService } from './leave.service.js';
import { RequireModule } from '../modules/modules.decorator.js';

@RequireModule('leave')
@Controller('leave-types')
export class LeaveTypesController {
  constructor(private readonly leave: LeaveService) {}

  @Get()
  @Roles('employee', 'hr', 'boss')
  list(@CurrentActor() actor: Actor) {
    return this.leave.listLeaveTypes(actor);
  }
}
