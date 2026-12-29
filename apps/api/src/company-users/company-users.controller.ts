import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Audit } from '../audit/audit.decorator.js';
import { Roles } from '../auth/auth.guard.js';
import { type Actor, CurrentActor, parseOrBadRequest } from '../common/actor.js';
import {
  createCompanyUserSchema,
  resetCompanyUserPasswordSchema,
  updateCompanyUserSchema,
} from './company-users.dto.js';
import { CompanyUsersService } from './company-users.service.js';

@Controller('company-users')
@Roles('hr')
export class CompanyUsersController {
  constructor(private readonly users: CompanyUsersService) {}

  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.users.list(actor);
  }

  @Post()
  @Audit({ action: 'company_user.create', entityType: 'user' })
  create(@CurrentActor() actor: Actor, @Body() body: unknown) {
    return this.users.create(actor, parseOrBadRequest(createCompanyUserSchema, body));
  }

  @Patch(':id')
  @HttpCode(200)
  @Audit({ action: 'company_user.set_active', entityType: 'user', idParam: 'id' })
  setActive(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    return this.users.setActive(actor, parseOrBadRequest(z.uuid(), id), parseOrBadRequest(updateCompanyUserSchema, body));
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @Audit({ action: 'company_user.reset_password', entityType: 'user', idParam: 'id' })
  resetPassword(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() body: unknown) {
    const { password } = parseOrBadRequest(resetCompanyUserPasswordSchema, body);
    return this.users.resetPassword(actor, parseOrBadRequest(z.uuid(), id), password);
  }
}
