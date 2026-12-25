import { apiRequest } from './api';

export type Holiday = { id: string; date: string; name: string };

export function listHolidays(token: string): Promise<Holiday[]> {
  return apiRequest<Holiday[]>('/holidays', { token });
}

export function createHoliday(token: string, body: { date: string; name: string }): Promise<Holiday> {
  return apiRequest<Holiday>('/holidays', { token, method: 'POST', body });
}
