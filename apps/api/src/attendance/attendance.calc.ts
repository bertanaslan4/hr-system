// Puantaj hesapları. Tüm saatler İstanbul saatine göre yorumlanır.
const TZ = 'Europe/Istanbul';
const DAY_MS = 24 * 60 * 60 * 1000;

const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export type ShiftWindow = { startTime: string; endTime: string };

export type DayMetrics = {
  workedMinutes: number | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
};

export function istanbulDay(date: Date): string {
  return dayFormatter.format(date);
}

// Gün içindeki dakika (0-1439), İstanbul saatine göre.
export function istanbulMinutes(date: Date): number {
  const [hh, mm] = timeFormatter.format(date).split(':').map(Number);
  return hh * 60 + mm;
}

export function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

// İki YYYY-MM-DD tarihi arasındaki gün farkı (b - a).
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

export function dayMetrics(
  workDate: string,
  clockInAt: Date,
  clockOutAt: Date | null,
  shift: ShiftWindow | null,
): DayMetrics {
  const workedMinutes = clockOutAt ? Math.floor((clockOutAt.getTime() - clockInAt.getTime()) / 60000) : null;
  const empty = { workedMinutes, lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0 };
  if (!shift) return empty;

  const start = minutesOfDay(shift.startTime);
  let end = minutesOfDay(shift.endTime);
  if (end <= start) end += 1440; // gece vardiyası

  // Giriş her zaman çalışma gününde yapılır; çıkış ertesi güne sarkabilir.
  const inMin = istanbulMinutes(clockInAt);
  const late = Math.max(0, inMin - start);
  if (!clockOutAt) return { ...empty, lateMinutes: late };

  const outOffset = dayDiff(workDate, istanbulDay(clockOutAt));
  const outMin = istanbulMinutes(clockOutAt) + 1440 * Math.max(0, outOffset);
  return {
    workedMinutes,
    lateMinutes: late,
    earlyLeaveMinutes: Math.max(0, end - outMin),
    overtimeMinutes: Math.max(0, outMin - end),
  };
}

// Ayın ilk ve son günü (YYYY-MM).
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}
