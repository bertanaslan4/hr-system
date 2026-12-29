import { apiRequest } from './api';

export type LeaveStatus = 'pending' | 'manager_approved' | 'approved' | 'rejected' | 'cancelled';

// API'nin GET /leave-requests yanıtındaki bir satır (görünürlük kuralları API'de uygulanır).
export type LeaveRequest = {
  id: string;
  status: LeaveStatus;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  days: number;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  employeeId: string;
  employeeName: string;
  employeeTitle: string | null;
  leaveTypeId: string;
  leaveTypeName: string;
  canDecide: boolean;
  canCancel: boolean;
};

export function listLeaveRequests(token: string): Promise<LeaveRequest[]> {
  return apiRequest<LeaveRequest[]>('/leave-requests', { token });
}

export function approveLeaveRequest(token: string, id: string): Promise<unknown> {
  return apiRequest(`/leave-requests/${id}/approve`, { token, method: 'PATCH' });
}

export function rejectLeaveRequest(token: string, id: string): Promise<unknown> {
  return apiRequest(`/leave-requests/${id}/reject`, { token, method: 'PATCH' });
}

export function cancelLeaveRequest(token: string, id: string): Promise<unknown> {
  return apiRequest(`/leave-requests/${id}/cancel`, { token, method: 'PATCH' });
}

export const statusLabels: Record<LeaveStatus, string> = {
  pending: 'Yönetici onayında',
  manager_approved: 'İK onayında',
  approved: 'Onaylandı',
  rejected: 'Reddedildi',
  cancelled: 'İptal edildi',
};

// Yerel takvim gününü YYYY-MM-DD olarak verir (UTC kaymasını önlemek için).
export function localTodayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// "24 Aralık" veya "24 Aralık – 26 Aralık" biçiminde tarih aralığı.
export function formatRange(startDate: string, endDate: string): string {
  const fmt = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  return startDate === endDate ? fmt(startDate) : `${fmt(startDate)} – ${fmt(endDate)}`;
}

export type LeaveTypeOption = {
  id: string;
  name: string;
  paid: boolean;
  excludeNonWorkingDays: boolean;
  remainingDays: number | null; // Bakiye takip edilmiyorsa null
};

export function listLeaveTypes(token: string): Promise<LeaveTypeOption[]> {
  return apiRequest<LeaveTypeOption[]>('/leave-types', { token });
}

export function createLeaveRequest(
  token: string,
  body: { leaveTypeId: string; startDate: string; endDate: string; reason?: string },
): Promise<unknown> {
  return apiRequest('/leave-requests', { token, method: 'POST', body });
}
