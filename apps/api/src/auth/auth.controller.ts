import { BadRequestException, Body, Controller, Get, HttpCode, HttpException, HttpStatus, Ip, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, type Actor, parseOrBadRequest } from '../common/actor.js';
import { AuditService } from '../audit/audit.service.js';
import { DatabaseService } from '../db/database.service.js';
import { loginEvents, users } from '../db/schema.js';
import { and, eq, sql } from 'drizzle-orm';
import { AllowPasswordChange, Public } from './auth.guard.js';
import { hashPassword, verifyPassword } from './password.js';
import { signAccessToken, TOKEN_TTL_SECONDS } from './token.js';

const loginSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: z.string().min(8).max(128),
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'Yeni parola eskisiyle aynı olamaz',
    path: ['newPassword'],
  });

// Basit deneme sınırı: aynı e-postadan 15 dakikada 5 hatalı giriş sonrası kısa süre kilit.
// Süreç içi bellekte tutulur (tek sunucu için); birden çok sunucuda paylaşılan depo gerekir.
const MAX_FAILED_LOGINS = 5;
const LOGIN_WINDOW_MS = 15 * 60_000;
const failedLogins = new Map<string, { count: number; firstAt: number }>();

// Kullanıcı yokken de aynı süre harcamak için (e-posta sızıntısını önlemek amacıyla) sahte karma.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'));


@Controller('auth')
export class AuthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Ip() ip: string) {
    const { email, password } = parseOrBadRequest(loginSchema, body);
    const key = email.toLowerCase();
    const attempts = failedLogins.get(key);
    if (attempts && Date.now() - attempts.firstAt < LOGIN_WINDOW_MS && attempts.count >= MAX_FAILED_LOGINS) {
      throw new HttpException('Çok fazla hatalı deneme. Lütfen 15 dakika sonra tekrar deneyin.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const [user] = await this.database.db
      .select()
      .from(users)
      .where(eq(sql`lower(${users.email})`, email.toLowerCase()))
      .limit(1);

    const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !user.isActive || !ok) {
      const current = failedLogins.get(key);
      if (!current || Date.now() - current.firstAt >= LOGIN_WINDOW_MS) {
        failedLogins.set(key, { count: 1, firstAt: Date.now() });
      } else {
        current.count += 1;
      }
      // Şirketi bilinen (kayıtlı) hesaplar için denetim kaydı yazılır. Kayıtlı olmayan e-postalar
      // hangi şirkete ait olduğu bilinmediği için kaydedilemez.
      if (user) {
        await this.audit.recordAnonymous({
          companyId: user.companyId,
          actorUserId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: 'auth.login_failed',
          entityType: 'user',
          entityId: user.id,
          ip: ip ?? null,
        });
      }
      throw new UnauthorizedException('E-posta veya parola hatalı');
    }
    failedLogins.delete(key);

    await this.database.db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));
    await this.database.db.insert(loginEvents).values({ companyId: user.companyId, userId: user.id });
    await this.audit.recordAnonymous({
      companyId: user.companyId,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      ip: ip ?? null,
    });

    return {
      accessToken: await signAccessToken(user.id),
      tokenType: 'Bearer',
      expiresIn: TOKEN_TTL_SECONDS,
      user: {
        id: user.id,
        role: user.role,
        companyId: user.companyId,
        employeeId: user.employeeId,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  // Oturumdaki kullanıcı kendi parolasını değiştirir. Eski token'lar geçersiz olur; yeni token döner.
  @AllowPasswordChange()
  @Post('change-password')
  @HttpCode(200)
  async changePassword(@CurrentActor() actor: Actor, @Body() body: unknown) {
    const { currentPassword, newPassword } = parseOrBadRequest(changePasswordSchema, body);
    const [user] = await this.database.db
      .select()
      .from(users)
      .where(and(eq(users.id, actor.userId), eq(users.isActive, true)))
      .limit(1);
    if (!user) throw new UnauthorizedException('Oturum geçersiz');

    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) {
      // 400: 401 dönerse web istemcisi oturumu kapatır; burada oturum geçerli, yalnızca parola yanlış.
      throw new BadRequestException('Mevcut parola hatalı');
    }

    const changedAt = new Date();
    await this.database.db
      .update(users)
      .set({
        passwordHash: await hashPassword(newPassword),
        mustChangePassword: false,
        passwordChangedAt: changedAt,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    return { accessToken: await signAccessToken(user.id), tokenType: 'Bearer', expiresIn: TOKEN_TTL_SECONDS };
  }

  @AllowPasswordChange()
  @Get('me')
  me(@CurrentActor() actor: Actor) {
    return actor;
  }
}
