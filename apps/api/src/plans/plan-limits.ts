import { UnprocessableEntityException } from '@nestjs/common';
import { and, count, eq } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { companies, employees, plans } from '../db/schema.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Executor = Pick<PgDatabase<any, any, any>, 'select'>;

// Şirketin paketindeki aktif çalışan limiti doluysa yeni çalışan eklenmez. Paket yoksa ya da sınır boşsa sınır yok.
export async function assertPlanCapacity(db: Executor, companyId: string) {
  const [row] = await db
    .select({ max: plans.maxEmployees })
    .from(companies)
    .leftJoin(plans, eq(plans.id, companies.planId))
    .where(eq(companies.id, companyId))
    .limit(1);
  if (row?.max === null || row?.max === undefined) return;

  const [active] = await db
    .select({ total: count() })
    .from(employees)
    .where(and(eq(employees.companyId, companyId), eq(employees.status, 'active')));
  if (Number(active?.total ?? 0) >= row.max) {
    throw new UnprocessableEntityException(
      `Paket çalışan limitine ulaşıldı (${row.max}). Paketinizi yükseltmek için Saha İK ile iletişime geçin.`,
    );
  }
}
