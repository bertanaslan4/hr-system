import { createParamDecorator, type ExecutionContext, BadRequestException, ForbiddenException } from '@nestjs/common';
import type { z } from 'zod';

export type Role = 'employee' | 'hr' | 'boss' | 'platform_admin';

// İstek kimliği: AuthGuard her istekte veritabanından doldurur (token'a güvenilmez).
export type Actor = {
  userId: string;
  companyId: string;
  employeeId: string | null;
  role: Role;
};

export type EmployeeActor = Actor & { employeeId: string };

export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => {
  return ctx.switchToHttp().getRequest().actor as Actor;
});

// Çalışan kaydı gerektiren işlemler (talep açma, onay) için.
export function requireEmployee(actor: Actor): EmployeeActor {
  if (!actor.employeeId) {
    throw new ForbiddenException('Bu hesap bir çalışan kaydına bağlı değil');
  }
  return { ...actor, employeeId: actor.employeeId };
}

export function parseOrBadRequest<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new BadRequestException(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  }
  return result.data;
}
