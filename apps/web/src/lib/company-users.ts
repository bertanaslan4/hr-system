import { apiRequest } from './api';

// İK yöneticisinin kendi şirketinin hesaplarını yönetmesi (süper admin değil).
export type CompanyUserRole = 'hr' | 'boss' | 'employee';

export type CompanyUser = {
  id: string;
  email: string;
  role: CompanyUserRole;
  isActive: boolean;
  employeeId: string | null;
  lastLoginAt: string | null;
};

export const listCompanyUsers = (token: string) =>
  apiRequest<CompanyUser[]>('/company-users', { token });

export const createCompanyUser = (token: string, body: { email: string; password: string; role: 'hr' | 'boss' }) =>
  apiRequest<CompanyUser>('/company-users', { token, method: 'POST', body });

export const setCompanyUserActive = (token: string, id: string, isActive: boolean) =>
  apiRequest<{ id: string; isActive: boolean }>(`/company-users/${id}`, { token, method: 'PATCH', body: { isActive } });

export const resetCompanyUserPassword = (token: string, id: string, password: string) =>
  apiRequest<{ id: string }>(`/company-users/${id}/reset-password`, { token, method: 'POST', body: { password } });

export const COMPANY_ROLE_LABELS: Record<CompanyUserRole, string> = {
  hr: 'İK yöneticisi',
  boss: 'Yönetici',
  employee: 'Çalışan',
};
