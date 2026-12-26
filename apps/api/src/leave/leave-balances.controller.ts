import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest, requireEmployee } from '../common/actor.js';
import { listBalancesQuerySchema, myBalancesQuerySchema, upsertBalanceSchema } from './leave-balances.dto.js';
import { LeaveBalancesService } from './leave-balances.service.js';
import { RequireModule } from '../modules/modules.decorator.js';

@RequireModule('leave')
@Controller('leave-balances')
export class LeaveBalancesController {
  constructor(private readonly balances: LeaveBalancesService) {}

  @Get()
  @Roles('hr')
  list(@CurrentActor() actor: Actor, @Query() query: unknown) {
    const { employeeId, year } = parseOrBadRequest(listBalancesQuerySchema, query);
    return this.balances.listForEmployee(actor.companyId, employeeId, year);
  }

  // Çalışanın kendi bakiyesi (yalnızca çalışan kaydı olan hesaplar).
  @Get('me')
  @Roles('employee', 'hr')
  mine(@CurrentActor() actor: Actor, @Query() query: unknown) {
    const { year } = parseOrBadRequest(myBalancesQuerySchema, query);
    return this.balances.listForEmployee(actor.companyId, requireEmployee(actor).employeeId, year);
  }

  @Put()
  @Roles('hr')
  upsert(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.balances.upsert(actor.companyId, parseOrBadRequest(upsertBalanceSchema, body));
  }
}
