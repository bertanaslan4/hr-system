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
