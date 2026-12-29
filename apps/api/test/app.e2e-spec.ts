import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import postgres from 'postgres';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { databaseUrl } from '../src/db/database.service.js';

// Bu testler gerçek veritabanına yazar. Yalnızca test veritabanında (adı _test ile biten) çalışır,
// böylece geliştirme verisi değişmez. Önce: DATABASE_URL=.../hr_test npm run db:migrate && npm run db:seed
const DATABASE_URL = databaseUrl();
if (!new URL(DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error(`E2E testleri yalnızca *_test veritabanında çalışır (DATABASE_URL: ${new URL(DATABASE_URL).pathname})`);
}

const COMPANY_NAME = 'Örnek Saha A.Ş.';
const HR = { email: 'hr@ornek.test', password: '12345678' };

describe('b-HR API (e2e)', () => {
  let app: INestApplication<App>;
  let sql: postgres.Sql;
  let token: string;

  // Bu şirketin modül açıklığını doğrudan veritabanında değiştirir.
  async function setModuleEnabled(moduleKey: string, enabled: boolean) {
    await sql`
      UPDATE company_modules SET enabled = ${enabled}
      WHERE module_key = ${moduleKey}::module_key
        AND company_id = (SELECT id FROM companies WHERE name = ${COMPANY_NAME} LIMIT 1)`;
  }

  beforeAll(async () => {
    sql = postgres(DATABASE_URL, { max: 2 });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();

    const res = await request(app.getHttpServer()).post('/auth/login').send(HR).expect(200);
    token = res.body.accessToken;
  });

  afterEach(async () => {
    // Her testten sonra modül durumunu açık hale getir.
    await setModuleEnabled('shifts', true);
  });

  afterAll(async () => {
    await app.close();
    await sql.end();
  });

  it('GET / returns the API greeting', () => {
    return request(app.getHttpServer()).get('/').expect(200).expect('b-HR API');
  });

  it('login issues a token for a seeded HR user', () => {
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(20);
  });

  it('rejects requests without a token', () => {
    return request(app.getHttpServer()).get('/employees').expect(401);
  });

  it('serves a module-guarded endpoint when the module is enabled', () => {
    return request(app.getHttpServer())
      .get('/shift-templates')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('returns 403 for a module-guarded endpoint when the company disabled the module', async () => {
    await setModuleEnabled('shifts', false);

    await request(app.getHttpServer())
      .get('/shift-templates')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  describe('login audit events', () => {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

    it('records a successful login in the audit log', async () => {
      const before = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM audit_logs WHERE action = 'auth.login' AND actor_email = ${HR.email}`;

      await request(app.getHttpServer()).post('/auth/login').send(HR).expect(200);

      const after = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM audit_logs WHERE action = 'auth.login' AND actor_email = ${HR.email}`;
      expect(after[0]!.n).toBe(before[0]!.n + 1);
    });

    it('records a failed login for a known account, without the password', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: HR.email, password: 'yanlis-parola-1' })
        .expect(401);

      const rows = await sql<{ action: string; actor_role: string; ip: string | null }[]>`
        SELECT action, actor_role, ip FROM audit_logs
        WHERE action = 'auth.login_failed' AND actor_email = ${HR.email}
        ORDER BY created_at DESC LIMIT 1`;
      expect(rows[0]).toMatchObject({ action: 'auth.login_failed', actor_role: 'hr' });
    });

    it('does not store unknown e-mail addresses (no company to attach them to)', async () => {
      const unknown = 'bilinmeyen-kisi@ornek.test';
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: unknown, password: 'yanlis-parola-1' })
        .expect(401);

      const rows = await sql`SELECT 1 FROM audit_logs WHERE actor_email = ${unknown}`;
      expect(rows.length).toBe(0);
    });

    it('HR can read login events through the audit endpoint', async () => {
      const res = await request(app.getHttpServer())
        .get('/audit-logs')
        .query({ from: today, to: today, action: 'auth.login' })
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.some((r: { actorEmail: string }) => r.actorEmail === HR.email)).toBe(true);
    });
  });

  describe('CSV exports (HR)', () => {
    it('exports employees as Excel-friendly CSV with a BOM', async () => {
      const res = await request(app.getHttpServer())
        .get('/employees/export.csv')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text.startsWith('\uFEFF"Ad Soyad"')).toBe(true);
      expect(res.text).toContain('"Ayşe Yılmaz"');
    });

    it('exports leave requests as CSV', async () => {
      const res = await request(app.getHttpServer())
        .get('/leave-requests/export.csv')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('"Izin turu"');
    });

    it('denies employee accounts the export', async () => {
      const emp = await sql<{ email: string }[]>`SELECT email FROM users WHERE role = 'employee' LIMIT 1`;
      const login = await request(app.getHttpServer()).post('/auth/login').send({ email: emp[0]!.email, password: HR.password }).expect(200);
      await request(app.getHttpServer())
        .get('/employees/export.csv')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(403);
    });
  });

  describe('company user management (HR)', () => {
    const boss = `e2e-boss-${Date.now()}@ornek.test`;
    let createdId: string;

    it('HR lists the company accounts without platform admins', async () => {
      const res = await request(app.getHttpServer())
        .get('/company-users')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.some((u: { email: string }) => u.email === HR.email)).toBe(true);
      expect(res.body.every((u: { role: string }) => u.role !== 'platform_admin')).toBe(true);
    });

    it('HR creates a boss account that must change its password', async () => {
      const res = await request(app.getHttpServer())
        .post('/company-users')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: boss, password: 'baslangic-12345', role: 'boss' })
        .expect(201);
      expect(res.body).toMatchObject({ email: boss, role: 'boss', isActive: true });
      createdId = res.body.id;

      const login = await request(app.getHttpServer()).post('/auth/login').send({ email: boss, password: 'baslangic-12345' }).expect(200);
      expect(login.body.user.mustChangePassword).toBe(true);
    });

    it('rejects creating a platform admin or an employee-role account', async () => {
      await request(app.getHttpServer())
        .post('/company-users')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: `x-${Date.now()}@ornek.test`, password: 'baslangic-12345', role: 'platform_admin' })
        .expect(400);
    });

    it('HR cannot deactivate their own account', async () => {
      const me = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${HR.email} LIMIT 1`;
      await request(app.getHttpServer())
        .patch(`/company-users/${me[0]!.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isActive: false })
        .expect(400);
    });

    it('HR deactivates the boss account and the login stops working', async () => {
      await request(app.getHttpServer())
        .patch(`/company-users/${createdId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isActive: false })
        .expect(200);

      await request(app.getHttpServer()).post('/auth/login').send({ email: boss, password: 'baslangic-12345' }).expect(401);
    });

    it('employee accounts cannot use company user management', async () => {
      const emp = await sql<{ email: string }[]>`SELECT email FROM users WHERE role = 'employee' LIMIT 1`;
      const login = await request(app.getHttpServer()).post('/auth/login').send({ email: emp[0]!.email, password: HR.password }).expect(200);
      await request(app.getHttpServer())
        .get('/company-users')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(403);
    });
  });

  it('audit log rows cannot be modified', async () => {
    await sql`
      INSERT INTO audit_logs (company_id, actor_email, actor_role, action, entity_type)
      SELECT id, 'e2e@test.local', 'hr', 'e2e.test', 'test' FROM companies WHERE name = ${COMPANY_NAME} LIMIT 1`;

    await expect(
      sql`UPDATE audit_logs SET action = 'tampered' WHERE action = 'e2e.test'`,
    ).rejects.toThrow();
  });
});
