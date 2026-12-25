import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { notifications } from '../db/schema.js';

@Injectable()
export class NotificationsService {
  constructor(private readonly database: DatabaseService) {}

  // Kullanıcının son 50 bildirimi ve okunmamış sayısı.
  async list(actor: Actor) {
    const db = this.database.db;
    const items = await db
      .select({
        id: notifications.id,
        type: notifications.type,
        title: notifications.title,
        body: notifications.body,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(eq(notifications.recipientUserId, actor.userId))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    const [unread] = await db
      .select({ total: count() })
      .from(notifications)
      .where(and(eq(notifications.recipientUserId, actor.userId), isNull(notifications.readAt)));
    return { unreadCount: Number(unread?.total ?? 0), items };
  }

  // Yalnızca kendi bildirimini okundu yapar; başkasının kaydı için hiçbir şey değişmez.
  async markRead(actor: Actor, id: string) {
    await this.database.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.id, id),
          eq(notifications.recipientUserId, actor.userId),
          isNull(notifications.readAt),
        ),
      );
    return { ok: true };
  }

  async markAllRead(actor: Actor) {
    await this.database.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.recipientUserId, actor.userId), isNull(notifications.readAt)));
    return { ok: true };
  }
}
