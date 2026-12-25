import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

// Dosyalar yerel diske yazılır. Üretimde UPLOAD_DIR bir kalıcı birime (veya ileride nesne deposuna) işaret etmeli.
export const uploadRoot = resolve(process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads'));

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// İzin verilen dosya türleri. İçerik başlığı (magic bytes) da kontrol edilir; yalnızca uzantıya güvenilmez.
export const allowedTypes: Record<string, { ext: string; magic: number[] }> = {
  'application/pdf': { ext: '.pdf', magic: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  'image/jpeg': { ext: '.jpg', magic: [0xff, 0xd8, 0xff] },
  'image/png': { ext: '.png', magic: [0x89, 0x50, 0x4e, 0x47] },
};

export function matchesSignature(buffer: Buffer, mimeType: string): boolean {
  const type = allowedTypes[mimeType];
  if (!type) return false;
  return type.magic.every((byte, i) => buffer[i] === byte);
}

export async function saveFile(buffer: Buffer, mimeType: string): Promise<string> {
  await mkdir(uploadRoot, { recursive: true });
  const key = `${randomUUID()}${allowedTypes[mimeType].ext}`;
  await writeFile(join(uploadRoot, key), buffer);
  return key;
}

export function filePathFor(key: string): string {
  // Anahtar yalnızca dosya adı olabilir; dizin geçişi (../) engellenir.
  return join(uploadRoot, basename(key));
}

export async function removeFile(key: string): Promise<void> {
  await unlink(filePathFor(key)).catch(() => undefined);
}
