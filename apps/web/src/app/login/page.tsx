'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ApiError, login } from '../../lib/api';
import { saveSession } from '../../lib/session';
import { AuthLayout } from '../../components/auth-layout';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('E-posta ve parola zorunlu.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await login(trimmedEmail, password);
      saveSession(result.accessToken, result.user, result.expiresIn);
      router.replace(result.user.mustChangePassword ? '/account/password' : '/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Beklenmeyen bir hata oluştu.');
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Saha İK'ye giriş" subtitle="Şirket hesabınızın e-posta ve parolasıyla devam edin.">
      <form onSubmit={onSubmit} noValidate>
        <div className="mb-4">
          <label htmlFor="email" className="form-label">E-posta</label>
          <input id="email" name="email" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={submitting} className="form-control" placeholder="ad.soyad@sirket.com" />
        </div>
        <div className="mb-4">
          <label htmlFor="password" className="form-label">Parola</label>
          <input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} className="form-control" />
        </div>
        {error && (
          <div role="alert" className="alert alert-danger py-2 small">
            {error}
          </div>
        )}
        <div className="mb-3">
          <button type="submit" disabled={submitting} className="btn btn-primary w-100">
            {submitting ? "Giriş yapılıyor…" : "Giriş yap"}
          </button>
        </div>
      </form>
    </AuthLayout>
  );
}
