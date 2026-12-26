import { apiDownload, apiRequest, saveBlob } from './api';

export type ShiftInfo = { name: string; startTime: string; endTime: string };

export type AttendanceRecord = {
  id: string;
  employeeId: string;
  employeeName: string;
  workDate: string;
  clockInAt: string;
  clockOutAt: string | null;
  source: 'self' | 'hr';
  note: string | null;
  shift: ShiftInfo | null;
  workedMinutes: number | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
};

export type TodayStatus = {
  date: string;
  todayRecord: AttendanceRecord | null;
  openRecord: { id: string; workDate: string; clockInAt: string } | null;
  shift: ShiftInfo | null;
};

export type PuantajRow = {
  employeeId: string;
  employeeName: string;
  workDays: number;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  openRecords: number;
  scheduledDays: number;
  missingDays: number;
};

export type Coordinates = { latitude: number; longitude: number };

const ISTANBUL = 'Europe/Istanbul';

export function getToday(token: string): Promise<TodayStatus> {
  return apiRequest<TodayStatus>('/attendance/today', { token });
}

export function clockIn(token: string, coords: Coordinates | null): Promise<AttendanceRecord> {
  return apiRequest<AttendanceRecord>('/attendance/clock-in', { token, method: 'POST', body: coords ?? {} });
}

export function clockOut(token: string, coords: Coordinates | null): Promise<AttendanceRecord> {
  return apiRequest<AttendanceRecord>('/attendance/clock-out', { token, method: 'POST', body: coords ?? {} });
}

export function listAttendance(token: string, from: string, to: string, employeeId?: string): Promise<AttendanceRecord[]> {
  const params = new URLSearchParams({ from, to });
  if (employeeId) params.set('employeeId', employeeId);
  return apiRequest<AttendanceRecord[]>(`/attendance?${params.toString()}`, { token });
}

export function getPuantaj(token: string, month: string): Promise<PuantajRow[]> {
  return apiRequest<PuantajRow[]>(`/attendance/puantaj?month=${month}`, { token });
}

export async function downloadPuantajCsv(token: string, month: string): Promise<void> {
  const blob = await apiDownload(`/attendance/puantaj.csv?month=${month}`, token);
  saveBlob(blob, `puantaj-${month}.csv`);
}

export type ManualAttendanceBody = {
  employeeId: string;
  workDate: string;
  clockInAt: string;
  clockOutAt?: string | null;
  note: string;
};

export function createManualAttendance(token: string, body: ManualAttendanceBody): Promise<AttendanceRecord> {
  return apiRequest<AttendanceRecord>('/attendance/manual', { token, method: 'POST', body });
}

export function updateAttendance(
  token: string,
  id: string,
  body: { clockInAt?: string; clockOutAt?: string | null; note: string },
): Promise<AttendanceRecord> {
  return apiRequest<AttendanceRecord>(`/attendance/${id}`, { token, method: 'PUT', body });
}

// Tarayıcı konumu isteğe bağlıdır; reddedilir veya zaman aşımına uğrarsa null döner ve kayıt konumsuz yapılır.
export function currentCoordinates(timeoutMs = 5000): Promise<Coordinates | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

export function formatTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: ISTANBUL });
}

export function formatDayLabel(date: string): string {
  return new Date(`${date}T12:00:00+03:00`).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'short',
    weekday: 'short',
    timeZone: ISTANBUL,
  });
}

export function formatMinutes(minutes: number | null): string {
  if (minutes === null) return '—';
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

// Bugünün İstanbul tarihi ve ayın adı; ay seçici için YYYY-AA.
export function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ISTANBUL, year: 'numeric', month: '2-digit' }).format(new Date());
  return parts.slice(0, 7);
}

// datetime-local değerini (tarayıcı saati, Türkiye) ISO metne çevirir.
// Türkiye yaz saati uygulamaz (UTC+3 sabit), bu yüzden ofset sabit yazılır.
export function localInputToIso(value: string): string {
  return new Date(`${value}:00+03:00`).toISOString();
}

export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

// ISO metni datetime-local alanına yazılacak biçime çevirir (Türkiye saatiyle).
export function isoToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: ISTANBUL,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
  return parts.replace(' ', 'T');
}
