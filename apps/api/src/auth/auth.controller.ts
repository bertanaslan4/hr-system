import { BadRequestException, Body, Controller, Get, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, type Actor, parseOrBadRequest } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { users } from '../db/schema.js';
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

// Kullanıcı yokken de aynı süre harcamak için (e-posta sızıntısını önlemek amacıyla) sahte karma.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'));


@Controller('auth')
export class AuthController {
  constructor(private readonly database: DatabaseService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown) {
    const { email, password } = parseOrBadRequest(loginSchema, body);
    const [user] = await this.database.db
      .select()
      .from(users)
      .where(eq(sql`lower(${users.email})`, email.toLowerCase()))
      .limit(1);

    const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !user.isActive || !ok) {
      throw new UnauthorizedException('E-posta veya parola hatalı');
    }

    await this.database.db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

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
