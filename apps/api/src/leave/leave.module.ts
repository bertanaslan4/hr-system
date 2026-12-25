import { Module } from '@nestjs/common';
import { LeaveController } from './leave.controller.js';
import { LeaveBalancesController } from './leave-balances.controller.js';
import { LeaveBalancesService } from './leave-balances.service.js';
import { LeaveTypesController } from './leave-types.controller.js';
import { LeaveService } from './leave.service.js';

@Module({
  controllers: [LeaveController, LeaveTypesController, LeaveBalancesController],
  providers: [LeaveService, LeaveBalancesService],
})
export class LeaveModule {}
