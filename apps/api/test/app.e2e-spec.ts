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

  it('audit log rows cannot be modified', async () => {
    await sql`
      INSERT INTO audit_logs (company_id, actor_email, actor_role, action, entity_type)
      SELECT id, 'e2e@test.local', 'hr', 'e2e.test', 'test' FROM companies WHERE name = ${COMPANY_NAME} LIMIT 1`;

    await expect(
      sql`UPDATE audit_logs SET action = 'tampered' WHERE action = 'e2e.test'`,
    ).rejects.toThrow();
  });
});
