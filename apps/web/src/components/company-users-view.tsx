'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError } from '../lib/api';
import {
  COMPANY_ROLE_LABELS,
  createCompanyUser,
  listCompanyUsers,
  resetCompanyUserPassword,
  setCompanyUserActive,
  type CompanyUser,
} from '../lib/company-users';
import { clearSession } from '../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../lib/use-session';
import { AppShell } from './app-shell';
import { Modal } from './modal';

// İK yöneticisinin şirket hesaplarını yönettiği ekran: listeleme, hesap açma, pasife alma, parola sıfırlama.
export function CompanyUsersView() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;

  const [users, setUsers] = useState<CompanyUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [resetTarget, setResetTarget] = useState<CompanyUser | null>(null);

  const handle = useCallback(
    (err: unknown, fallback: string) => {
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setError(errorMessage(err, fallback));
    },
    [router],
  );

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setUsers(await listCompanyUsers(token));
    } catch (err) {
      handle(err, 'Kullanıcılar yüklenemedi.');
    }
  }, [token, handle]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>, success: string, fallback: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      await load();
      return true;
    } catch (err) {
      handle(err, fallback);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell role="hr" active="company-users" breadcrumb="Kullanıcılar" onLogout={signOut}>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h5 className="mb-1">Şirket hesapları</h5>
          <div className="small text-body-secondary">İK ve yönetici hesaplarını bu ekrandan yönetirsiniz.</div>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setShowNew(true)} disabled={busy || !token}>
          <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Hesap ekle
        </button>
      </div>

      {notice && <div className="alert alert-success py-2" role="status">{notice}</div>}
      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

      <div className="card">
        <div className="table-responsive">
          <table className="table align-middle mb-0">
            <thead className="table-light">
              <tr>
                <th>E-posta</th>
                <th>Rol</th>
                <th>Durum</th>
                <th>Son giriş</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users === null && <tr><td colSpan={5} className="text-body-secondary">Yükleniyor…</td></tr>}
              {users?.length === 0 && <tr><td colSpan={5} className="text-body-secondary">Hesap yok.</td></tr>}
              {users?.map((u) => {
                const self = u.id === session?.user.id;
                return (
                  <tr key={u.id}>
                    <td>{u.email}{self && <span className="badge text-bg-light ms-2">Siz</span>}</td>
                    <td>{COMPANY_ROLE_LABELS[u.role]}</td>
                    <td>
                      <span className={`badge ${u.isActive ? 'text-bg-success' : 'text-bg-secondary'}`}>
                        {u.isActive ? 'Aktif' : 'Pasif'}
                      </span>
                    </td>
                    <td className="small">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('tr-TR') : '—'}</td>
                    <td className="text-end">
                      <button type="button" className="btn btn-sm btn-outline-secondary me-2" onClick={() => setResetTarget(u)} disabled={busy}>
                        Parola sıfırla
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        disabled={busy || self}
                        title={self ? 'Kendi hesabınızı pasife alamazsınız' : undefined}
                        onClick={() =>
                          run(
                            () => setCompanyUserActive(token!, u.id, !u.isActive),
                            u.isActive ? 'Hesap pasife alındı.' : 'Hesap aktifleştirildi.',
                            'Hesap güncellenemedi.',
                          )
                        }
                      >
                        {u.isActive ? 'Pasife al' : 'Aktifleştir'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={showNew} title="Yeni hesap" onClose={() => setShowNew(false)} size="md">
        <NewUserForm
          busy={busy}
          onSubmit={async (email, password, role) => {
            const ok = await run(
              () => createCompanyUser(token!, { email, password, role }),
              'Hesap eklendi. İlk girişte parolasını değiştirecek.',
              'Hesap eklenemedi.',
            );
            if (ok) setShowNew(false);
          }}
        />
      </Modal>

      <Modal open={resetTarget !== null} title="Parola sıfırla" onClose={() => setResetTarget(null)} size="md">
        {resetTarget && (
          <ResetForm
            email={resetTarget.email}
            busy={busy}
            onSubmit={async (password) => {
              const ok = await run(
                () => resetCompanyUserPassword(token!, resetTarget.id, password),
                'Parola sıfırlandı. Kullanıcı ilk girişte değiştirecek.',
                'Parola sıfırlanamadı.',
              );
              if (ok) setResetTarget(null);
            }}
          />
        )}
      </Modal>
    </AppShell>
  );
}

function NewUserForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (email: string, password: string, role: 'hr' | 'boss') => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'hr' | 'boss'>('hr');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (password.length < 8) {
      setLocalError('Geçici parola en az 8 karakter olmalı.');
      return;
    }
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSubmit(email.trim(), password, role);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.message : 'Hesap eklenemedi.');
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = busy || submitting;
  return (
    <form onSubmit={submit} noValidate className="row g-3">
      <div className="col-12">
        <label className="form-label" htmlFor="cu-email">E-posta</label>
        <input id="cu-email" type="email" className="form-control" value={email} onChange={(e) => setEmail(e.target.value)} disabled={disabled} />
      </div>
      <div className="col-12">
        <label className="form-label" htmlFor="cu-role">Rol</label>
        <select id="cu-role" className="form-select" value={role} onChange={(e) => setRole(e.target.value as 'hr' | 'boss')} disabled={disabled}>
          <option value="hr">İK yöneticisi</option>
          <option value="boss">Yönetici</option>
        </select>
        <div className="form-text">Çalışan hesapları, çalışan kaydıyla birlikte oluşturulur.</div>
      </div>
      <div className="col-12">
        <label className="form-label" htmlFor="cu-password">Geçici parola</label>
        <input id="cu-password" type="password" className="form-control" value={password} onChange={(e) => setPassword(e.target.value)} disabled={disabled} autoComplete="new-password" />
        <div className="form-text">En az 8 karakter. Kullanıcı ilk girişte parolasını değiştirir.</div>
      </div>
      <div className="col-12 d-flex justify-content-end">
        <button type="submit" className="btn btn-primary" disabled={disabled || !email.trim()}>Ekle</button>
      </div>
      {localError && <div className="col-12"><div className="alert alert-danger py-2 mb-0" role="alert">{localError}</div></div>}
    </form>
  );
}

function ResetForm({ email, busy, onSubmit }: { email: string; busy: boolean; onSubmit: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (password.length < 8) {
      setLocalError('Geçici parola en az 8 karakter olmalı.');
      return;
    }
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSubmit(password);
    } catch (err) {
      setLocalError(err instanceof ApiError ? err.message : 'Parola sıfırlanamadı.');
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = busy || submitting;
  return (
    <form onSubmit={submit} noValidate className="row g-3">
      <div className="col-12 small text-body-secondary">{email}</div>
      <div className="col-12">
        <label className="form-label" htmlFor="cu-reset">Yeni geçici parola</label>
        <input id="cu-reset" type="password" className="form-control" value={password} onChange={(e) => setPassword(e.target.value)} disabled={disabled} autoComplete="new-password" />
      </div>
      <div className="col-12 d-flex justify-content-end">
        <button type="submit" className="btn btn-primary" disabled={disabled}>Sıfırla</button>
      </div>
      {localError && <div className="col-12"><div className="alert alert-danger py-2 mb-0" role="alert">{localError}</div></div>}
    </form>
  );
}
