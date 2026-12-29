import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { MODULE_KEYS } from '../modules/module-keys.js';

// Çalışma tipi: vardiyalı/saha veya ofis. Hedef sektörlerin ikisi de desteklenir.
export const workTypeEnum = pgEnum('work_type', ['shift', 'office']);
export const employeeStatusEnum = pgEnum('employee_status', ['active', 'inactive']);
export const leaveStatusEnum = pgEnum('leave_status', [
  'pending',
  // Yönetici onayladı, İK son onayı bekleniyor (bakiye henüz düşülmez).
  'manager_approved',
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

// Şirket modülleri: her şirket için hangi özelliklerin açık olduğu. Satır yoksa modül kapalı sayılır.
export const moduleKeyEnum = pgEnum('module_key', MODULE_KEYS);
export const companyModules = pgTable(
  'company_modules',
  {
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    moduleKey: moduleKeyEnum('module_key').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.companyId, t.moduleKey] })],
);

// Çalışmanın yapıldığı saha/ofis. Atanmış çalışan giriş-çıkışını yalnızca bu yarıçap içinden yapabilir.
export const workLocations = pgTable(
  'work_locations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    radiusMeters: integer('radius_meters').notNull().default(150),
    ...timestamps,
  },
  (t) => [index('work_locations_company_idx').on(t.companyId)],
);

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
    workLocationId: uuid('work_location_id').references(() => workLocations.id, { onDelete: 'set null' }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    title: text('title'),
    photoKey: text('photo_key'),
    photoMime: text('photo_mime'),
    workType: workTypeEnum('work_type').notNull(),
    status: employeeStatusEnum('status').notNull().default('active'),
    hiredAt: date('hired_at').notNull(),
    // İşten çıkış: kayıtlar silinmez, çalışan "eski çalışan" olarak kalır.
    terminatedAt: date('terminated_at'),
    terminationReason: text('termination_reason'),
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
    // Çok aşamalı onayda yöneticinin kararı (son karar decidedBy/decidedAt alanındadır).
    managerDecidedBy: uuid('manager_decided_by').references(() => employees.id, { onDelete: 'set null' }),
    managerDecidedAt: timestamp('manager_decided_at', { withTimezone: true }),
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

export const educationLevelEnum = pgEnum('education_level', [
  'primary',
  'middle_school',
  'high_school',
  'associate',
  'bachelor',
  'master',
  'doctorate',
]);
export const documentRequestStatusEnum = pgEnum('document_request_status', [
  'pending',
  'fulfilled',
  'cancelled',
]);
export const pushPlatformEnum = pgEnum('push_platform', ['ios', 'android', 'web']);

// Çalışanın kişisel ve eğitim bilgileri. Çalışan başına en fazla bir kayıt.
export const employeeDetails = pgTable(
  'employee_details',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    birthDate: date('birth_date'),
    educationLevel: educationLevelEnum('education_level'),
    educationSchool: text('education_school'),
    personalPhone: text('personal_phone'),
    city: text('city'),
    district: text('district'),
    address: text('address'),
    ...timestamps,
  },
  (t) => [uniqueIndex('employee_details_employee_uq').on(t.employeeId)],
);

// Acil durumda aranacak kişiler. Çalışan başına birden çok kayıt olabilir.
export const emergencyContacts = pgTable(
  'emergency_contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    fullName: text('full_name').notNull(),
    relation: text('relation').notNull(),
    phone: text('phone').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('emergency_contacts_employee_idx').on(t.employeeId)],
);

// Şirket zimmet envanteri (laptop, telefon, araç anahtarı vb.).
export const assets = pgTable(
  'assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    serialNumber: text('serial_number'),
    notes: text('notes'),
    photoKey: text('photo_key'),
    photoMime: text('photo_mime'),
    ...timestamps,
  },
  (t) => [index('assets_company_idx').on(t.companyId)],
);

// Zimmet hareketleri. returnedAt boşsa zimmet hâlâ açık; bir varlık aynı anda yalnızca bir çalışanda olabilir.
export const assetAssignments = pgTable(
  'asset_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    assetId: uuid('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
    returnedAt: timestamp('returned_at', { withTimezone: true }),
    assignNote: text('assign_note'),
    returnNote: text('return_note'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('asset_assignments_open_uq').on(t.assetId).where(sql`${t.returnedAt} is null`),
    index('asset_assignments_employee_idx').on(t.employeeId),
  ],
);

// İK'nın çalışandan istediği belge talepleri.
export const documentRequests = pgTable(
  'document_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    requestedByUserId: uuid('requested_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    title: text('title').notNull(),
    description: text('description'),
    status: documentRequestStatusEnum('status').notNull().default('pending'),
    fulfilledAt: timestamp('fulfilled_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index('document_requests_employee_status_idx').on(t.employeeId, t.status)],
);

// Özlük dosyası. Dosya içeriği yerel depoda (UPLOAD_DIR) tutulur; kayıt yalnızca meta veriyi içerir.
export const employeeDocuments = pgTable(
  'employee_documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    storageKey: text('storage_key').notNull(),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    requestId: uuid('request_id').references(() => documentRequests.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('employee_documents_employee_idx').on(t.employeeId)],
);

// Push bildirim cihaz kayıtları (Firebase Cloud Messaging belirteçleri). Mobil ve web aynı tabloyu kullanır.
export const pushTokens = pgTable(
  'push_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    platform: pushPlatformEnum('platform').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('push_tokens_token_uq').on(t.token), index('push_tokens_user_idx').on(t.userId)],
);

export const attendanceSourceEnum = pgEnum('attendance_source', ['self', 'hr']);

// Günlük puantaj kaydı. workDate İstanbul takvim gününe göre; çalışan + gün başına en fazla bir kayıt.
// Konumlar yalnızca kayıt amaçlıdır (geofence zorlaması yok).
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    workDate: date('work_date').notNull(),
    clockInAt: timestamp('clock_in_at', { withTimezone: true }).notNull(),
    clockOutAt: timestamp('clock_out_at', { withTimezone: true }),
    clockInLat: doublePrecision('clock_in_lat'),
    clockInLng: doublePrecision('clock_in_lng'),
    clockOutLat: doublePrecision('clock_out_lat'),
    clockOutLng: doublePrecision('clock_out_lng'),
    source: attendanceSourceEnum('source').notNull().default('self'),
    note: text('note'),
    editedBy: uuid('edited_by').references(() => employees.id, { onDelete: 'set null' }),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('attendance_employee_date_uq').on(t.employeeId, t.workDate),
    index('attendance_company_date_idx').on(t.companyId, t.workDate),
    check(
      'attendance_clock_order_valid',
      sql`${t.clockOutAt} is null or ${t.clockOutAt} >= ${t.clockInAt}`,
    ),
  ],
);

// Denetim kaydı (KVKK). Yalnızca eklenir; güncelleme ve silme veritabanı tetikleyicisiyle engellenir.
// actorEmail ve actorRole kayıt anındaki değerdir; kullanıcı silinse de iz kalır.
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id'),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('audit_logs_company_created_idx').on(t.companyId, t.createdAt)],
);
