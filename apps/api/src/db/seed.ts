// Geliştirme verisi: bir şirket, izin türleri, çalışanlar, bakiye ve giriş hesapları.
// Çalıştırma: npm run db:seed (önce db:migrate). Tekrar çalıştırılabilir.
//
// UYARI: DEV_PASSWORD yalnızca yerel geliştirme içindir. Gerçek ortamda kullanılmamalı.
import { eq } from 'drizzle-orm';
import { hashPassword } from '../auth/password.js';
import { DatabaseService } from './database.service.js';
import { inArray } from 'drizzle-orm';
import { companies, employees, leaveBalances, leaveTypes, publicHolidays, users } from './schema.js';

const DEV_PASSWORD = '12345678';
const companyName = 'Örnek Saha A.Ş.';
const year = new Date().getFullYear();

async function seed(): Promise<void> {
  const database = new DatabaseService();
  const db = database.db;

  try {
    // companies.name benzersiz değil; bu yüzden önce ara, yoksa oluştur.
    const existing = await db.query.companies.findFirst({
      where: (c, { eq }) => eq(c.name, companyName),
    });
    const companyRow =
      existing ?? (await db.insert(companies).values({ name: companyName }).returning())[0];
    if (!companyRow) throw new Error('company could not be created');

    const types = await db
      .insert(leaveTypes)
      .values([
        { companyId: companyRow.id, name: 'Yıllık izin', paid: true, defaultDays: 14 },
        { companyId: companyRow.id, name: 'Mazeret izni', paid: false, defaultDays: 5 },
        { companyId: companyRow.id, name: 'Hastalık raporu', paid: true, defaultDays: 0, excludeNonWorkingDays: false },
      ])
      .onConflictDoNothing()
      .returning();

    // Sabit tarihli resmi tatiller (2026-2027). Dini bayramlar İK tarafından girilir.
    const fixed = ['01-01', '04-23', '05-01', '05-19', '07-15', '08-30', '10-29'];
    const names: Record<string, string> = { '01-01': 'Yılbaşı', '04-23': 'Ulusal Egemenlik ve Çocuk Bayramı', '05-01': 'Emek ve Dayanışma Günü', '05-19': "Atatürk'ü Anma, Gençlik ve Spor Bayramı", '07-15': 'Demokrasi ve Millî Birlik Günü', '08-30': 'Zafer Bayramı', '10-29': 'Cumhuriyet Bayramı' };
    await db
      .insert(publicHolidays)
      .values([2026, 2027].flatMap((y) => fixed.map((md) => ({ companyId: companyRow.id, holidayDate: `${y}-${md}`, name: names[md] }))))
      .onConflictDoNothing();

    await db
      .insert(employees)
      .values([
        {
          companyId: companyRow.id,
          fullName: 'Ayşe Yılmaz',
          email: 'ayse.yilmaz@ornek.test',
          title: 'Saha Operasyon Müdürü',
          workType: 'office',
          hiredAt: '2020-03-01',
        },
        {
          companyId: companyRow.id,
          fullName: 'Mehmet Demir',
          email: 'mehmet.demir@ornek.test',
          title: 'Saha Teknisyeni',
          workType: 'shift',
          hiredAt: '2023-07-15',
        },
      ])
      .onConflictDoNothing();

    const findEmployee = (email: string) =>
      db.query.employees.findFirst({
        where: (e, { and, eq }) => and(eq(e.companyId, companyRow.id), eq(e.email, email)),
      });
    const manager = await findEmployee('ayse.yilmaz@ornek.test');
    const worker = await findEmployee('mehmet.demir@ornek.test');
    if (!manager || !worker) throw new Error('seed employees missing');

    // Mehmet'in yöneticisi Ayşe (onay yetkisi için gerekli).
    await db.update(employees).set({ managerId: manager.id }).where(eq(employees.id, worker.id));

    const annual = types.find((t) => t.name === 'Yıllık izin');
    const annualType =
      annual ?? (await db.query.leaveTypes.findFirst({ where: (t, { and, eq }) => and(eq(t.companyId, companyRow.id), eq(t.name, 'Yıllık izin')) }));
    if (!annualType) throw new Error('annual leave type missing');

    await db
      .insert(leaveBalances)
      .values({ employeeId: worker.id, leaveTypeId: annualType.id, year, totalDays: 14, usedDays: 0 })
      .onConflictDoNothing();

    const passwordHash = await hashPassword(DEV_PASSWORD);
    await db
      .insert(users)
      .values([
        { companyId: companyRow.id, email: 'hr@ornek.test', role: 'hr', passwordHash },
        { companyId: companyRow.id, email: 'ayse.yilmaz@ornek.test', role: 'employee', employeeId: manager.id, passwordHash },
        { companyId: companyRow.id, email: 'mehmet.demir@ornek.test', role: 'employee', employeeId: worker.id, passwordHash },
        { companyId: companyRow.id, email: 'patron@ornek.test', role: 'boss', passwordHash },
      ])
      .onConflictDoNothing();

    // Mevcut geliştirme hesaplarının parolasını da eşitle (onConflictDoNothing eski karmayı bırakır).
    await db
      .update(users)
      .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
      .where(inArray(users.email, ['hr@ornek.test', 'ayse.yilmaz@ornek.test', 'mehmet.demir@ornek.test', 'patron@ornek.test']));

    console.log('seed tamam: şirket, izin türleri, çalışanlar, bakiye ve giriş hesapları hazır.');
  } finally {
    await database.onModuleDestroy();
  }
}

await seed();
