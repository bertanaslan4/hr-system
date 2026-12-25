'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError } from './api';
import { clearSession, getSession, type Session } from './session';

// Oturum yoksa giriş ekranına yönlendirir; varsa oturumu döndürür (yükleme sırasında null).
export function useRequireSession(): Session | null {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const current = getSession();
    if (!current) {
      router.replace('/login');
      return;
    }
    // Geçici parolayla giriş yapan kullanıcı, parolasını değiştirene kadar başka ekranlara geçemez.
    if (current.user.mustChangePassword && pathname !== '/account/password') {
      router.replace('/account/password');
      return;
    }
    setSession(current);
  }, [router, pathname]);

  return session;
}

// Oturumu temizleyip giriş ekranına döner. Router sabit olduğundan referans kararlıdır.
export function useSignOut(): () => void {
  const router = useRouter();
  return () => {
    clearSession();
    router.replace('/login');
  };
}

export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}
