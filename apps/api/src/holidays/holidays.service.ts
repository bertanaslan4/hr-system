import { ConflictException, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { publicHolidays } from '../db/schema.js';
import { notifyCompanyUsers } from '../notifications/notify.js';

function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (typeof e === 'object' && e !== null && 'code' in e ? (e as { code: unknown }).code : undefined);
  const cause = typeof err === 'object' && err !== null && 'cause' in err ? (err as { cause: unknown }).cause : undefined;
  return code(err) === '23505' || code(cause) === '23505';
}

@Injectable()
export class HolidaysService {
  constructor(private readonly database: DatabaseService) {}

  list(actor: Actor) {
    return this.database.db
      .select({ id: publicHolidays.id, date: publicHolidays.holidayDate, name: publicHolidays.name })
      .from(publicHolidays)
      .where(eq(publicHolidays.companyId, actor.companyId))
      .orderBy(asc(publicHolidays.holidayDate));
  }

  async create(actor: Actor, input: { date: string; name: string }) {
    try {
      const [created] = await this.database.db
        .insert(publicHolidays)
        .values({ companyId: actor.companyId, holidayDate: input.date, name: input.name })
        .returning();
      await notifyCompanyUsers(this.database.db, actor.companyId, {
        type: 'holiday_added',
        title: 'Yeni resmi tatil',
        body: `${created.holidayDate} · ${created.name}`,
      });
      return { id: created.id, date: created.holidayDate, name: created.name };
    } catch (err) {
      // Aynı tarihte ikinci tatil (benzersiz kısıt). Drizzle hatayı sarar; kod cause içinde de olabilir.
      if (isUniqueViolation(err)) {
        throw new ConflictException('Bu tarihte zaten bir tatil tanımlı');
      }
      throw err;
    }
  }
}
