import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { enabledModules } from './company-modules.js';
import { ModuleGuard } from './module.guard.js';

vi.mock('./company-modules.js', () => ({
  enabledModules: vi.fn(),
}));

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

function contextWith(actor: Actor | undefined): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ actor }) }),
  } as unknown as ExecutionContext;
}

function actor(overrides: Partial<Actor> = {}): Actor {
  return {
    userId: 'user-1',
    companyId: COMPANY_ID,
    employeeId: null,
    role: 'hr',
    ...overrides,
  } as Actor;
}

describe('ModuleGuard', () => {
  let reflector: Reflector;
  let guard: ModuleGuard;
  const db = {};
  const database = { db } as unknown as DatabaseService;

  beforeEach(() => {
    vi.mocked(enabledModules).mockReset();
    reflector = new Reflector();
    guard = new ModuleGuard(reflector, database);
  });

  function requireModule(key: string | undefined) {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(key);
  }

  it('allows endpoints without @RequireModule', async () => {
    requireModule(undefined);

    await expect(guard.canActivate(contextWith(actor()))).resolves.toBe(true);
    expect(enabledModules).not.toHaveBeenCalled();
  });

  it('allows the platform admin regardless of company modules', async () => {
    requireModule('shifts');

    await expect(guard.canActivate(contextWith(actor({ role: 'platform_admin' })))).resolves.toBe(true);
    expect(enabledModules).not.toHaveBeenCalled();
  });

  it('allows access when the module is enabled for the actor company', async () => {
    requireModule('shifts');
    vi.mocked(enabledModules).mockResolvedValue(new Set(['employees', 'shifts']) as never);

    await expect(guard.canActivate(contextWith(actor()))).resolves.toBe(true);
    expect(enabledModules).toHaveBeenCalledWith(db, COMPANY_ID);
  });

  it('rejects with 403 when the module is disabled for the company', async () => {
    requireModule('shifts');
    vi.mocked(enabledModules).mockResolvedValue(new Set(['employees', 'leave']) as never);

    await expect(guard.canActivate(contextWith(actor()))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('checks the module of the actor company only', async () => {
    requireModule('assets');
    vi.mocked(enabledModules).mockResolvedValue(new Set(['employees']) as never);
    const otherCompany = '22222222-2222-4222-8222-222222222222';

    await expect(guard.canActivate(contextWith(actor({ companyId: otherCompany })))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(enabledModules).toHaveBeenCalledWith(db, otherCompany);
  });
});
