import type { ModuleKey } from './modules';
import { apiRequest } from './api';

export type SubscriptionStatus = 'trial' | 'active' | 'suspended';

export type AdminOverview = {
  today: string;
  dailyActiveUsers: number;
  monthlyActiveUsers: number;
  companies: { total: number; byStatus: Record<SubscriptionStatus, number> };
  members: { users: number; activeEmployees: number };
  monthlyRecurringKurus: number;
  series: { day: string; activeUsers: number }[];
};

export type AdminCompany = {
  id: string;
  name: string;
  status: SubscriptionStatus;
  planId: string | null;
  planName: string | null;
  createdAt: string;
  employeeCount: number;
  userCount: number;
  activeUsers30d: number;
  lastLoginAt: string | null;
};

export type AdminPlan = {
  id: string;
  code: string;
  name: string;
  monthlyPriceKurus: number;
  yearlyPriceKurus: number;
  maxEmployees: number | null;
  isActive: boolean;
  sortOrder: number;
  companyCount: number;
};

export type PlanBody = {
  code?: string;
  name: string;
  monthlyPriceKurus: number;
  yearlyPriceKurus: number;
  maxEmployees: number | null;
  isActive: boolean;
  sortOrder: number;
};

export const adminOverview = (token: string) => apiRequest<AdminOverview>('/admin/overview', { token });
export const adminCompanies = (token: string) => apiRequest<AdminCompany[]>('/admin/companies', { token });
export const adminPlans = (token: string) => apiRequest<AdminPlan[]>('/admin/plans', { token });
export const updateAdminCompany = (
  token: string,
  id: string,
  body: { planId?: string | null; subscriptionStatus?: SubscriptionStatus },
) => apiRequest(`/admin/companies/${id}`, { token, method: 'PATCH', body });
export const createAdminPlan = (token: string, body: PlanBody) =>
  apiRequest('/admin/plans', { token, method: 'POST', body });
export const updateAdminPlan = (token: string, id: string, body: Partial<PlanBody>) =>
  apiRequest(`/admin/plans/${id}`, { token, method: 'PATCH', body });

export function formatTry(kurus: number): string {
  return (kurus / 100).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 });
}

export type HrUser = {
  id: string;
  email: string;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export type AdminCompanyDetail = {
  id: string;
  name: string;
  status: SubscriptionStatus;
  planId: string | null;
  planName: string | null;
  createdAt: string;
  modules: { key: ModuleKey; enabled: boolean; core: boolean }[];
  hrUsers: HrUser[];
};

export type NewCompanyBody = {
  name: string;
  planId: string | null;
  hr: { email: string; password: string } | null;
};

export const createAdminCompany = (token: string, body: NewCompanyBody) =>
  apiRequest<{ id: string; name: string }>('/admin/companies', { token, method: 'POST', body });
export const adminCompanyDetail = (token: string, id: string) =>
  apiRequest<AdminCompanyDetail>(`/admin/companies/${id}`, { token });
export const updateCompanyModules = (token: string, id: string, modules: Partial<Record<ModuleKey, boolean>>) =>
  apiRequest<AdminCompanyDetail['modules']>(`/admin/companies/${id}/modules`, { token, method: 'PATCH', body: { modules } });
export const createHrUser = (token: string, companyId: string, body: { email: string; password: string }) =>
  apiRequest<{ id: string; email: string }>(`/admin/companies/${companyId}/hr-users`, { token, method: 'POST', body });
export const updateHrUser = (token: string, companyId: string, userId: string, body: { isActive: boolean }) =>
  apiRequest(`/admin/companies/${companyId}/users/${userId}`, { token, method: 'PATCH', body });
export const resetHrPassword = (token: string, companyId: string, userId: string, password: string) =>
  apiRequest(`/admin/companies/${companyId}/users/${userId}/reset-password`, { token, method: 'POST', body: { password } });
