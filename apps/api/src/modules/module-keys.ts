// Şirket modülleri. Her şirket için ayrı açılıp kapatılabilir (süper admin yönetir).
// Çekirdek modüller (employees) kapatılamaz: çalışan kaydı diğer modüllerin temelidir.
export const MODULE_KEYS = [
  'employees',
  'leave',
  'shifts',
  'attendance',
  'calendar',
  'assets',
  'documents',
  'holidays',
  'audit',
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export const CORE_MODULES: readonly ModuleKey[] = ['employees'];

export const MODULE_LABELS: Record<ModuleKey, string> = {
  employees: 'Çalışanlar',
  leave: 'İzin ve onay',
  shifts: 'Vardiya',
  attendance: 'Puantaj',
  calendar: 'Takvim',
  assets: 'Zimmet',
  documents: 'Belgeler',
  holidays: 'Resmi tatiller',
  audit: 'Denetim kaydı',
};

export const isModuleKey = (value: string): value is ModuleKey => (MODULE_KEYS as readonly string[]).includes(value);
