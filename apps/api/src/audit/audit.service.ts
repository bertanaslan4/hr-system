import { Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { auditLogs, users } from '../db/schema.js';

export type AuditEntry = {
  actor: Actor;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
};

export type AnonymousAuditEntry = {
  companyId: string;
  actorUserId: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
};

const MAX_ROWS = 500;

@Injectable()
export class AuditService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  async record(entry: AuditEntry): Promise<void> {
    const [user] = await this.db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, entry.actor.userId))
      .limit(1);
    await this.write({
      companyId: entry.actor.companyId,
      actorUserId: entry.actor.userId,
      actorEmail: user?.email ?? 'bilinmiyor',
      actorRole: entry.actor.role,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      ip: entry.ip,
    });
  }

  // Oturum açılmadan yapılan olaylar (ör. giriş) için: aktör bilgisi çağıran tarafından verilir.
  async recordAnonymous(entry: AnonymousAuditEntry): Promise<void> {
    await this.write(entry);
  }

  private async write(row: AnonymousAuditEntry): Promise<void> {
    await this.db.insert(auditLogs).values(row);
  }

  // Yalnızca İK. Tarih aralığı İstanbul gününe göre; en fazla 500 kayıt, en yeni önce.
  async list(actor: Actor, from: string, to: string, action?: string) {
    const conditions = [
      eq(auditLogs.companyId, actor.companyId),
      gte(auditLogs.createdAt, new Date(`${from}T00:00:00+03:00`)),
      lte(auditLogs.createdAt, new Date(`${to}T23:59:59.999+03:00`)),
    ];
    if (action) conditions.push(eq(auditLogs.action, action));
    return this.db
      .select({
        id: auditLogs.id,
        createdAt: auditLogs.createdAt,
        actorEmail: auditLogs.actorEmail,
        actorRole: auditLogs.actorRole,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        ip: auditLogs.ip,
      })
      .from(auditLogs)
      .where(and(...conditions))
      .orderBy(desc(auditLogs.createdAt))
      .limit(MAX_ROWS);
  }
}
