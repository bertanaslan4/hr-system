import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/auth.guard.js';
import { parseOrBadRequest } from '../common/actor.js';
import { AdminService } from './admin.service.js';
import {
  createCompanySchema,
  createHrUserSchema,
  createPlanSchema,
  resetHrPasswordSchema,
  updateCompanyModulesSchema,
  updateCompanySchema,
  updateCompanyUserSchema,
  updatePlanSchema,
} from './admin.dto.js';

// Süper admin uç noktaları: yalnızca platform_admin rolü.
@Controller('admin')
@Roles('platform_admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview() {
    return this.admin.overview();
  }

  @Get('companies')
  companies() {
    return this.admin.listCompanies();
  }

  @Post('companies')
  createCompany(@Body() body: unknown) {
    return this.admin.createCompany(parseOrBadRequest(createCompanySchema, body));
  }

  @Get('companies/:id')
  companyDetail(@Param('id') id: string) {
    return this.admin.companyDetail(parseOrBadRequest(z.uuid(), id));
  }

  @Patch('companies/:id/modules')
  updateCompanyModules(@Param('id') id: string, @Body() body: unknown) {
    return this.admin.updateCompanyModules(
      parseOrBadRequest(z.uuid(), id),
      parseOrBadRequest(updateCompanyModulesSchema, body),
    );
  }

  @Post('companies/:id/hr-users')
  createHrUser(@Param('id') id: string, @Body() body: unknown) {
    return this.admin.createHrUser(parseOrBadRequest(z.uuid(), id), parseOrBadRequest(createHrUserSchema, body));
  }

  @Patch('companies/:id/users/:userId')
  updateHrUser(@Param('id') id: string, @Param('userId') userId: string, @Body() body: unknown) {
    return this.admin.updateHrUser(
      parseOrBadRequest(z.uuid(), id),
      parseOrBadRequest(z.uuid(), userId),
      parseOrBadRequest(updateCompanyUserSchema, body),
    );
  }

  @Post('companies/:id/users/:userId/reset-password')
  resetHrPassword(@Param('id') id: string, @Param('userId') userId: string, @Body() body: unknown) {
    const { password } = parseOrBadRequest(resetHrPasswordSchema, body);
    return this.admin.resetHrPassword(parseOrBadRequest(z.uuid(), id), parseOrBadRequest(z.uuid(), userId), password);
  }

  @Patch('companies/:id')
  updateCompany(@Param('id') id: string, @Body() body: unknown) {
    return this.admin.updateCompany(parseOrBadRequest(z.uuid(), id), parseOrBadRequest(updateCompanySchema, body));
  }

  @Get('plans')
  plans() {
    return this.admin.listPlans();
  }

  @Post('plans')
  createPlan(@Body() body: unknown) {
    return this.admin.createPlan(parseOrBadRequest(createPlanSchema, body));
  }

  @Patch('plans/:id')
  updatePlan(@Param('id') id: string, @Body() body: unknown) {
    return this.admin.updatePlan(parseOrBadRequest(z.uuid(), id), parseOrBadRequest(updatePlanSchema, body));
  }
}
