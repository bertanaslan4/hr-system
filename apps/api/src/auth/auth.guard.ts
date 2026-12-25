import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, eq } from 'drizzle-orm';
import type { Actor, Role } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { companies, users } from '../db/schema.js';
import { verifyAccessToken } from './token.js';

export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

// Geçici parolayla giriş yapan kullanıcı, parolasını değiştirene kadar yalnızca bu uç noktalara erişebilir.
export const ALLOW_PASSWORD_CHANGE = 'allowPasswordChange';
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);

// Her istekte: Bearer token'ı doğrular, kullanıcıyı veritabanından yükler.
// Pasif kullanıcı, silinmiş kullanıcı ve parolası sonradan değişmiş eski token'lar erişimi kaybeder.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const match = /^Bearer (.+)$/.exec(request.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Oturum açılmamış');

    let claims: { userId: string; issuedAtMs: number };
    try {
      claims = await verifyAccessToken(match[1]);
    } catch {
      throw new UnauthorizedException('Geçersiz veya süresi dolmuş oturum');
    }

    const [user] = await this.database.db
      .select()
      .from(users)
      .where(and(eq(users.id, claims.userId), eq(users.isActive, true)))
      .limit(1);
    if (!user) throw new UnauthorizedException('Geçersiz veya süresi dolmuş oturum');

    // Askıya alınmış şirketin kullanıcıları (süper admin hariç) hiçbir işlem yapamaz.
    if (user.role !== 'platform_admin') {
      const [company] = await this.database.db
        .select({ status: companies.subscriptionStatus })
        .from(companies)
        .where(eq(companies.id, user.companyId))
        .limit(1);
      if (company?.status === 'suspended') {
        throw new ForbiddenException('Şirket hesabınız askıya alınmış. Lütfen Saha İK ile iletişime geçin.');
      }
    }

    // Parola bu token'ın düzenlenmesinden sonra değiştiyse token geçersizdir.
    if (user.passwordChangedAt && claims.issuedAtMs < user.passwordChangedAt.getTime()) {
      throw new UnauthorizedException('Geçersiz veya süresi dolmuş oturum');
    }

    const allowDuringChange = this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (user.mustChangePassword && !allowDuringChange) {
      throw new ForbiddenException('Devam etmek için parolanızı değiştirmeniz gerekiyor');
    }

    const actor: Actor = {
      userId: user.id,
      companyId: user.companyId,
      employeeId: user.employeeId,
      role: user.role,
    };
    request.actor = actor;
    return true;
  }
}
