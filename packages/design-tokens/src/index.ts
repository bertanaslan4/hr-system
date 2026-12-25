// Saha Teal tasarım token'ları. Kaynak: tokens.json (web ve mobil ortak).
export const colors = {
  primary: '#0F766E',
  primaryHover: '#115E59',
  primarySoft: '#CCFBF1',
  accent: '#F97316',
  accentStrong: '#C2410C',
  text: '#0F172A',
  textMuted: '#475569',
  bg: '#F8FAFC',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  success: { bg: '#DCFCE7', text: '#166534' },
  warning: { bg: '#FEF3C7', text: '#92400E' },
  danger: { bg: '#FEE2E2', text: '#991B1B' },
} as const;

export const fontFamily = {
  sans: "'Plus Jakarta Sans', system-ui, sans-serif",
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48 } as const;

export const radius = { sm: 10, md: 14, lg: 18, pill: 999 } as const;

export const touchMin = 48;
