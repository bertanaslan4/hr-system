// Oturum bilgisi tarayıcıda saklanır. Not: localStorage, XSS'e karşı httpOnly çerezden daha zayıftır;
// üretimde kimlik doğrulama için bir sunucu tarafı oturum (BFF) veya httpOnly çerez düşünülmeli.
export type Role = 'employee' | 'hr' | 'boss' | 'platform_admin';

export type SessionUser = {
  id: string;
  role: Role;
  companyId: string;
  employeeId: string | null;
  mustChangePassword?: boolean;
};

export type Session = {
  accessToken: string;
  user: SessionUser;
  expiresAt: number; // epoch ms
};

const KEY = 'saha-ik-session';

export function saveSession(accessToken: string, user: SessionUser, expiresInSeconds: number): void {
  const session: Session = {
    accessToken,
    user,
    expiresAt: Date.now() + expiresInSeconds * 1000,
  };
  window.localStorage.setItem(KEY, JSON.stringify(session));
}

// Süresi dolmuş veya bozuk oturumu temizleyip null döndürür.
export function getSession(): Session | null {
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as Session;
    if (!session.accessToken || session.expiresAt <= Date.now()) {
      clearSession();
      return null;
    }
    return session;
  } catch {
    clearSession();
    return null;
  }
}

export function clearSession(): void {
  window.localStorage.removeItem(KEY);
}
