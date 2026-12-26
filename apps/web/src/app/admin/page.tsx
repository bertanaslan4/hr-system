'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/app-shell';
import { Modal } from '../../components/modal';
import { ApexChart } from '../../components/apex-chart';
import { KpiCard } from '../../components/kpi-card';
import { ApiError } from '../../lib/api';
import {
  adminCompanies,
  createAdminCompany,
  adminOverview,
  adminPlans,
  createAdminPlan,
  formatTry,
  updateAdminCompany,
  updateAdminPlan,
  type AdminCompany,
  type AdminOverview,
  type AdminPlan,
  type NewCompanyBody,
  type SubscriptionStatus,
} from '../../lib/admin';
import { clearSession } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

type Tab = 'overview' | 'companies' | 'plans';
const statusLabels: Record<SubscriptionStatus, string> = { trial: 'Deneme', active: 'Aktif', suspended: 'Askıda' };

// Son 30 günün her günü için seri (veri olmayan günler 0).
function last30(series: AdminOverview['series'], today: string) {
  const map = new Map(series.map((s) => [s.day, s.activeUsers]));
  const base = new Date(`${today}T00:00:00Z`).getTime();
  const out: { day: string; value: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(base - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ day: d.slice(5), value: map.get(d) ?? 0 });
  }
  return out;
}

type PlanDraft = { name: string; monthly: string; yearly: string; max: string; isActive: boolean; sortOrder: string };

// Formdaki TL değerlerini ve çalışan limitini API gövdesine çevirir. Geçersizse null.
function toPlanBody(d: PlanDraft) {
  const monthly = Number(d.monthly);
  const yearly = Number(d.yearly);
  const sortOrder = Number(d.sortOrder);
  if (!Number.isFinite(monthly) || !Number.isFinite(yearly) || monthly < 0 || yearly < 0) return null;
  if (!Number.isInteger(sortOrder) || sortOrder < 0) return null;
  const max = d.max.trim() === '' ? null : Number(d.max);
  if (max !== null && (!Number.isInteger(max) || max < 1)) return null;
  return {
    name: d.name.trim(),
    monthlyPriceKurus: Math.round(monthly * 100),
    yearlyPriceKurus: Math.round(yearly * 100),
    maxEmployees: max,
    isActive: d.isActive,
    sortOrder,
  };
}

export default function AdminPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [companies, setCompanies] = useState<AdminCompany[] | null>(null);
  const [plans, setPlans] = useState<AdminPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showNewPlan, setShowNewPlan] = useState(false);
  const [showNewCompany, setShowNewCompany] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const loadAll = useCallback(() => {
    if (!token) return;
    adminOverview(token).then(setOverview).catch((e: unknown) => handle(e, 'Genel bakış yüklenemedi.'));
    adminCompanies(token).then(setCompanies).catch((e: unknown) => handle(e, 'Şirketler yüklenemedi.'));
    adminPlans(token).then(setPlans).catch((e: unknown) => handle(e, 'Paketler yüklenemedi.'));
  }, [token, handle]);

  useEffect(() => {
    if (session && session.user.role !== 'platform_admin') router.replace('/');
  }, [session, router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const series = useMemo(() => (overview ? last30(overview.series, overview.today) : []), [overview]);
  const trend = useMemo(
    () => (dark: boolean) => ({
      chart: { type: 'area' as const, background: 'transparent', toolbar: { show: false } },
      series: [{ name: 'Günlük aktif kullanıcı', data: series.map((s) => s.value) }],
      xaxis: {
        categories: series.map((s) => s.day),
        labels: { style: { colors: dark ? '#94a3b8' : '#64748b' }, rotate: -45, hideOverlappingLabels: true },
      },
      yaxis: { forceNiceScale: true, labels: { style: { colors: dark ? '#94a3b8' : '#64748b' } } },
      colors: ['#4f46e5'],
      stroke: { curve: 'smooth' as const, width: 2 },
      dataLabels: { enabled: false },
      grid: { borderColor: dark ? '#334155' : '#e2e8f0' },
      tooltip: { theme: (dark ? 'dark' : 'light') as 'dark' | 'light' },
    }),
    [series],
  );

  async function saveCompany(c: AdminCompany, planId: string | null, status: SubscriptionStatus) {
    if (!token) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateAdminCompany(token, c.id, { planId, subscriptionStatus: status });
      setNotice(`${c.name} güncellendi.`);
      loadAll();
    } catch (e) {
      handle(e, 'Şirket güncellenemedi.');
    } finally {
      setBusy(false);
    }
  }

  async function savePlan(p: AdminPlan, draft: PlanDraft) {
    if (!token) return;
    const body = toPlanBody(draft);
    if (!body) {
      setError('Fiyatlar ve sıra sayısal olmalı; çalışan limiti boş ya da 1 ve üzeri olmalı.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateAdminPlan(token, p.id, body);
      setNotice(`${p.name} paketi kaydedildi.`);
      loadAll();
    } catch (e) {
      handle(e, 'Paket kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell role="platform_admin" active="admin" breadcrumb="Süper admin" onLogout={signOut}>
      <div className="d-flex flex-wrap gap-2 mb-3">
        {(['overview', 'companies', 'plans'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            className={`btn btn-sm ${tab === t ? 'btn-primary' : 'btn-outline-primary'}`}
            onClick={() => setTab(t)}
          >
            {t === 'overview' ? 'Genel bakış' : t === 'companies' ? 'Şirketler' : 'Fiyat paketleri'}
          </button>
        ))}
      </div>

      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
      {notice && <div className="alert alert-success py-2" role="status">{notice}</div>}

      {tab === 'overview' && (
        <>
          <div className="row g-3 mb-3">
            <div className="col-lg-3 col-md-6">
              <KpiCard title="Günlük aktif kullanıcı" value={overview ? String(overview.dailyActiveUsers) : '—'} footer="Bugün giriş yapan kullanıcılar" />
            </div>
            <div className="col-lg-3 col-md-6">
              <KpiCard title="Aylık aktif kullanıcı" value={overview ? String(overview.monthlyActiveUsers) : '—'} footer="Son 30 gün" />
            </div>
            <div className="col-lg-3 col-md-6">
              <KpiCard
                title="Şirketler"
                value={overview ? String(overview.companies.total) : '—'}
                footer={overview ? `Aktif ${overview.companies.byStatus.active} · Deneme ${overview.companies.byStatus.trial} · Askıda ${overview.companies.byStatus.suspended}` : ''}
              />
            </div>
            <div className="col-lg-3 col-md-6">
              <KpiCard
                title="Aylık tekrarlayan gelir"
                value={overview ? formatTry(overview.monthlyRecurringKurus) : '—'}
                footer="Aktif şirketlerin paket aylık fiyatları"
              />
            </div>
          </div>
          <div className="row g-3 mb-3">
            <div className="col-lg-4 col-md-6">
              <KpiCard title="Üye (kullanıcı)" value={overview ? String(overview.members.users) : '—'} footer="Süper admin hariç tüm hesaplar" />
            </div>
            <div className="col-lg-4 col-md-6">
              <KpiCard title="Aktif çalışan" value={overview ? String(overview.members.activeEmployees) : '—'} footer="Pasife alınmamış çalışan kayıtları" />
            </div>
          </div>
          <div className="card">
            <div className="card-header border-0 pb-0">
              <h6>Son 30 gün · günlük aktif kullanıcı</h6>
            </div>
            <div className="card-body">
              {overview && <ApexChart build={trend} height={300} label="Son 30 gün günlük aktif kullanıcı" />}
            </div>
          </div>
        </>
      )}

      {tab === 'companies' && (
        <div className="card">
          <div className="card-header border-0 pb-0">
            <div className="d-flex justify-content-between align-items-center">
              <h6 className="mb-0">Şirketler</h6>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNewCompany(true)}>
                <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Yeni şirket
              </button>
            </div>
          </div>
          <div className="card-body px-1 pt-2 pb-2">
            {companies === null && !error && <p className="text-body-secondary px-3 mb-0">Yükleniyor…</p>}
            {companies && (
              <div className="table-responsive">
                <table className="table table-sm table-row-rounded align-middle mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Şirket</th>
                      <th>Paket</th>
                      <th>Durum</th>
                      <th className="text-end">Çalışan</th>
                      <th className="text-end">Kullanıcı</th>
                      <th className="text-end">30 gün aktif</th>
                      <th>Son giriş</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {companies.length === 0 && (
                      <tr><td colSpan={8} className="text-body-secondary">Henüz şirket yok.</td></tr>
                    )}
                    {companies.map((c) => (
                      <CompanyRow
                        key={c.id}
                        company={c}
                        plans={plans ?? []}
                        busy={busy}
                        onSave={(planId, status) => saveCompany(c, planId, status)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={showNewCompany} title="Yeni şirket" onClose={() => setShowNewCompany(false)} size="lg">
        <NewCompanyForm
          token={token}
          plans={plans ?? []}
          busy={busy}
          onCreated={(id) => {
            setShowNewCompany(false);
            router.push(`/admin/companies/${id}`);
          }}
          onError={(e) => handle(e, 'Şirket oluşturulamadı.')}
        />
      </Modal>

      {tab === 'plans' && (
        <>
          <div className="card mb-3">
            <div className="card-header border-0 pb-0">
              <div className="d-flex justify-content-between align-items-center">
                <h6 className="mb-0">Fiyat paketleri</h6>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNewPlan(true)}>
                  <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Yeni paket
                </button>
              </div>
            </div>
            <div className="card-body px-1 pt-2 pb-2">
              {plans === null && !error && <p className="text-body-secondary px-3 mb-0">Yükleniyor…</p>}
              {plans && (
                <div className="table-responsive">
                  <table className="table table-sm table-row-rounded align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Kod</th>
                        <th>Ad</th>
                        <th>Aylık (₺)</th>
                        <th>Yıllık (₺)</th>
                        <th>Çalışan limiti</th>
                        <th>Sıra</th>
                        <th>Aktif</th>
                        <th className="text-end">Şirket</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {plans.map((p) => (
                        <PlanRow key={p.id} plan={p} busy={busy} onSave={(draft) => savePlan(p, draft)} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-body-secondary small px-3 mt-2 mb-0">
                Çalışan limiti boşsa sınırsız. Limit dolunca şirket yeni çalışan ekleyemez.
              </p>
            </div>
          </div>
          <Modal open={showNewPlan} title="Yeni fiyat paketi" onClose={() => setShowNewPlan(false)} size="lg">
          <NewPlanForm
            token={token}
            busy={busy}
            onCreated={() => {
              setNotice('Paket eklendi.');
              setShowNewPlan(false);
              loadAll();
            }}
            onError={(e) => handle(e, 'Paket eklenemedi.')}
          />
          </Modal>
        </>
      )}
    </AppShell>
  );
}

function CompanyRow({
  company,
  plans,
  busy,
  onSave,
}: {
  company: AdminCompany;
  plans: AdminPlan[];
  busy: boolean;
  onSave: (planId: string | null, status: SubscriptionStatus) => void;
}) {
  const [planId, setPlanId] = useState(company.planId ?? '');
  const [status, setStatus] = useState<SubscriptionStatus>(company.status);
  const dirty = (planId || null) !== company.planId || status !== company.status;
  return (
    <tr>
      <td><Link href={`/admin/companies/${company.id}`}>{company.name}</Link></td>
      <td>
        <select className="form-select form-select-sm" aria-label={`${company.name} paketi`} value={planId} onChange={(e) => setPlanId(e.target.value)} disabled={busy}>
          <option value="">Paket yok</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </td>
      <td>
        <select className="form-select form-select-sm" aria-label={`${company.name} durumu`} value={status} onChange={(e) => setStatus(e.target.value as SubscriptionStatus)} disabled={busy}>
          {(Object.keys(statusLabels) as SubscriptionStatus[]).map((s) => (
            <option key={s} value={s}>{statusLabels[s]}</option>
          ))}
        </select>
      </td>
      <td className="text-end">{company.employeeCount}</td>
      <td className="text-end">{company.userCount}</td>
      <td className="text-end">{company.activeUsers30d}</td>
      <td className="text-nowrap small">{company.lastLoginAt ? new Date(company.lastLoginAt).toLocaleString('tr-TR') : '—'}</td>
      <td className="text-end">
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={() => onSave(planId || null, status)}>
          Kaydet
        </button>
      </td>
    </tr>
  );
}

function PlanRow({ plan, busy, onSave }: { plan: AdminPlan; busy: boolean; onSave: (draft: PlanDraft) => void }) {
  const [d, setD] = useState<PlanDraft>({
    name: plan.name,
    monthly: String(plan.monthlyPriceKurus / 100),
    yearly: String(plan.yearlyPriceKurus / 100),
    max: plan.maxEmployees === null ? '' : String(plan.maxEmployees),
    isActive: plan.isActive,
    sortOrder: String(plan.sortOrder),
  });
  const set = (patch: Partial<PlanDraft>) => setD((prev) => ({ ...prev, ...patch }));
  return (
    <tr>
      <td><code>{plan.code}</code></td>
      <td><input className="form-control form-control-sm" aria-label={`${plan.code} adı`} value={d.name} onChange={(e) => set({ name: e.target.value })} disabled={busy} /></td>
      <td style={{ width: 110 }}><input type="number" min={0} className="form-control form-control-sm" aria-label={`${plan.code} aylık fiyat`} value={d.monthly} onChange={(e) => set({ monthly: e.target.value })} disabled={busy} /></td>
      <td style={{ width: 110 }}><input type="number" min={0} className="form-control form-control-sm" aria-label={`${plan.code} yıllık fiyat`} value={d.yearly} onChange={(e) => set({ yearly: e.target.value })} disabled={busy} /></td>
      <td style={{ width: 120 }}><input type="number" min={1} className="form-control form-control-sm" placeholder="Sınırsız" aria-label={`${plan.code} çalışan limiti`} value={d.max} onChange={(e) => set({ max: e.target.value })} disabled={busy} /></td>
      <td style={{ width: 80 }}><input type="number" min={0} className="form-control form-control-sm" aria-label={`${plan.code} sıra`} value={d.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} disabled={busy} /></td>
      <td><input type="checkbox" className="form-check-input" aria-label={`${plan.code} aktif`} checked={d.isActive} onChange={(e) => set({ isActive: e.target.checked })} disabled={busy} /></td>
      <td className="text-end">{plan.companyCount}</td>
      <td className="text-end">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => onSave(d)}>Kaydet</button>
      </td>
    </tr>
  );
}

function NewPlanForm({
  token,
  busy,
  onCreated,
  onError,
}: {
  token?: string;
  busy: boolean;
  onCreated: () => void;
  onError: (e: unknown) => void;
}) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [monthly, setMonthly] = useState('');
  const [yearly, setYearly] = useState('');
  const [max, setMax] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const body = toPlanBody({ name, monthly, yearly, max, isActive: true, sortOrder: '0' });
    if (!body) {
      setLocalError('Fiyatlar sayısal olmalı; çalışan limiti boş ya da 1 ve üzeri olmalı.');
      return;
    }
    setLocalError(null);
    try {
      await createAdminPlan(token, { ...body, code: code.trim() });
      setCode(''); setName(''); setMonthly(''); setYearly(''); setMax('');
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setLocalError('Bu kodda bir paket zaten var.');
      else onError(err);
    }
  }

  return (
    <div className="card">
      <div className="card-header border-0 pb-0"><h6>Yeni paket</h6></div>
      <div className="card-body">
        <form onSubmit={onSubmit} noValidate className="row g-3">
          <div className="col-md-2"><label className="form-label" htmlFor="np-code">Kod</label><input id="np-code" className="form-control" value={code} onChange={(e) => setCode(e.target.value.toLowerCase())} placeholder="ornek-paket" disabled={busy} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="np-name">Ad</label><input id="np-name" className="form-control" value={name} onChange={(e) => setName(e.target.value)} disabled={busy} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="np-monthly">Aylık (₺)</label><input id="np-monthly" type="number" min={0} className="form-control" value={monthly} onChange={(e) => setMonthly(e.target.value)} disabled={busy} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="np-yearly">Yıllık (₺)</label><input id="np-yearly" type="number" min={0} className="form-control" value={yearly} onChange={(e) => setYearly(e.target.value)} disabled={busy} /></div>
          <div className="col-md-2"><label className="form-label" htmlFor="np-max">Çalışan limiti</label><input id="np-max" type="number" min={1} className="form-control" value={max} onChange={(e) => setMax(e.target.value)} placeholder="Sınırsız" disabled={busy} /></div>
          <div className="col-md-2 d-flex align-items-end"><button type="submit" className="btn btn-primary w-100" disabled={busy || !code || !name}>Paket ekle</button></div>
          {localError && <div className="col-12"><div className="alert alert-danger py-2 mb-0" role="alert">{localError}</div></div>}
        </form>
      </div>
    </div>
  );
}

function NewCompanyForm({
  token,
  plans,
  busy,
  onCreated,
  onError,
}: {
  token?: string;
  plans: AdminPlan[];
  busy: boolean;
  onCreated: (id: string) => void;
  onError: (e: unknown) => void;
}) {
  const [name, setName] = useState('');
  const [planId, setPlanId] = useState('');
  const [hrEmail, setHrEmail] = useState('');
  const [hrPassword, setHrPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const email = hrEmail.trim();
    if (email && hrPassword.length < 8) {
      setLocalError('İK yöneticisi parolası en az 8 karakter olmalı.');
      return;
    }
    if (name.trim().length < 2) {
      setLocalError('Şirket adı en az 2 karakter olmalı.');
      return;
    }
    setLocalError(null);
    const body: NewCompanyBody = {
      name: name.trim(),
      planId: planId || null,
      hr: email ? { email, password: hrPassword } : null,
    };
    setSubmitting(true);
    try {
      const created = await createAdminCompany(token, body);
      onCreated(created.id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setLocalError(err.message);
      else onError(err);
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = busy || submitting;
  return (
    <form onSubmit={onSubmit} noValidate className="row g-3">
      <div className="col-md-6">
        <label className="form-label" htmlFor="nc-name">Şirket adı</label>
        <input id="nc-name" className="form-control" value={name} onChange={(e) => setName(e.target.value)} disabled={disabled} />
      </div>
      <div className="col-md-6">
        <label className="form-label" htmlFor="nc-plan">Paket</label>
        <select id="nc-plan" className="form-select" value={planId} onChange={(e) => setPlanId(e.target.value)} disabled={disabled}>
          <option value="">Paket yok</option>
          {plans.filter((p) => p.isActive).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>
      <div className="col-12"><h6 className="mb-0">İlk İK yöneticisi (isteğe bağlı)</h6></div>
      <div className="col-md-6">
        <label className="form-label" htmlFor="nc-hr-email">E-posta</label>
        <input id="nc-hr-email" type="email" className="form-control" value={hrEmail} onChange={(e) => setHrEmail(e.target.value)} disabled={disabled} />
      </div>
      <div className="col-md-6">
        <label className="form-label" htmlFor="nc-hr-password">Geçici parola</label>
        <input id="nc-hr-password" type="password" className="form-control" value={hrPassword} onChange={(e) => setHrPassword(e.target.value)} disabled={disabled} autoComplete="new-password" />
        <div className="form-text">En az 8 karakter. İK yöneticisi ilk girişte parolasını değiştirir.</div>
      </div>
      <div className="col-12 d-flex justify-content-end">
        <button type="submit" className="btn btn-primary" disabled={disabled || !name.trim()}>Şirketi oluştur</button>
      </div>
      {localError && <div className="col-12"><div className="alert alert-danger py-2 mb-0" role="alert">{localError}</div></div>}
    </form>
  );
}
