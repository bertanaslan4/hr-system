import { apiRequest } from './api';
import { listLeaveRequests, type LeaveRequest } from './leave';
import { listShiftAssignments, type ShiftAssignment } from './shifts';

export type Holiday = { id: string; date: string; name: string };

// Tarihleri UTC üzerinden kaydırır; yerel saat dilimi kaymasını önler.
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function listHolidays(token: string): Promise<Holiday[]> {
  return apiRequest<Holiday[]>('/holidays', { token });
}

export type CalendarItems = { leave: LeaveRequest[]; shifts: ShiftAssignment[]; holidays: Holiday[] };

// Takvim aralığı için tüm kayıtlar. Vardiya uç noktası en fazla 31 günlük aralık kabul eder; bu yüzden parçalara bölünür.
export async function loadCalendarItems(token: string, from: string, to: string): Promise<CalendarItems> {
  const [allLeave, holidays] = await Promise.all([listLeaveRequests(token), listHolidays(token)]);

  const leave = allLeave.filter(
    (r) => (r.status === 'pending' || r.status === 'approved') && r.startDate <= to && r.endDate >= from,
  );
  const holidaysInRange = holidays.filter((h) => h.date >= from && h.date <= to);

  const chunks: Promise<ShiftAssignment[]>[] = [];
  for (let start = from; start <= to; start = addDays(start, 31)) {
    const end = addDays(start, 30) < to ? addDays(start, 30) : to;
    chunks.push(listShiftAssignments(token, start, end));
  }
  const shifts = (await Promise.all(chunks)).flat();

  return { leave, shifts, holidays: holidaysInRange };
}
