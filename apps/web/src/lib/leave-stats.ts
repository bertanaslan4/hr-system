import type { LeaveRequest, LeaveStatus } from './leave';
import { statusLabels } from './leave';

export const monthLabels = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

// Duruma göre talep sayısı (grafik sırası sabit).
export function statusCounts(requests: LeaveRequest[]): { label: string; status: LeaveStatus; count: number }[] {
  const order: LeaveStatus[] = ['pending', 'approved', 'rejected', 'cancelled'];
  return order.map((status) => ({
    status,
    label: statusLabels[status],
    count: requests.filter((r) => r.status === status).length,
  }));
}

// Verilen yılda, başlangıç tarihine göre aylık onaylı izin günleri (12 değer, Ocak–Aralık).
export function approvedDaysByMonth(requests: LeaveRequest[], year: string): number[] {
  const totals = new Array<number>(12).fill(0);
  for (const r of requests) {
    if (r.status !== 'approved' || !r.startDate.startsWith(`${year}-`)) continue;
    const month = Number(r.startDate.slice(5, 7)) - 1;
    if (month >= 0 && month < 12) totals[month] += r.days;
  }
  return totals;
}
