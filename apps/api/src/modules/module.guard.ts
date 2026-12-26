import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { enabledModules } from './company-modules.js';
import { type ModuleKey } from './module-keys.js';
import { REQUIRED_MODULE } from './modules.decorator.js';

// @RequireModule ile işaretli uç noktalar için şirket modülünü denetler. AuthGuard'dan sonra çalışır.
@Injectable()
export class ModuleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<ModuleKey | undefined>(REQUIRED_MODULE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;

    const actor = context.switchToHttp().getRequest().actor as Actor | undefined;
    if (!actor || actor.role === 'platform_admin') return true;

    const enabled = await enabledModules(this.database.db, actor.companyId);
    if (!enabled.has(required)) {
      throw new ForbiddenException('Bu modül şirketiniz için etkin değil');
    }
    return true;
  }
}
