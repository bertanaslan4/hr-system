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

// Oturumlu istekler. Hata durumunda ApiError fırlatır; 401'i çağıran taraf yönetir.
export async function apiRequest<T>(
  path: string,
  options: { token: string; method?: 'GET' | 'POST' | 'PUT' | 'PATCH'; body?: unknown },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${options.token}`,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError('Sunucuya ulaşılamıyor. Lütfen bağlantınızı kontrol edin.', 0);
  }

  if (!response.ok) {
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

  return (await response.json()) as T;
}
