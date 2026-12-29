import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { hashPassword } from '../auth/password.js';
import { DatabaseService } from '../db/database.service.js';
import { users } from '../db/schema.js';
import type { CreateCompanyUserInput, UpdateCompanyUserInput } from './company-users.dto.js';

// Şirket içi hesap yönetimi. Yalnızca kendi şirketinin hesaplarına dokunulabilir;
// süper admin hesapları ve kendi hesabını pasife alma engellenir.
const MANAGED_ROLES = ['hr', 'boss', 'employee'] as const;

function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (typeof e === 'object' && e !== null && 'code' in e ? (e as { code: unknown }).code : undefined);
  const cause = typeof err === 'object' && err !== null && 'cause' in err ? (err as { cause: unknown }).cause : undefined;
  return code(err) === '23505' || code(cause) === '23505';
}

@Injectable()
export class CompanyUsersService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  list(actor: Actor) {
    return this.db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        employeeId: users.employeeId,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .where(and(eq(users.companyId, actor.companyId), inArray(users.role, [...MANAGED_ROLES])))
      .orderBy(asc(users.email));
  }

  async create(actor: Actor, input: CreateCompanyUserInput) {
    try {
      const [created] = await this.db
        .insert(users)
        .values({
          companyId: actor.companyId,
          email: input.email,
          role: input.role,
          passwordHash: await hashPassword(input.password),
          mustChangePassword: true,
        })
        .returning({ id: users.id, email: users.email, role: users.role, isActive: users.isActive });
      return created;
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Bu e-posta ile zaten bir hesap var');
      throw err;
    }
  }

  async setActive(actor: Actor, userId: string, input: UpdateCompanyUserInput) {
    if (!input.isActive && userId === actor.userId) {
      throw new BadRequestException('Kendi hesabınızı pasife alamazsınız');
    }
    const [updated] = await this.db
      .update(users)
      .set({ isActive: input.isActive, updatedAt: new Date() })
      .where(this.managedUser(actor, userId))
      .returning({ id: users.id, isActive: users.isActive });
    if (!updated) throw new NotFoundException('Kullanıcı bulunamadı');
    return updated;
  }

  // Parola sıfırlama: kullanıcı bir sonraki girişte değiştirir; eski oturumlar geçersiz olur.
  async resetPassword(actor: Actor, userId: string, password: string) {
    const [updated] = await this.db
      .update(users)
      .set({
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
        passwordChangedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(this.managedUser(actor, userId))
      .returning({ id: users.id });
    if (!updated) throw new NotFoundException('Kullanıcı bulunamadı');
    return updated;
  }

  private managedUser(actor: Actor, userId: string) {
    return and(
      eq(users.id, userId),
      eq(users.companyId, actor.companyId),
      inArray(users.role, [...MANAGED_ROLES]),
    );
  }
}
