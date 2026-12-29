import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './db/database.module.js';
import { HealthController } from './health/health.controller.js';
import { LeaveModule } from './leave/leave.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { ShiftsModule } from './shifts/shifts.module.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { AuditModule } from './audit/audit.module.js';
import { HolidaysModule } from './holidays/holidays.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ModulesModule } from './modules/modules.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AssetsModule } from './assets/assets.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { CompanyUsersModule } from './company-users.module.js';
import { WorkLocationsModule } from './attendance/work-locations.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    ModulesModule,
    LeaveModule,
    EmployeesModule,
    ShiftsModule,
    AttendanceModule,
    AuditModule,
    HolidaysModule,
    NotificationsModule,
    AdminModule,
    AssetsModule,
    DocumentsModule,
    CompanyUsersModule,
    WorkLocationsModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'api',
    }),
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
