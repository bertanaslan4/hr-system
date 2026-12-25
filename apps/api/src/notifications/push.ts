import { readFileSync } from 'node:fs';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import { inArray } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { pushTokens } from '../db/schema.js';

// Firebase Cloud Messaging (FCM) push gönderimi.
// Kimlik bilgisi yoksa push sessizce devre dışı kalır; uygulama içi bildirimler yine çalışır.
// Kimlik bilgisi kaynağı (birini ayarlayın):
//   FIREBASE_SERVICE_ACCOUNT_PATH  → servis hesabı JSON dosyasının yolu
//   FIREBASE_SERVICE_ACCOUNT_JSON  → servis hesabı JSON içeriği
// Bunlar gizli anahtar içerir: repoya eklenmez, .env veya sunucu gizlileriyle verilir.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Executor = Pick<PgDatabase<any, any, any>, 'insert' | 'select' | 'delete'>;

let firebaseApp: App | null | undefined;
let warnedDisabled = false;

function getFirebaseApp(): App | null {
  if (firebaseApp !== undefined) return firebaseApp;

  const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!path && !inline) {
    firebaseApp = null;
    return firebaseApp;
  }

  const serviceAccount = JSON.parse(path ? readFileSync(path, 'utf8') : inline!);
  firebaseApp = getApps()[0] ?? initializeApp({ credential: cert(serviceAccount) });
  return firebaseApp;
}

// Kullanıcıların kayıtlı tüm cihazlarına push gönderir. Geçersiz token'lar veritabanından silinir.
export async function sendPushToUsers(
  db: Executor,
  userIds: string[],
  input: { type: string; title: string; body: string },
) {
  const app = getFirebaseApp();
  if (!app) {
    if (!warnedDisabled) {
      warnedDisabled = true;
      console.warn('[push] FIREBASE_SERVICE_ACCOUNT_* tanımlı değil; push gönderilmiyor.');
    }
    return;
  }

  const rows = await db
    .select({ id: pushTokens.id, token: pushTokens.token })
    .from(pushTokens)
    .where(inArray(pushTokens.userId, userIds));
  if (rows.length === 0) return;

  const response = await getMessaging(app).sendEachForMulticast({
    tokens: rows.map((r) => r.token),
    notification: { title: input.title, body: input.body },
    // FCM veri alanları yalnızca metin kabul eder.
    data: { type: input.type },
  });

  const stale: string[] = [];
  response.responses.forEach((res, index) => {
    const code = res.error?.code;
    if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
      stale.push(rows[index].id);
    }
  });
  if (stale.length > 0) {
    await db.delete(pushTokens).where(inArray(pushTokens.id, stale));
  }
}
