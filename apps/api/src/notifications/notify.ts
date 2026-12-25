import { and, eq } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { notifications, users } from '../db/schema.js';

export type NotificationInput = { type: string; title: string; body: string };

// Hem veritabanı hem işlem (transaction) için çalışır.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Executor = Pick<PgDatabase<any, any, any>, 'insert' | 'select'>;

// Bir çalışanın (giriş hesabı olan) aktif kullanıcılarına bildirim.
export async function notifyEmployeeUsers(
  db: Executor,
  companyId: string,
  employeeId: string,
  input: NotificationInput,
) {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.companyId, companyId), eq(users.employeeId, employeeId), eq(users.isActive, true)));
  await insertFor(db, companyId, rows.map((r) => r.id), input);
}

// Şirketteki tüm aktif kullanıcılara bildirim (ör. yeni resmi tatil).
export async function notifyCompanyUsers(db: Executor, companyId: string, input: NotificationInput) {
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.companyId, companyId), eq(users.isActive, true)));
  await insertFor(db, companyId, rows.map((r) => r.id), input);
}

async function insertFor(db: Executor, companyId: string, userIds: string[], input: NotificationInput) {
  if (userIds.length === 0) return;
  await db.insert(notifications).values(
    userIds.map((recipientUserId) => ({ companyId, recipientUserId, ...input })),
  );
}
