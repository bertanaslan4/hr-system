import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';

// Yalnızca yerel geliştirme için. Üretimde JWT_SECRET zorunlu; yoksa başlatma durur.
const DEV_SECRET = 'dev-only-insecure-secret-change-me';

export const TOKEN_TTL_SECONDS = 8 * 60 * 60;

function secretKey(): Uint8Array {
  const configured = process.env.JWT_SECRET;
  if (!configured && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET ortam değişkeni üretimde zorunlu');
  }
  return new TextEncoder().encode(configured ?? DEV_SECRET);
}

export async function signAccessToken(userId: string): Promise<string> {
  return new SignJWT({ iatMs: Date.now() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    // Milisaniye hassasiyetinde düzenlenme zamanı: parola değişimi sonrası eski token'ları ayırt etmek için.
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(secretKey());
}

const payloadSchema = z.object({ sub: z.uuid(), iat: z.number(), iatMs: z.number().optional() });

// Geçerli ve süresi dolmamış token'dan kullanıcı kimliği ile düzenlenme zamanını (ms) döndürür.
export async function verifyAccessToken(token: string): Promise<{ userId: string; issuedAtMs: number }> {
  const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] });
  const parsed = payloadSchema.parse(payload);
  return { userId: parsed.sub, issuedAtMs: parsed.iatMs ?? parsed.iat * 1000 };
}
