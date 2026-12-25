import type { SessionUser } from './session';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type LoginResult = {
  accessToken: string;
  expiresIn: number;
  user: SessionUser;
};

// Giriş: başarılı olursa token ve kullanıcı bilgisini döndürür.
export async function login(email: string, password: string): Promise<LoginResult> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new ApiError('Sunucuya ulaşılamıyor. Lütfen bağlantınızı kontrol edin.', 0);
  }

  if (response.status === 401) {
    throw new ApiError('E-posta veya parola hatalı.', 401);
  }
  if (!response.ok) {
    throw new ApiError('Giriş yapılamadı. Lütfen daha sonra tekrar deneyin.', response.status);
  }

  const body = (await response.json()) as {
    accessToken: string;
    expiresIn: number;
    user: SessionUser;
  };
  return { accessToken: body.accessToken, expiresIn: body.expiresIn, user: body.user };
}

async function send(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError('Sunucuya ulaşılamıyor. Lütfen bağlantınızı kontrol edin.', 0);
  }
}

// Hata yanıtındaki mesajı (Türkçe) ApiError olarak fırlatır.
async function ensureOk(response: Response): Promise<void> {
  if (response.ok) return;
  let message = 'İşlem tamamlanamadı. Lütfen tekrar deneyin.';
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (typeof body.message === 'string') message = body.message;
    else if (Array.isArray(body.message)) message = body.message.join(' ');
  } catch {
    // Gövde JSON değilse varsayılan mesaj kullanılır.
  }
  throw new ApiError(message, response.status);
}

// Oturumlu istekler (JSON). Hata durumunda ApiError fırlatır; 401'i çağıran taraf yönetir.
export async function apiRequest<T>(
  path: string,
  options: { token: string; method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown },
): Promise<T> {
  const response = await send(path, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${options.token}`,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  await ensureOk(response);
  return (await response.json()) as T;
}

// Çok parçalı dosya yükleme. Content-Type sınırını tarayıcı kendisi koyar.
export async function apiUpload<T>(path: string, token: string, form: FormData): Promise<T> {
  const response = await send(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  await ensureOk(response);
  return (await response.json()) as T;
}

// Dosya indirme: yanıt gövdesini Blob olarak alır (Authorization başlığı gerektiği için doğrudan bağlantı kullanılamaz).
export async function apiDownload(path: string, token: string): Promise<Blob> {
  const response = await send(path, { headers: { Authorization: `Bearer ${token}` } });
  await ensureOk(response);
  return response.blob();
}

// Blob'u tarayıcıda dosya olarak indirir.
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
