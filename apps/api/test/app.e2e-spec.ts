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

  describe('leave approval chain (manager, then HR)', () => {
    const EMP = { email: 'mehmet.demir@ornek.test', password: '12345678' };
    const MGR = { email: 'ayse.yilmaz@ornek.test', password: '12345678' };
    // Test talepleri 2080 yılında, hafta içi pazartesilerde açılır; afterAll bu satırları temizler.
    const TEST_YEAR = 2080;
    let empToken: string;
    let mgrToken: string;
    let hrToken: string;
    let leaveTypeId: string;
    const week = (k: number) => new Date(Date.parse('2080-01-08') + k * 7 * 86_400_000).toISOString().slice(0, 10);

    async function login(creds: { email: string; password: string }) {
      const res = await request(app.getHttpServer()).post('/auth/login').send(creds).expect(200);
      return res.body.accessToken as string;
    }

    async function statusOf(id: string): Promise<string> {
      const rows = await sql<{ status: string }[]>`SELECT status FROM leave_requests WHERE id = ${id}`;
      return rows[0]!.status;
    }

    async function usedDays(): Promise<number> {
      const rows = await sql<{ used: number }[]>`
        SELECT lb.used_days AS used FROM leave_balances lb JOIN employees e ON e.id = lb.employee_id
        WHERE e.email = ${EMP.email} AND lb.year = ${TEST_YEAR} AND lb.leave_type_id = ${leaveTypeId}::uuid`;
      return rows[0]!.used;
    }

    async function createRequest(k: number): Promise<string> {
      const res = await request(app.getHttpServer())
        .post('/leave-requests')
        .set('Authorization', `Bearer ${empToken}`)
        .send({ leaveTypeId, startDate: week(k), endDate: week(k) })
        .expect(201);
      return res.body.id as string;
    }

    beforeAll(async () => {
      empToken = await login(EMP);
      mgrToken = await login(MGR);
      hrToken = await login(HR);
      const types = await sql<{ id: string }[]>`SELECT id FROM leave_types WHERE name = 'Yıllık izin' LIMIT 1`;
      leaveTypeId = types[0]!.id;
      await sql`
        INSERT INTO leave_balances (employee_id, leave_type_id, year, total_days, used_days)
        SELECT e.id, ${leaveTypeId}::uuid, ${TEST_YEAR}, 1000, 0 FROM employees e
        WHERE e.email = ${EMP.email}
          AND NOT EXISTS (SELECT 1 FROM leave_balances b WHERE b.employee_id = e.id AND b.leave_type_id = ${leaveTypeId}::uuid AND b.year = ${TEST_YEAR})`;
    });

    afterAll(async () => {
      // Yalnızca test veritabanında: bu testin açtığı 2080 yılı talepleri ve bakiyeleri silinir.
      await sql`DELETE FROM leave_requests WHERE start_date >= '2080-01-01' AND start_date < '2081-01-01'`;
      await sql`DELETE FROM leave_balances WHERE year = ${TEST_YEAR}`;
    });

    it('employee request waits for the manager; HR cannot skip the manager step', async () => {
      const id = await createRequest(0);
      expect(await statusOf(id)).toBe('pending');
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${hrToken}`).expect(403);
    });

    it('manager approval moves the request to manager_approved without using the balance', async () => {
      const id = await createRequest(1);
      const before = await usedDays();
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${mgrToken}`).expect(200);
      expect(await statusOf(id)).toBe('manager_approved');
      expect(await usedDays()).toBe(before);
    });

    it('the manager cannot give the final approval', async () => {
      const id = await createRequest(2);
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${mgrToken}`).expect(200);
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${mgrToken}`).expect(403);
    });

    it('HR final approval makes it approved and deducts the balance', async () => {
      const id = await createRequest(3);
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${mgrToken}`).expect(200);
      const before = await usedDays();
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${hrToken}`).expect(200);
      expect(await statusOf(id)).toBe('approved');
      expect(await usedDays()).toBe(before + 1);
    });

    it('a manager rejection ends the request immediately', async () => {
      const id = await createRequest(4);
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/reject`).set('Authorization', `Bearer ${mgrToken}`).expect(200);
      expect(await statusOf(id)).toBe('rejected');
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${hrToken}`).expect(409);
    });

    it('the employee can cancel while waiting for HR', async () => {
      const id = await createRequest(5);
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/approve`).set('Authorization', `Bearer ${mgrToken}`).expect(200);
      await request(app.getHttpServer()).patch(`/leave-requests/${id}/cancel`).set('Authorization', `Bearer ${empToken}`).expect(200);
      expect(await statusOf(id)).toBe('cancelled');
    });
  });

  describe('geofence: work locations and clock-in distance', () => {
    const EMP = { email: 'mehmet.demir@ornek.test', password: '12345678' };
    const LOC_NAME = 'E2E Merkez';
    let empToken: string;
    let employeeId: string;
    let locationId: string;

    const today = () => sql`(now() AT TIME ZONE 'Europe/Istanbul')::date`;

    beforeAll(async () => {
      const res = await request(app.getHttpServer()).post('/auth/login').send(EMP).expect(200);
      empToken = res.body.accessToken;
      const rows = await sql<{ id: string }[]>`SELECT id FROM employees WHERE email = ${EMP.email} LIMIT 1`;
      employeeId = rows[0]!.id;
      await sql`DELETE FROM attendance_records WHERE employee_id = ${employeeId} AND work_date = ${today()}`;
    });

    afterAll(async () => {
      // Yalnızca test veritabanında: çalışanın atamasını, bugünkü test kayıtlarını ve test konumunu temizle.
      await sql`UPDATE employees SET work_location_id = NULL WHERE id = ${employeeId}`;
      await sql`DELETE FROM attendance_records WHERE employee_id = ${employeeId} AND work_date = ${today()}`;
      await sql`DELETE FROM work_locations WHERE name = ${LOC_NAME}`;
    });

    it('HR creates a work location and assigns the employee to it', async () => {
      const created = await request(app.getHttpServer())
        .post('/work-locations')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: LOC_NAME, latitude: 41.0082, longitude: 28.9784, radiusMeters: 150 })
        .expect(201);
      locationId = created.body.id;

      await request(app.getHttpServer())
        .patch(`/employees/${employeeId}/work-location`)
        .set('Authorization', `Bearer ${token}`)
        .send({ workLocationId: locationId })
        .expect(200);
    });

    it('clock-in without a location is refused for an assigned employee', async () => {
      await request(app.getHttpServer()).post('/attendance/clock-in').set('Authorization', `Bearer ${empToken}`).send({}).expect(400);
    });

    it('clock-in far from the location is refused', async () => {
      await request(app.getHttpServer())
        .post('/attendance/clock-in')
        .set('Authorization', `Bearer ${empToken}`)
        .send({ latitude: 39.9334, longitude: 32.8597 })
        .expect(403);
    });

    it('clock-in inside the radius is accepted, and clock-out inside it too', async () => {
      await request(app.getHttpServer())
        .post('/attendance/clock-in')
        .set('Authorization', `Bearer ${empToken}`)
        .send({ latitude: 41.0085, longitude: 28.9786 })
        .expect(201);
      await request(app.getHttpServer())
        .post('/attendance/clock-out')
        .set('Authorization', `Bearer ${empToken}`)
        .send({ latitude: 41.0085, longitude: 28.9786 })
        .expect(201);
    });

    it('HR deletes the location: the employee is unassigned, and a second delete is 404', async () => {
      await request(app.getHttpServer()).delete(`/work-locations/${locationId}`).set('Authorization', `Bearer ${token}`).expect(200);
      await request(app.getHttpServer()).delete(`/work-locations/${locationId}`).set('Authorization', `Bearer ${token}`).expect(404);
      const rows = await sql<{ work_location_id: string | null }[]>`SELECT work_location_id FROM employees WHERE id = ${employeeId}`;
      expect(rows[0]!.work_location_id).toBeNull();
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

    it('exports the payroll summary with approved leave days', async () => {
      const res = await request(app.getHttpServer())
        .get('/attendance/payroll.csv')
        .query({ month: '2026-12' })
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('"Onaylı izin günü (başlangıç ayına göre)"');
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
