import { and, eq, inArray } from 'drizzle-orm';
import type { Database } from '../db/database.service.js';
import { companyModules } from '../db/schema.js';
import { CORE_MODULES, MODULE_KEYS, type ModuleKey } from './module-keys.js';

type Writer = Pick<Database, 'insert' | 'select'>;

// Yeni şirkete tüm modülleri açık olarak yazar (satır yoksa modül kapalı sayıldığı için zorunlu).
export async function ensureCompanyModules(db: Writer, companyId: string) {
  await db
    .insert(companyModules)
    .values(MODULE_KEYS.map((moduleKey) => ({ companyId, moduleKey, enabled: true })))
    .onConflictDoNothing();
}

// Şirketin açık modüllerini döndürür. Satırı olmayan modül kapalıdır.
export async function enabledModules(db: Writer, companyId: string): Promise<Set<ModuleKey>> {
  const rows = await db
    .select({ moduleKey: companyModules.moduleKey })
    .from(companyModules)
    .where(and(eq(companyModules.companyId, companyId), eq(companyModules.enabled, true)));
  const set = new Set<ModuleKey>(rows.map((r) => r.moduleKey));
  for (const core of CORE_MODULES) set.add(core);
  return set;
}

export async function moduleStates(db: Writer, companyId: string, keys: readonly ModuleKey[] = MODULE_KEYS) {
  const rows = await db
    .select({ moduleKey: companyModules.moduleKey, enabled: companyModules.enabled })
    .from(companyModules)
    .where(and(eq(companyModules.companyId, companyId), inArray(companyModules.moduleKey, [...keys])));
  return keys.map((key) => ({
    key,
    enabled: CORE_MODULES.includes(key) || Boolean(rows.find((r) => r.moduleKey === key)?.enabled),
    core: CORE_MODULES.includes(key),
  }));
}
