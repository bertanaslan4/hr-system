import { SetMetadata } from '@nestjs/common';

export const AUDIT_KEY = 'audit';

// Kişisel veriye erişim veya değişiklik. idParam verilmezse kaydın kimliği yanıttan (result.id) alınır.
export type AuditMeta = { action: string; entityType: string; idParam?: string };

export const Audit = (meta: AuditMeta) => SetMetadata(AUDIT_KEY, meta);
