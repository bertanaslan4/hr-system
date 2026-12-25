import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/auth.guard.js';
import { parseOrBadRequest } from '../common/actor.js';
import { AdminService } from './admin.service.js';
import { createPlanSchema, updateCompanySchema, updatePlanSchema } from './admin.dto.js';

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
