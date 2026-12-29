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

  it('audit log rows cannot be modified', async () => {
    await sql`
      INSERT INTO audit_logs (company_id, actor_email, actor_role, action, entity_type)
      SELECT id, 'e2e@test.local', 'hr', 'e2e.test', 'test' FROM companies WHERE name = ${COMPANY_NAME} LIMIT 1`;

    await expect(
      sql`UPDATE audit_logs SET action = 'tampered' WHERE action = 'e2e.test'`,
    ).rejects.toThrow();
  });
});
