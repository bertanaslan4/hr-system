import { apiRequest } from './api';

export type AuditLog = {
  id: string;
  createdAt: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
};

export const AUDIT_ACTIONS: Record<string, string> = {
  'employee.create': 'Çalışan oluşturuldu',
  'employee.update': 'Çalışan bilgisi güncellendi',
  'employee.password_reset': 'Çalışan parolası sıfırlandı',
  'employee.offboard': 'Çalışan işten çıkarıldı',
  'employee_details.view': 'Özlük bilgisi görüntülendi',
  'employee_details.update': 'Özlük bilgisi güncellendi',
  'document.upload': 'Belge yüklendi',
  'document.download': 'Belge indirildi',
  'document.delete': 'Belge silindi',
  'asset.create': 'Zimmet varlığı oluşturuldu',
  'asset.assign': 'Zimmet atandı',
  'asset.return': 'Zimmet iade alındı',
  'attendance.manual_create': 'Manuel puantaj eklendi',
  'attendance.update': 'Puantaj kaydı düzeltildi',
};

export function listAuditLogs(token: string, from: string, to: string, action?: string): Promise<AuditLog[]> {
  const params = new URLSearchParams({ from, to });
  if (action) params.set('action', action);
  return apiRequest<AuditLog[]>(`/audit-logs?${params.toString()}`, { token });
}

export function formatAuditTime(iso: string): string {
  return new Date(iso).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'medium' });
}
