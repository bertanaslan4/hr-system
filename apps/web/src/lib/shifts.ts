import { apiRequest } from './api';

export type ShiftTemplate = {
  id: string;
  name: string;
  startTime: string; // HH:MM[:SS]
  endTime: string;
};

export type ShiftAssignment = {
  id: string;
  employeeId: string;
  employeeName: string;
  workDate: string; // YYYY-MM-DD
  templateId: string;
  templateName: string;
  startTime: string;
  endTime: string;
};

export function listShiftTemplates(token: string): Promise<ShiftTemplate[]> {
  return apiRequest<ShiftTemplate[]>('/shift-templates', { token });
}

export function createShiftTemplate(
  token: string,
  body: { name: string; startTime: string; endTime: string },
): Promise<ShiftTemplate> {
  return apiRequest<ShiftTemplate>('/shift-templates', { token, method: 'POST', body });
}

export function listShiftAssignments(token: string, from: string, to: string): Promise<ShiftAssignment[]> {
  return apiRequest<ShiftAssignment[]>(`/shift-assignments?from=${from}&to=${to}`, { token });
}

// templateId null ise o günkü atama kaldırılır.
export function setShiftAssignment(
  token: string,
  body: { employeeId: string; workDate: string; templateId: string | null },
): Promise<unknown> {
  return apiRequest('/shift-assignments', { token, method: 'PUT', body });
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Verilen günü içeren haftanın pazartesisi (yerel saat).
export function startOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (copy.getDay() + 6) % 7; // pazartesi = 0
  copy.setDate(copy.getDate() - day);
  return copy;
}

export function weekDays(monday: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}

export function formatTime(t: string): string {
  return t.slice(0, 5);
}
