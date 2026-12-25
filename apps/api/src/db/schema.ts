import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Çalışma tipi: vardiyalı/saha veya ofis. Hedef sektörlerin ikisi de desteklenir.
export const workTypeEnum = pgEnum('work_type', ['shift', 'office']);
export const employeeStatusEnum = pgEnum('employee_status', ['active', 'inactive']);
export const leaveStatusEnum = pgEnum('leave_status', [
  'pending',
  'approved',
  'rejected',
  'cancelled',
]);

// employee: çalışan (kendi talebini açar, yönetici ise ekibinin talebini onaylar)
// hr: İK (şirket geneli yönetim)
// boss: patron, salt okunur izleyici
export const userRoleEnum = pgEnum('user_role', ['employee', 'hr', 'boss', 'platform_admin']);
export const subscriptionStatusEnum = pgEnum('subscription_status', ['trial', 'active', 'suspended']);

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

// Kiracı (müşteri şirket). Diğer tüm tablolar company_id ile ayrılır.
// Fiyat paketleri. Tutarlar kuruş cinsinden tutulur (1 TL = 100). maxEmployees boşsa sınırsız.
export const plans = pgTable(
  'plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    monthlyPriceKurus: integer('monthly_price_kurus').notNull().default(0),
    yearlyPriceKurus: integer('yearly_price_kurus').notNull().default(0),
    maxEmployees: integer('max_employees'),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex('plans_code_uq').on(t.code)],
);

export const companies = pgTable('companies', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  planId: uuid('plan_id').references(() => plans.id, { onDelete: 'set null' }),
  subscriptionStatus: subscriptionStatusEnum('subscription_status').notNull().default('active'),
  ...timestamps,
});

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    managerId: uuid('manager_id').references((): AnyPgColumn => employees.id, {
      onDelete: 'set null',
    }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    title: text('title'),
    workType: workTypeEnum('work_type').notNull(),
    status: employeeStatusEnum('status').notNull().default('active'),
    hiredAt: date('hired_at').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('employees_company_email_uq').on(t.companyId, t.email)],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    // Çalışan olmayan kullanıcılar (ör. patron, İK) için boş olabilir.
    employeeId: uuid('employee_id')
      .unique()
      .references(() => employees.id, { onDelete: 'set null' }),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    // İK geçici parola atadıysa true: kullanıcı bir sonraki girişte parolasını değiştirmek zorunda.
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    // Parola her değiştiğinde güncellenir; bundan eski tarihli token'ları geçersiz kılar.
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('users_email_uq').on(sql`lower(${t.email})`)],
);

export const leaveTypes = pgTable(
  'leave_types',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    paid: boolean('paid').notNull().default(true),
    // Varsayılan yıllık hak (gün). Yıllık izin için İş Kanunu m.53 kademelerinden biri (14/20/26).
    defaultDays: integer('default_days').notNull().default(0),
    // true ise izin günlerinden hafta sonu ve resmi tatiller düşülür (çalışma günü sayılır).
    excludeNonWorkingDays: boolean('exclude_non_working_days').notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex('leave_types_company_name_uq').on(t.companyId, t.name)],
);

export const leaveBalances = pgTable(
  'leave_balances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveTypeId: uuid('leave_type_id')
      .notNull()
      .references(() => leaveTypes.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    totalDays: integer('total_days').notNull().default(0),
    usedDays: integer('used_days').notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('leave_balances_emp_type_year_uq').on(t.employeeId, t.leaveTypeId, t.year),
    check('leave_balances_used_non_negative', sql`${t.usedDays} >= 0`),
  ],
);

export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Kiracı filtresi için employee'dan kopyalanır; sorgularda doğrudan kullanılır.
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveTypeId: uuid('leave_type_id')
      .notNull()
      .references(() => leaveTypes.id, { onDelete: 'restrict' }),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    days: integer('days').notNull(),
    status: leaveStatusEnum('status').notNull().default('pending'),
    reason: text('reason'),
    decidedBy: uuid('decided_by').references(() => employees.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('leave_requests_company_status_idx').on(t.companyId, t.status),
    index('leave_requests_employee_idx').on(t.employeeId),
    check('leave_requests_dates_valid', sql`${t.endDate} >= ${t.startDate}`),
    check('leave_requests_days_positive', sql`${t.days} > 0`),
  ],
);

// Vardiya şablonu: "08:00–16:00" gibi adlandırılmış bir zaman aralığı. Bitiş başlangıçtan önceyse gece vardiyası.
export const shiftTemplates = pgTable(
  'shift_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('shift_templates_company_name_uq').on(t.companyId, t.name)],
);

// Bir çalışanın belirli bir günde hangi vardiyada olduğu. Çalışan + gün başına en fazla bir kayıt.
export const shiftAssignments = pgTable(
  'shift_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id')
      .notNull()
      .references(() => shiftTemplates.id, { onDelete: 'cascade' }),
    workDate: date('work_date').notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('shift_assignments_employee_date_uq').on(t.employeeId, t.workDate),
    index('shift_assignments_company_date_idx').on(t.companyId, t.workDate),
  ],
);

// Resmi tatil ve şirkete özel tatil günleri. Dini bayramlar tarihleri yıldan yıla değiştiği için İK tarafından girilir.
export const publicHolidays = pgTable(
  'public_holidays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    holidayDate: date('holiday_date').notNull(),
    name: text('name').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('public_holidays_company_date_uq').on(t.companyId, t.holidayDate)],
);

// Uygulama içi bildirimler. Her kayıt tek bir kullanıcıya aittir; okundu bilgisi readAt ile tutulur.
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    recipientUserId: uuid('recipient_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('notifications_recipient_idx').on(t.recipientUserId, t.createdAt)],
);

// Başarılı girişlerin kaydı. Günlük ve aylık aktif kullanıcı sayıları buradan hesaplanır.
export const loginEvents = pgTable(
  'login_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('login_events_created_idx').on(t.createdAt)],
);
