import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { Actor } from '../common/actor.js';
import { DatabaseService } from '../db/database.service.js';
import { pushTokens } from '../db/schema.js';
import type { RegisterPushTokenInput } from './push-tokens.dto.js';

@Injectable()
export class PushTokensService {
  constructor(private readonly database: DatabaseService) {}

  // Cihaz belirteci kayıt edilir. Aynı belirteç başka bir kullanıcıya aitse sahibi bu kullanıcı olur (cihaz el değiştirdi).
  async register(actor: Actor, input: RegisterPushTokenInput) {
    const now = new Date();
    await this.database.db
      .insert(pushTokens)
      .values({
        companyId: actor.companyId,
        userId: actor.userId,
        token: input.token,
        platform: input.platform,
      })
      .onConflictDoUpdate({
        target: pushTokens.token,
        set: { companyId: actor.companyId, userId: actor.userId, platform: input.platform, updatedAt: now },
      });
    return { ok: true };
  }

  // Çıkış yapılan cihazın belirteci silinir. Yalnızca kendi kaydı silinebilir.
  async unregister(actor: Actor, token: string) {
    await this.database.db
      .delete(pushTokens)
      .where(and(eq(pushTokens.token, token), eq(pushTokens.userId, actor.userId)));
    return { ok: true };
  }
}
