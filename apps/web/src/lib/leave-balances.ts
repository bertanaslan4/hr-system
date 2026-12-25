import { apiRequest } from './api';

export type LeaveBalanceRow = {
  leaveTypeId: string;
  leaveTypeName: string;
  hasRecord: boolean;
  totalDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
};

export function listLeaveBalances(token: string, employeeId: string, year: number): Promise<LeaveBalanceRow[]> {
  return apiRequest<LeaveBalanceRow[]>(`/leave-balances?employeeId=${employeeId}&year=${year}`, { token });
}

export function saveLeaveBalance(
  token: string,
  body: { employeeId: string; leaveTypeId: string; year: number; totalDays: number },
): Promise<unknown> {
  return apiRequest('/leave-balances', { token, method: 'PUT', body });
}
