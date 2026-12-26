'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/app-shell';
import { AUDIT_ACTIONS, type AuditLog, formatAuditTime, listAuditLogs } from '../../lib/audit';
import { clearSession } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

const DAY_MS = 24 * 60 * 60 * 1000;

// İstanbul takvim gününe göre bugünün tarihi (YYYY-MM-DD) ve kaç gün önce.
function istanbulDate(offsetDays: number): string {
  return new Date(Date.now() + 3 * 3600e3 + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

// Kişisel verilere erişim ve değişikliklerin kaydı. Yalnızca İK görür; kayıtlar değiştirilemez.
export default function AuditLogsPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;

  // Tarihler istemcide, ilk açılışta ayarlanır (sunucu önbelleğinde sabit kalmasın diye).
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [action, setAction] = useState('');
  const [logs, setLogs] = useState<AuditLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFrom(istanbulDate(-6));
    setTo(istanbulDate(0));
  }, []);

  const load = useCallback(() => {
    if (!token || !from || !to) return;
    setError(null);
    listAuditLogs(token, from, to, action || undefined)
      .then(setLogs)
      .catch((err: unknown) => {
        if (isUnauthorized(err)) {
          clearSession();
          router.replace('/login');
          return;
        }
        setError(errorMessage(err, 'Denetim kayıtları yüklenemedi.'));
      });
  }, [token, from, to, action, router]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell role={session?.user.role ?? 'hr'} active="audit" breadcrumb="Denetim kaydı" onLogout={signOut}>
      <div className="card">
        <div className="card-header border-0 pb-0">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <h6 className="mb-0">Denetim kaydı</h6>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <input type="date" className="form-control form-control-sm w-auto" aria-label="Başlangıç" value={from} onChange={(e) => setFrom(e.target.value)} />
              <input type="date" className="form-control form-control-sm w-auto" aria-label="Bitiş" value={to} onChange={(e) => setTo(e.target.value)} />
              <select className="form-select form-select-sm w-auto" aria-label="İşlem türü" value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="">Tüm işlemler</option>
                {Object.entries(AUDIT_ACTIONS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="card-body px-1 pt-2 pb-2">
          {error && <div className="alert alert-danger mx-3 py-2" role="alert">{error}</div>}
          {!logs && !error && <p className="text-body-secondary px-3 mb-0">Yükleniyor…</p>}
          {logs && (
            <div className="table-responsive">
              <table className="table table-sm table-row-rounded align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Zaman</th>
                    <th>Kullanıcı</th>
                    <th>Rol</th>
                    <th>İşlem</th>
                    <th>Kayıt</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-body-secondary">Bu aralıkta kayıt yok.</td>
                    </tr>
                  )}
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="text-nowrap">{formatAuditTime(l.createdAt)}</td>
                      <td>{l.actorEmail}</td>
                      <td>{l.actorRole}</td>
                      <td>{AUDIT_ACTIONS[l.action] ?? l.action}</td>
                      <td className="text-nowrap">
                        {l.entityType}
                        {l.entityId && <span className="text-body-secondary"> · {l.entityId.slice(0, 8)}</span>}
                      </td>
                      <td className="text-nowrap">{l.ip ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-body-secondary small px-3 mt-2 mb-0">
            Kayıtlar değiştirilemez ve silinemez. En fazla 500 kayıt, en yeni önce gösterilir.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
