'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  adminCompanyDetail,
  adminPlans,
  createHrUser,
  resetHrPassword,
  updateAdminCompany,
  updateCompanyModules,
  updateHrUser,
  type AdminCompanyDetail,
  type AdminPlan,
  type HrUser,
  type SubscriptionStatus,
} from '../lib/admin';
import { ApiError } from '../lib/api';
import { MODULE_LABELS, type ModuleKey } from '../lib/modules';
import { clearSession } from '../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../lib/use-session';
import { AppShell } from './app-shell';
import { Modal } from './modal';

const statusLabels: Record<SubscriptionStatus, string> = { trial: 'Deneme', active: 'Aktif', suspended: 'Askıda' };

// Süper admin: tek şirketin paketi, modülleri ve İK yöneticileri.
export function AdminCompanyDetailView({ companyId }: { companyId: string }) {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;
  const [company, setCompany] = useState<AdminCompanyDetail | null>(null);
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showNewHr, setShowNewHr] = useState(false);
  const [resetTarget, setResetTarget] = useState<HrUser | null>(null);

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

  const load = useCallback(() => {
    if (!token) return;
    adminCompanyDetail(token, companyId).then(setCompany).catch((e: unknown) => handle(e, 'Şirket yüklenemedi.'));
  }, [token, companyId, handle]);

  useEffect(() => {
    if (session && session.user.role !== 'platform_admin') router.replace('/');
  }, [session, router]);

  useEffect(() => {
    if (!token) return;
    adminPlans(token).then(setPlans).catch(() => setPlans([]));
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(action: () => Promise<unknown>, success: string, fallback: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      load();
    } catch (e) {
      handle(e, fallback);
    } finally {
      setBusy(false);
    }
  }

  if (!token) return null;

  return (
    <AppShell role="platform_admin" active="admin" breadcrumb="Süper admin" onLogout={signOut}>
      <div className="d-flex align-items-center gap-2 mb-3">
        <Link href="/admin" className="btn btn-sm btn-outline-primary">
          <i className="fa-solid fa-arrow-left me-1" aria-hidden="true" /> Şirketler
        </Link>
        <h5 className="mb-0">{company?.name ?? 'Şirket'}</h5>
      </div>

      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
      {notice && <div className="alert alert-success py-2" role="status">{notice}</div>}

      {company && (
        <>
          <CompanySummary
            key={`${company.id}-${company.planId}-${company.status}`}
            company={company}
            plans={plans}
            busy={busy}
            onSave={(planId, status) =>
              run(() => updateAdminCompany(token, company.id, { planId, subscriptionStatus: status }), 'Şirket bilgileri kaydedildi.', 'Şirket güncellenemedi.')
            }
          />

          <div className="row g-3 mt-0">
            <div className="col-lg-6">
              <ModulesCard
                key={company.modules.map((m) => `${m.key}:${m.enabled}`).join('|')}
                modules={company.modules}
                busy={busy}
                onSave={(changes) =>
                  run(() => updateCompanyModules(token, company.id, changes), 'Modüller kaydedildi.', 'Modüller kaydedilemedi.')
                }
              />
            </div>
            <div className="col-lg-6">
              <div className="card h-100">
                <div className="card-header border-0 pb-0">
                  <div className="d-flex justify-content-between align-items-center">
                    <h6 className="mb-0">İK yöneticileri</h6>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNewHr(true)} disabled={busy}>
                      <i className="fa-solid fa-plus me-1" aria-hidden="true" /> İK yöneticisi ekle
                    </button>
                  </div>
                </div>
                <div className="card-body px-1 pt-2 pb-2">
                  <div className="table-responsive">
                    <table className="table table-sm align-middle mb-0">
                      <thead className="table-light">
                        <tr>
                          <th>E-posta</th>
                          <th>Durum</th>
                          <th>Son giriş</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {company.hrUsers.length === 0 && (
                          <tr><td colSpan={4} className="text-body-secondary">Henüz İK yöneticisi yok.</td></tr>
                        )}
                        {company.hrUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="text-break">{u.email}</td>
                            <td>
                              {u.isActive ? <span className="badge bg-success-subtle text-success">Aktif</span> : <span className="badge bg-secondary-subtle text-secondary">Pasif</span>}
                              {u.mustChangePassword && <div className="small text-body-secondary">Parola değişmeli</div>}
                            </td>
                            <td className="small text-nowrap">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('tr-TR') : '—'}</td>
                            <td className="text-end text-nowrap">
                              <button type="button" className="btn btn-sm btn-outline-primary me-1" disabled={busy} onClick={() => setResetTarget(u)}>
                                Parola sıfırla
                              </button>
                              <button
                                type="button"
                                className={`btn btn-sm ${u.isActive ? 'btn-outline-danger' : 'btn-outline-success'}`}
                                disabled={busy}
                                onClick={() =>
                                  run(
                                    () => updateHrUser(token, company.id, u.id, { isActive: !u.isActive }),
                                    u.isActive ? 'Hesap pasife alındı.' : 'Hesap aktifleştirildi.',
                                    'Hesap güncellenemedi.',
                                  )
                                }
                              >
                                {u.isActive ? 'Pasife al' : 'Aktifleştir'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <Modal open={showNewHr} title="Yeni İK yöneticisi" onClose={() => setShowNewHr(false)} size="md">
            <NewHrForm
              busy={busy}
              onSubmit={async (email, password) => {
                try {
                  await createHrUser(token, company.id, { email, password });
                  setShowNewHr(false);
                  setNotice('İK yöneticisi eklendi. İlk girişte parolasını değiştirecek.');
                  load();
                } catch (e) {
                  if (e instanceof ApiError && e.status === 409) throw new Error(e.message);
                  handle(e, 'İK yöneticisi eklenemedi.');
                  throw new Error('handled');
                }
              }}
            />
          </Modal>

          <Modal open={resetTarget !== null} title="Parola sıfırla" onClose={() => setResetTarget(null)} size="md">
            {resetTarget && (
              <ResetForm
                email={resetTarget.email}
                busy={busy}
                onSubmit={async (password) => {
                  try {
                    await resetHrPassword(token, company.id, resetTarget.id, password);
                    setResetTarget(null);
                    setNotice('Parola sıfırlandı. Kullanıcı bir sonraki girişte değiştirecek.');
                    load();
                  } catch (e) {
                    handle(e, 'Parola sıfırlanamadı.');
                    throw new Error('handled');
                  }
                }}
              />
            )}
          </Modal>
        </>
      )}
    </AppShell>
  );
}

function CompanySummary({
  company,
  plans,
  busy,
  onSave,
}: {
  company: AdminCompanyDetail;
  plans: AdminPlan[];
  busy: boolean;
  onSave: (planId: string | null, status: SubscriptionStatus) => void;
}) {
  const [planId, setPlanId] = useState(company.planId ?? '');
  const [status, setStatus] = useState<SubscriptionStatus>(company.status);
  const dirty = (planId || null) !== company.planId || status !== company.status;
  return (
    <div className="card">
      <div className="card-body">
        <div className="row g-3 align-items-end">
          <div className="col-md-4">
            <div className="small text-body-secondary">Şirket</div>
            <div className="fw-semibold">{company.name}</div>
            <div className="small text-body-secondary">Oluşturulma: {new Date(company.createdAt).toLocaleDateString('tr-TR')}</div>
          </div>
          <div className="col-md-3">
            <label className="form-label" htmlFor="cd-plan">Paket</label>
            <select id="cd-plan" className="form-select" value={planId} onChange={(e) => setPlanId(e.target.value)} disabled={busy}>
              <option value="">Paket yok</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="col-md-3">
            <label className="form-label" htmlFor="cd-status">Durum</label>
            <select id="cd-status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as SubscriptionStatus)} disabled={busy}>
              {(Object.keys(statusLabels) as SubscriptionStatus[]).map((s) => (
                <option key={s} value={s}>{statusLabels[s]}</option>
              ))}
            </select>
          </div>
          <div className="col-md-2 text-md-end">
            <button type="button" className="btn btn-primary w-100" disabled={!dirty || busy} onClick={() => onSave(planId || null, status)}>
              Kaydet
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ModulesCard({
  modules,
  busy,
  onSave,
}: {
  modules: AdminCompanyDetail['modules'];
  busy: boolean;
  onSave: (changes: Partial<Record<ModuleKey, boolean>>) => void;
}) {
  const [values, setValues] = useState<Record<string, boolean>>(() => Object.fromEntries(modules.map((m) => [m.key, m.enabled])));
  const changes: Partial<Record<ModuleKey, boolean>> = {};
  for (const m of modules) {
    if (!m.core && values[m.key] !== m.enabled) changes[m.key] = values[m.key];
  }
  const dirty = Object.keys(changes).length > 0;
  return (
    <div className="card h-100">
      <div className="card-header border-0 pb-0">
        <h6 className="mb-0">Modüller</h6>
      </div>
      <div className="card-body">
        <ul className="list-group list-group-flush mb-3">
          {modules.map((m) => (
            <li key={m.key} className="list-group-item d-flex justify-content-between align-items-center px-0">
              <span>
                {MODULE_LABELS[m.key]}
                {m.core && <span className="badge bg-primary-subtle text-primary ms-2">Çekirdek</span>}
              </span>
              <div className="form-check form-switch mb-0">
                <input
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  aria-label={`${MODULE_LABELS[m.key]} modülü`}
                  checked={values[m.key] ?? false}
                  disabled={busy || m.core}
                  onChange={(e) => setValues((prev) => ({ ...prev, [m.key]: e.target.checked }))}
                />
              </div>
            </li>
          ))}
        </ul>
        <div className="d-flex justify-content-between align-items-center">
          <span className="small text-body-secondary">Kapalı modüller menüde görünmez ve API erişimi reddedilir.</span>
          <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={() => onSave(changes)}>
            Modülleri kaydet
          </button>
        </div>
      </div>
    </div>
  );
}

function NewHrForm({ busy, onSubmit }: { busy: boolean; onSubmit: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState('');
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
      await onSubmit(email.trim(), password);
    } catch (err) {
      if (err instanceof Error && err.message !== 'handled') setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = busy || submitting;
  return (
    <form onSubmit={submit} noValidate className="row g-3">
      <div className="col-12">
        <label className="form-label" htmlFor="hr-email">E-posta</label>
        <input id="hr-email" type="email" className="form-control" value={email} onChange={(e) => setEmail(e.target.value)} disabled={disabled} />
      </div>
      <div className="col-12">
        <label className="form-label" htmlFor="hr-password">Geçici parola</label>
        <input id="hr-password" type="password" className="form-control" value={password} onChange={(e) => setPassword(e.target.value)} disabled={disabled} autoComplete="new-password" />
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
      if (err instanceof Error && err.message !== 'handled') setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = busy || submitting;
  return (
    <form onSubmit={submit} noValidate className="row g-3">
      <div className="col-12 small text-body-secondary">{email}</div>
      <div className="col-12">
        <label className="form-label" htmlFor="reset-password">Yeni geçici parola</label>
        <input id="reset-password" type="password" className="form-control" value={password} onChange={(e) => setPassword(e.target.value)} disabled={disabled} autoComplete="new-password" />
      </div>
      <div className="col-12 d-flex justify-content-end">
        <button type="submit" className="btn btn-primary" disabled={disabled}>Sıfırla</button>
      </div>
      {localError && <div className="col-12"><div className="alert alert-danger py-2 mb-0" role="alert">{localError}</div></div>}
    </form>
  );
}
