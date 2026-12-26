import { apiRequest } from './api';

export type AssetHolder = {
  assignmentId: string;
  employeeId: string;
  fullName: string;
  assignedAt: string;
};

export type Asset = {
  id: string;
  name: string;
  category: string;
  serialNumber: string | null;
  notes: string | null;
  hasPhoto: boolean;
  holder: AssetHolder | null;
};

export type MyAssignment = {
  assignmentId: string;
  assetId: string;
  assetName: string;
  category: string;
  serialNumber: string | null;
  assignedAt: string;
  returnedAt: string | null;
  assignNote: string | null;
  returnNote: string | null;
  hasPhoto: boolean;
};

export const assetCategories = ['Bilgisayar', 'Telefon', 'Tablet', 'Araç', 'Kart / anahtar', 'Diğer'];

export function listAssets(token: string): Promise<Asset[]> {
  return apiRequest<Asset[]>('/assets', { token });
}

export function listMyAssets(token: string): Promise<MyAssignment[]> {
  return apiRequest<MyAssignment[]>('/assets/me', { token });
}

export function createAsset(
  token: string,
  body: { name: string; category: string; serialNumber?: string | null; notes?: string | null },
): Promise<Asset> {
  return apiRequest<Asset>('/assets', { token, method: 'POST', body });
}

export function assignAsset(token: string, assetId: string, body: { employeeId: string; note?: string | null }) {
  return apiRequest(`/assets/${assetId}/assign`, { token, method: 'POST', body });
}

export function returnAsset(token: string, assetId: string, body: { note?: string | null }) {
  return apiRequest(`/assets/${assetId}/return`, { token, method: 'POST', body });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}
