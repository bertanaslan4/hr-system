import { Module } from '@nestjs/common';
import { CompanyUsersController } from './company-users/company-users.controller.js';
import { CompanyUsersService } from './company-users/company-users.service.js';

@Module({
  controllers: [CompanyUsersController],
  providers: [CompanyUsersService],
})
export class CompanyUsersModule {}
