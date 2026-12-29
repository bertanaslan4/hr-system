'use client';

import { useState } from 'react';
import { AppShell } from '../../components/app-shell';
import { errorMessage, isUnauthorized } from '../../lib/use-session';
import { clearSession } from '../../lib/session';
import { Modal } from '../../components/modal';
import { LeaveTable } from '../../components/leave-table';
import { LeaveRequestForm } from '../../components/leave-request-form';
import { LeaveBalanceSummary } from '../../components/leave-balance-summary';
import { statusLabels, type LeaveStatus } from '../../lib/leave';
import { useLeaveRequests } from '../../lib/use-leave-requests';
import { downloadLeaveRequestsCsv } from '../../lib/exports';
import { useRequireSession, useSignOut } from '../../lib/use-session';

type Filter = 'all' | LeaveStatus;

const filters: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Tümü' },
  { key: 'pending', label: statusLabels.pending },
  { key: 'approved', label: statusLabels.approved },
  { key: 'rejected', label: statusLabels.rejected },
];

export default function LeavePage() {
  const session = useRequireSession();
  const signOut = useSignOut();
  const { requests, loadError, busyId, actionError, reload, decide, cancel } = useLeaveRequests(session);
  const [filter, setFilter] = useState<Filter>('pending');
  const [showForm, setShowForm] = useState(false);
  const [csvError, setCsvError] = useState('');

  if (!session) return null;

  async function exportCsv() {
    if (!session?.accessToken) return;
    setCsvError('');
    try {
      await downloadLeaveRequestsCsv(session.accessToken);
    } catch (err) {
      if (isUnauthorized(err)) {
        clearSession();
        window.location.assign('/login');
        return;
      }
      setCsvError(errorMessage(err, 'CSV indirilemedi. Lütfen tekrar deneyin.'));
    }
  }

  const all = requests ?? [];
  const visible = filter === 'all' ? all : all.filter((r) => r.status === filter);

  return (
    <AppShell role={session.user.role} active="leave" breadcrumb="İzin ve onay" onLogout={signOut}>
      <div className="d-flex justify-content-end gap-2 mb-3">
        {session.user.role === 'hr' && (
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => void exportCsv()}>
            <i className="fa-solid fa-file-csv me-1" aria-hidden="true" /> CSV indir
          </button>
        )}
        {session.user.employeeId && session.user.role !== 'boss' && !showForm && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>
            <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Yeni izin talebi
          </button>
        )}
      </div>

      <Modal open={showForm} title="Yeni izin talebi" onClose={() => setShowForm(false)}>
      {showForm && session.accessToken && (
        <LeaveRequestForm
          token={session.accessToken}
          onCreated={() => {
            setShowForm(false);
            reload();
          }}
          onCancel={() => setShowForm(false)}
        />
      )}
      </Modal>

      {session.accessToken && session.user.employeeId && <LeaveBalanceSummary token={session.accessToken} />}

      {(actionError || csvError) && (
        <div className="alert alert-danger py-2" role="alert">
          {actionError || csvError}
        </div>
      )}

      <div className="card">
        <div className="card-header d-flex flex-wrap align-items-center justify-content-between gap-3 border-0 pb-0">
          <h6 className="mb-0">İzin talepleri</h6>
          <div className="btn-group" role="group" aria-label="Duruma göre filtrele">
            {filters.map((f) => {
              const count = f.key === 'all' ? all.length : all.filter((r) => r.status === f.key).length;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={`btn btn-sm ${filter === f.key ? 'btn-primary' : 'btn-outline-primary'}`}
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                >
                  {f.label} <span className="badge bg-body text-body ms-1">{requests === null ? '…' : count}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="card-body pt-2 pb-0">
          <p className="small text-body-secondary mb-0">Yöneticiler ekibinin bekleyen taleplerini onaylar; onaylanan talepler İK'nın son onayına geçer.</p>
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
        {!loadError && requests !== null && visible.length === 0 && (
          <div className="card-body text-body-secondary">Bu filtrede talep yok.</div>
        )}
        {!loadError && visible.length > 0 && <LeaveTable requests={visible} busyId={busyId} onDecide={decide} onCancel={cancel} />}
      </div>
    </AppShell>
  );
}
