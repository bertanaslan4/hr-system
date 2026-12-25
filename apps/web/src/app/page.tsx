'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../components/app-shell';
import { KpiCard } from '../components/kpi-card';
import { LeaveCharts } from '../components/leave-charts';
import { LeaveTable } from '../components/leave-table';
import { localTodayIso } from '../lib/leave';
import { useLeaveRequests } from '../lib/use-leave-requests';
import { useRequireSession, useSignOut } from '../lib/use-session';

export default function OverviewPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const { requests, loadError, busyId, actionError, reload, decide, cancel } = useLeaveRequests(session);

  // Süper admin genel bakış yerine kendi paneline gider.
  useEffect(() => {
    if (session?.user.role === 'platform_admin') router.replace('/admin');
  }, [session, router]);

  if (!session || session.user.role === 'platform_admin') return null;

  const list = requests ?? [];
  const today = localTodayIso();
  const pendingCount = list.filter((r) => r.status === 'pending').length;
  const onLeaveToday = list.filter(
    (r) => r.status === 'approved' && r.startDate <= today && today <= r.endDate,
  ).length;

  return (
    <AppShell role={session.user.role} active="overview" breadcrumb="Genel bakış" onLogout={signOut}>
      <div className="row g-3 mb-4">
        <div className="col-lg-4 col-md-6">
          <KpiCard title="Bekleyen onay" value={requests === null ? "…" : pendingCount} footer="Yöneticilerin onayını bekleyen talepler" />
        </div>
        <div className="col-lg-4 col-md-6">
          <KpiCard title="Bugün izinde" value={requests === null ? "…" : onLeaveToday} footer="Bugün onaylı izinli çalışanlar" />
        </div>
        <div className="col-lg-4 col-md-6">
          <KpiCard title="Görünen talep" value={requests === null ? "…" : list.length} footer="Rolünüzün gördüğü tüm izin talepleri" />
        </div>
      </div>

      {requests !== null && !loadError && <LeaveCharts requests={list} year={today.slice(0, 4)} />}

      {actionError && (
        <div className="alert alert-danger py-2" role="alert">
          {actionError}
        </div>
      )}

      <div className="card">
        <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0">
          <h6>Son izin talepleri</h6>
        </div>
        {loadError && (
          <div className="card-body d-flex align-items-center justify-content-between gap-3">
            <span className="text-danger">{loadError}</span>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={reload}>
              Tekrar dene
            </button>
          </div>
        )}
        {!loadError && requests === null && <div className="card-body text-body-secondary">Yükleniyor…</div>}
        {!loadError && requests !== null && list.length === 0 && (
          <div className="card-body text-body-secondary">Gösterilecek izin talebi yok.</div>
        )}
        {!loadError && list.length > 0 && <LeaveTable requests={list} busyId={busyId} onDecide={decide} onCancel={cancel} />}
      </div>
    </AppShell>
  );
}
