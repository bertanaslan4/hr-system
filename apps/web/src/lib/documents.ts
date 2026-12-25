import { apiDownload, apiRequest, apiUpload } from './api';

export type DocumentItem = {
  id: string;
  employeeId: string;
  employeeName: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  requestId: string | null;
  createdAt: string;
};

export type DocumentRequest = {
  id: string;
  employeeId: string;
  employeeName: string;
  title: string;
  description: string | null;
  status: 'pending' | 'fulfilled' | 'cancelled';
  fulfilledAt: string | null;
  createdAt: string;
};

export const requestStatusLabels: Record<DocumentRequest['status'], string> = {
  pending: 'Bekliyor',
  fulfilled: 'Yüklendi',
  cancelled: 'İptal edildi',
};

export const MAX_UPLOAD_MB = 10;
export const ALLOWED_UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

export function listDocuments(token: string, employeeId?: string): Promise<DocumentItem[]> {
  const query = employeeId ? `?employeeId=${employeeId}` : '';
  return apiRequest<DocumentItem[]>(`/documents${query}`, { token });
}

export function uploadDocument(
  token: string,
  file: File,
  fields: { title: string; employeeId?: string; requestId?: string },
): Promise<unknown> {
  const form = new FormData();
  form.append('file', file);
  form.append('title', fields.title);
  if (fields.employeeId) form.append('employeeId', fields.employeeId);
  if (fields.requestId) form.append('requestId', fields.requestId);
  return apiUpload('/documents', token, form);
}

export function downloadDocument(token: string, id: string): Promise<Blob> {
  return apiDownload(`/documents/${id}/download`, token);
}

export function deleteDocument(token: string, id: string) {
  return apiRequest(`/documents/${id}`, { token, method: 'DELETE' });
}

export function listDocumentRequests(token: string): Promise<DocumentRequest[]> {
  return apiRequest<DocumentRequest[]>('/document-requests', { token });
}

export function createDocumentRequest(
  token: string,
  body: { employeeId: string; title: string; description?: string | null },
) {
  return apiRequest('/document-requests', { token, method: 'POST', body });
}

export function cancelDocumentRequest(token: string, id: string) {
  return apiRequest(`/document-requests/${id}/cancel`, { token, method: 'POST' });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
