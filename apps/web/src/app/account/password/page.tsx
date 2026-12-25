'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { changePassword } from '../../../lib/account';
import { ApiError } from '../../../lib/api';
import { clearSession, getSession, saveSession, type Session } from '../../../lib/session';
import { AuthLayout } from '../../../components/auth-layout';

export default function ChangePasswordPage() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const current = getSession();
    if (!current) router.replace('/login');
    else setSession(current);
  }, [router]);

  if (!session) return null;
  const mustChange = session.user.mustChangePassword === true;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 8) return setError('Yeni parola en az 8 karakter olmalı.');
    if (newPassword !== confirmPassword) return setError('Yeni parolalar eşleşmiyor.');
    if (newPassword === currentPassword) return setError('Yeni parola eskisiyle aynı olamaz.');

    setSaving(true);
    try {
      const result = await changePassword(session!.accessToken, currentPassword, newPassword);
      saveSession(result.accessToken, { ...session!.user, mustChangePassword: false }, result.expiresIn);
      router.replace('/');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearSession();
        router.replace('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Parola değiştirilemedi.');
      setSaving(false);
    }
  }

  return (
    <AuthLayout title="Parolanızı değiştirin" subtitle={mustChange ? "Geçici parolanızla giriş yaptınız. Devam etmek için yeni bir parola belirleyin." : "Yeni parolanızı girin. Diğer oturumlarınız kapanacak."}>
      <form onSubmit={onSubmit} noValidate>
        <div className="mb-3">
          <label htmlFor="current-password" className="form-label">Mevcut parola</label>
          <input id="current-password" type="password" autoComplete="current-password" className="form-control" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} disabled={saving} />
        </div>
        <div className="mb-3">
          <label htmlFor="new-password" className="form-label">Yeni parola</label>
          <input id="new-password" type="password" autoComplete="new-password" className="form-control" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} disabled={saving} />
          <div className="form-text">En az 8 karakter.</div>
        </div>
        <div className="mb-3">
          <label htmlFor="confirm-password" className="form-label">Yeni parola (tekrar)</label>
          <input id="confirm-password" type="password" autoComplete="new-password" className="form-control" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={saving} />
        </div>
        {error && (
          <div role="alert" className="alert alert-danger py-2 small">{error}</div>
        )}
        <button type="submit" disabled={saving} className="btn btn-primary w-100 mt-2">
          {saving ? "Kaydediliyor…" : "Parolayı değiştir"}
        </button>
        {!mustChange && (
          <div className="text-center mt-3">
            <Link href="/" className="small">Vazgeç</Link>
          </div>
        )}
      </form>
    </AuthLayout>
  );
}
