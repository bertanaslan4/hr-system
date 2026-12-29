import { apiRequest } from './api';

export type WorkType = 'shift' | 'office';
export type EmployeeStatus = 'active' | 'inactive';

// GET /employees yanıtındaki bir satır (görünürlük API'de uygulanır).
export type Employee = {
  id: string;
  fullName: string;
  email: string;
  title: string | null;
  workType: WorkType;
  status: EmployeeStatus;
  hiredAt: string; // YYYY-MM-DD
  managerId: string | null;
  managerName: string | null;
  workLocationId: string | null;
  hasAccount: boolean;
  hasPhoto: boolean;
  terminatedAt: string | null; // YYYY-MM-DD, yalnızca eski çalışanlarda dolu
  terminationReason: string | null;
};

export function listEmployees(token: string): Promise<Employee[]> {
  return apiRequest<Employee[]>('/employees', { token });
}

export const workTypeLabels: Record<WorkType, string> = {
  shift: 'Vardiyalı / saha',
  office: 'Ofis',
};

export const employeeStatusLabels: Record<EmployeeStatus, string> = {
  active: 'Aktif',
  inactive: 'Eski çalışan',
};

export function formatHireDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export type CreateEmployeeBody = {
  fullName: string;
  email: string;
  title?: string;
  workType: WorkType;
  managerId?: string | null;
  hiredAt: string;
  account?: { password: string };
};

export type UpdateEmployeeBody = Partial<{
  fullName: string;
  email: string;
  title: string | null;
  workType: WorkType;
  managerId: string | null;
  hiredAt: string;
  status: EmployeeStatus;
}>;

export function updateEmployee(token: string, id: string, body: UpdateEmployeeBody): Promise<Employee> {
  return apiRequest<Employee>(`/employees/${id}`, { token, method: 'PATCH', body });
}

export function resetEmployeePassword(token: string, id: string, password: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/employees/${id}/reset-password`, { token, method: 'POST', body: { password } });
}

export type OffboardBody = { terminatedAt: string; reason?: string };

// Çalışanı eski çalışan yapar. Kayıtlar silinmez; açık zimmet varsa sunucu reddeder.
export function offboardEmployee(token: string, id: string, body: OffboardBody): Promise<Employee> {
  return apiRequest<Employee>(`/employees/${id}/offboard`, { token, method: 'POST', body });
}

export function createEmployee(token: string, body: CreateEmployeeBody): Promise<Employee> {
  return apiRequest<Employee>('/employees', { token, method: 'POST', body });
}
