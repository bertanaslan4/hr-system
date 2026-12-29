import { apiRequest } from './api';

// Konum doğrulaması: çalışana atanmış konumun yarıçapı dışından giriş-çıkış yapılamaz.
export type WorkLocation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

export type NewWorkLocation = Omit<WorkLocation, 'id'>;

export const listWorkLocations = (token: string) =>
  apiRequest<WorkLocation[]>('/work-locations', { token });

export const createWorkLocation = (token: string, body: NewWorkLocation) =>
  apiRequest<WorkLocation>('/work-locations', { token, method: 'POST', body });

export const updateWorkLocation = (token: string, id: string, body: Partial<NewWorkLocation>) =>
  apiRequest<WorkLocation>(`/work-locations/${id}`, { token, method: 'PATCH', body });

export const deleteWorkLocation = (token: string, id: string) =>
  apiRequest<{ id: string; name: string }>(`/work-locations/${id}`, { token, method: 'DELETE' });

export const assignWorkLocation = (token: string, employeeId: string, workLocationId: string | null) =>
  apiRequest<{ id: string; workLocationId: string | null }>(`/employees/${employeeId}/work-location`, {
    token,
    method: 'PATCH',
    body: { workLocationId },
  });
