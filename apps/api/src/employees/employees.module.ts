import { Module } from '@nestjs/common';
import { EmployeeDetailsController } from './employee-details.controller.js';
import { EmployeeDetailsService } from './employee-details.service.js';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';

@Module({
  controllers: [EmployeesController, EmployeeDetailsController],
  providers: [EmployeesService, EmployeeDetailsService],
})
export class EmployeesModule {}
