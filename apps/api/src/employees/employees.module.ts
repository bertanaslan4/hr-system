import { Module } from '@nestjs/common';
import { EmployeeDetailsController } from './employee-details.controller.js';
import { EmployeeDetailsService } from './employee-details.service.js';
import { EmployeePhotosController } from './employee-photos.controller.js';
import { EmployeePhotosService } from './employee-photos.service.js';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';

@Module({
  controllers: [EmployeesController, EmployeeDetailsController, EmployeePhotosController],
  providers: [EmployeesService, EmployeeDetailsService, EmployeePhotosService],
})
export class EmployeesModule {}
