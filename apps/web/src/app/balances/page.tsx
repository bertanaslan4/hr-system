'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/app-shell';
import { listEmployees, type Employee } from '../../lib/employees';
import { listLeaveBalances, saveLeaveBalance, type LeaveBalanceRow } from '../../lib/leave-balances';
import { ApiError } from '../../lib/api';
import { clearSession } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

// İK'nın çalışanların yıllık izin haklarını tanımladığı ekran. Kullanılan ve bekleyen günler sunucudan gelir.
export default function BalancesPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;
  // Tarih yalnızca istemcide, effect içinde alınır (prerender hatasını önler).
  const [currentYear, setCurrentYear] = useState(0);

  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [employeeId, setEmployeeId] = useState('');
  const [year, setYear] = useState(0);
  const [rows, setRows] = useState<LeaveBalanceRow[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  useEffect(() => {
    const y = new Date().getFullYear();
    setCurrentYear(y);
    setYear(y);
  }, []);

  useEffect(() => {
    if (!token) return;
    listEmployees(token)
      .then((list) => {
        const active = list.filter((e) => e.status === 'active');
        setEmployees(active);
        if (active[0]) setEmployeeId((current) => current || active[0].id);
      })
      .catch((err: unknown) => handle(err, 'Çalışanlar yüklenemedi.'));
  }, [token, handle]);

  useEffect(() => {
    if (!token || !employeeId || !year) return;
    let cancelled = false;
    setRows(null);
    setDrafts({});
    listLeaveBalances(token, employeeId, year)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) handle(err, 'Bakiyeler yüklenemedi.');
      });
    return () => {
      cancelled = true;
    };
  }, [token, employeeId, year, handle]);

  async function save(row: LeaveBalanceRow) {
    if (!token) return;
    const raw = drafts[row.leaveTypeId] ?? String(row.totalDays);
    const totalDays = Number(raw);
    setError(null);
    setNotice(null);
    if (!Number.isInteger(totalDays) || totalDays < 0 || totalDays > 365) {
      setError('Toplam hak 0 ile 365 arasında tam sayı olmalı.');
      return;
    }
    setBusyId(row.leaveTypeId);
    try {
      await saveLeaveBalance(token, { employeeId, leaveTypeId: row.leaveTypeId, year, totalDays });
      setNotice(`${row.leaveTypeName} hakkı ${totalDays} gün olarak kaydedildi.`);
      const fresh = await listLeaveBalances(token, employeeId, year);
      setRows(fresh);
      setDrafts((d) => {
        const next = { ...d };
        delete next[row.leaveTypeId];
        return next;
      });
    } catch (err) {
      handle(err instanceof ApiError ? err : err, 'Kaydedilemedi.');
    } finally {
      setBusyId(null);
    }
  }

  const years = currentYear ? [currentYear - 1, currentYear, currentYear + 1] : [];

  return (
    <AppShell role={session?.user.role ?? 'hr'} active="balances" breadcrumb="İzin bakiyeleri" onLogout={signOut}>
      <div className="card mb-3">
        <div className="card-header d-flex flex-wrap align-items-end justify-content-between gap-3 border-0 pb-0">
          <h6>İzin bakiyeleri</h6>
          <div className="d-flex gap-2">
            <div>
              <label htmlFor="bal-employee" className="form-label small mb-1">Çalışan</label>
              <select id="bal-employee" className="form-select form-select-sm" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} disabled={!employees}>
                {(employees ?? []).map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="bal-year" className="form-label small mb-1">Yıl</label>
              <select id="bal-year" className="form-select form-select-sm" value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="card-body px-1 pt-2 pb-2">
          {error && <div className="alert alert-danger mx-3 py-2" role="alert">{error}</div>}
          {notice && <div className="alert alert-success mx-3 py-2" role="status">{notice}</div>}
          {rows === null && !error && <p className="text-body-secondary px-3 mb-0">Yükleniyor…</p>}
          {rows && (
            <div className="table-responsive">
              <table className="table table-sm table-row-rounded align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>İzin türü</th>
                    <th className="text-end">Toplam hak</th>
                    <th className="text-end">Kullanılan</th>
                    <th className="text-end">Bekleyen</th>
                    <th className="text-end">Kalan</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const draft = drafts[row.leaveTypeId] ?? String(row.totalDays);
                    const dirty = draft !== String(row.totalDays);
                    return (
                      <tr key={row.leaveTypeId}>
                        <td>
                          {row.leaveTypeName}
                          {!row.hasRecord && <span className="badge bg-secondary-subtle text-secondary ms-2">tanımsız</span>}
                        </td>
                        <td className="text-end" style={{ width: 130 }}>
                          <input
                            type="number"
                            min={0}
                            max={365}
                            className="form-control form-control-sm text-end"
                            aria-label={`${row.leaveTypeName} toplam hak`}
                            value={draft}
                            onChange={(e) => setDrafts((d) => ({ ...d, [row.leaveTypeId]: e.target.value }))}
                            disabled={busyId !== null}
                          />
                        </td>
                        <td className="text-end">{row.usedDays}</td>
                        <td className="text-end">{row.pendingDays}</td>
                        <td className="text-end fw-semibold">{row.remainingDays}</td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={!dirty || busyId !== null}
                            onClick={() => save(row)}
                          >
                            {busyId === row.leaveTypeId ? 'Kaydediliyor…' : 'Kaydet'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <p className="text-body-secondary small px-1">
        Toplam hak, o yıl için verilen izin gününü ifade eder. Kullanılan gün onaylı izinlerden, bekleyen gün henüz onaylanmamış taleplerden hesaplanır.
      </p>
    </AppShell>
  );
}
