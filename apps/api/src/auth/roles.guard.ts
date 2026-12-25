import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../common/actor.js';
import { ROLES } from './auth.guard.js';

// @Roles(...) yoksa herkes erişebilir; varsa yalnızca listedeki roller.
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!allowed) return true;

    const actor = context.switchToHttp().getRequest().actor as { role: Role } | undefined;
    if (!actor || !allowed.includes(actor.role)) {
      throw new ForbiddenException('Bu işlem için yetkiniz yok');
    }
    return true;
  }
}
