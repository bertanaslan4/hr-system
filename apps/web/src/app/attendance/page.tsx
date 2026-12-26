'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/app-shell';
import { Modal } from '../../components/modal';
import { ApiError } from '../../lib/api';
import {
  clockIn,
  clockOut,
  createManualAttendance,
  currentCoordinates,
  currentMonth,
  downloadPuantajCsv,
  formatDayLabel,
  formatMinutes,
  formatTime,
  getPuantaj,
  getToday,
  isoToLocalInput,
  listAttendance,
  localInputToIso,
  monthBounds,
  type AttendanceRecord,
  type PuantajRow,
  type TodayStatus,
  updateAttendance,
} from '../../lib/attendance';
import { type Employee, listEmployees } from '../../lib/employees';
import { clearSession, type Role } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

// Puantaj: çalışan giriş-çıkış yapar ve kendi aylık kaydını görür; İK ve patron aylık özeti ve günlük kayıtları görür.
export default function AttendancePage() {
  const session = useRequireSession();
  const signOut = useSignOut();
  const role: Role = session?.user.role ?? 'employee';

  return (
    <AppShell role={role} active="attendance" breadcrumb="Puantaj" onLogout={signOut}>
      {session && role === 'employee' && <EmployeeView token={session.accessToken} />}
      {session && (role === 'hr' || role === 'boss') && <ManagerView token={session.accessToken} role={role} />}
    </AppShell>
  );
}

function useFailHandler() {
  const router = useRouter();
  return useCallback(
    (err: unknown, fallback: string, setError: (message: string) => void) => {
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setError(errorMessage(err, fallback));
    },
    [router],
  );
}

function EmployeeView({ token }: { token: string }) {
  const fail = useFailHandler();
  const [month, setMonth] = useState(currentMonth());
  const [status, setStatus] = useState<TodayStatus | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    const { from, to } = monthBounds(month);
    Promise.all([getToday(token), listAttendance(token, from, to)])
      .then(([today, list]) => {
        setStatus(today);
        setRecords(list);
      })
      .catch((err: unknown) => fail(err, 'Puantaj bilgisi yüklenemedi.', setError));
  }, [token, month, fail]);

  useEffect(() => {
    load();
  }, [load]);

  async function onClock(kind: 'in' | 'out') {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      // Konum izni verilmezse kayıt konumsuz yapılır.
      const coords = await currentCoordinates();
      if (kind === 'in') {
        await clockIn(token, coords);
        setNotice('Giriş kaydedildi.');
      } else {
        await clockOut(token, coords);
        setNotice('Çıkış kaydedildi.');
      }
      load();
    } catch (err) {
      fail(err, 'Kayıt yapılamadı.', setError);
    } finally {
      setBusy(false);
    }
  }

  const open = status?.openRecord;
  const today = status?.todayRecord;
  const shift = status?.shift;

  return (
    <div className="row g-3">
      <div className="col-lg-4">
        <div className="card">
          <div className="card-body text-center">
            <h6 className="mb-1">Bugün</h6>
            <p className="text-body-secondary small mb-3">
              {shift
                ? `Vardiya: ${shift.name} (${shift.startTime}–${shift.endTime})`
                : 'Bugün için vardiya tanımlı değil'}
            </p>
            {!status && <p className="text-body-secondary mb-0">Yükleniyor…</p>}
            {status && open && (
              <p className="mb-3">
                <span className="badge text-bg-success me-1">Çalışıyorsunuz</span>
                Giriş: {formatTime(open.clockInAt)}
              </p>
            )}
            {status && !open && today && (
              <p className="mb-3 text-body-secondary">
                Bugünkü çalışma tamamlandı ({formatTime(today.clockInAt)} – {formatTime(today.clockOutAt)})
              </p>
            )}
            {status && !open && !today && <p className="mb-3 text-body-secondary">Henüz giriş yapmadınız.</p>}
            <div className="d-grid">
              {open ? (
                <button type="button" className="btn btn-danger" disabled={busy} onClick={() => onClock('out')}>
                  <i className="fa-solid fa-right-from-bracket me-1" aria-hidden="true" />
                  {busy ? 'Kaydediliyor…' : 'Çıkış yap'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !status || !!today}
                  onClick={() => onClock('in')}
                >
                  <i className="fa-solid fa-right-to-bracket me-1" aria-hidden="true" />
                  {busy ? 'Kaydediliyor…' : 'Giriş yap'}
                </button>
              )}
            </div>
            <p className="text-body-secondary small mt-3 mb-0">
              Tarayıcı konum izni verirseniz kaydınıza konumunuz da eklenir.
            </p>
            {error && <div className="alert alert-danger mt-3 mb-0 py-2" role="alert">{error}</div>}
            {notice && <div className="alert alert-success mt-3 mb-0 py-2" role="status">{notice}</div>}
          </div>
        </div>
      </div>
      <div className="col-lg-8">
        <div className="card">
          <div className="card-header border-0 pb-0">
            <div className="d-flex justify-content-between align-items-center">
              <h6 className="mb-0">Aylık kayıtlarım</h6>
              <input
                type="month"
                className="form-control form-control-sm w-auto"
                aria-label="Ay seçin"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </div>
          </div>
          <div className="card-body px-1 pt-2 pb-2">
            <RecordsTable records={records} showEmployee={false} />
          </div>
        </div>
      </div>
    </div>
  );
}

function RecordsTable({
  records,
  showEmployee,
  onEdit,
}: {
  records: AttendanceRecord[] | null;
  showEmployee: boolean;
  onEdit?: (record: AttendanceRecord) => void;
}) {
  if (!records) return <p className="text-body-secondary px-3 mb-0">Yükleniyor…</p>;
  const columns = (showEmployee ? 9 : 7) + (onEdit ? 1 : 0);
  return (
    <div className="table-responsive">
      <table className="table table-sm table-row-rounded align-middle mb-0">
        <thead className="table-light">
          <tr>
            <th>Tarih</th>
            {showEmployee && <th>Çalışan</th>}
            <th>Giriş</th>
            <th>Çıkış</th>
            <th>Çalışılan</th>
            <th>Geç kalma</th>
            <th>Fazla mesai</th>
            <th>Kaynak</th>
            {onEdit && <th />}
          </tr>
        </thead>
        <tbody>
          {records.length === 0 && (
            <tr>
              <td colSpan={columns} className="text-body-secondary">
                Bu ayda kayıt yok.
              </td>
            </tr>
          )}
          {records.map((r) => (
            <tr key={r.id} data-record={r.id}>
              <td className="text-nowrap">{formatDayLabel(r.workDate)}</td>
              {showEmployee && <td>{r.employeeName}</td>}
              <td>{formatTime(r.clockInAt)}</td>
              <td>{r.clockOutAt ? formatTime(r.clockOutAt) : <span className="badge text-bg-warning">Açık</span>}</td>
              <td>{formatMinutes(r.workedMinutes)}</td>
              <td>{r.lateMinutes > 0 ? `${r.lateMinutes} dk` : '—'}</td>
              <td>{r.overtimeMinutes > 0 ? `${r.overtimeMinutes} dk` : '—'}</td>
              <td>{r.source === 'hr' ? 'İK düzeltmesi' : 'Sistem'}</td>
              {onEdit && (
                <td className="text-end">
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => onEdit(r)}>
                    Düzenle
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ManagerView({ token, role }: { token: string; role: Role }) {
  const fail = useFailHandler();
  const [month, setMonth] = useState(currentMonth());
  const [employeeId, setEmployeeId] = useState('');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [summary, setSummary] = useState<PuantajRow[] | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);

  useEffect(() => {
    if (role === 'hr') {
      listEmployees(token)
        .then(setEmployees)
        .catch((err: unknown) => fail(err, 'Çalışanlar yüklenemedi.', setError));
    }
  }, [token, role, fail]);

  const load = useCallback(() => {
    const { from, to } = monthBounds(month);
    Promise.all([getPuantaj(token, month), listAttendance(token, from, to, employeeId || undefined)])
      .then(([rows, list]) => {
        setSummary(rows);
        setRecords(list);
      })
      .catch((err: unknown) => fail(err, 'Puantaj yüklenemedi.', setError));
  }, [token, month, employeeId, fail]);

  useEffect(() => {
    load();
  }, [load]);

  async function onCsv() {
    setError(null);
    try {
      await downloadPuantajCsv(token, month);
    } catch (err) {
      fail(err, 'CSV indirilemedi.', setError);
    }
  }

  const totals = (summary ?? []).reduce(
    (acc, r) => ({
      worked: acc.worked + r.workedMinutes,
      late: acc.late + r.lateMinutes,
      overtime: acc.overtime + r.overtimeMinutes,
      missing: acc.missing + r.missingDays,
    }),
    { worked: 0, late: 0, overtime: 0, missing: 0 },
  );

  return (
    <div className="d-grid gap-3">
      <div className="card">
        <div className="card-header border-0 pb-0">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <h6 className="mb-0">Aylık puantaj</h6>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <input
                type="month"
                className="form-control form-control-sm w-auto"
                aria-label="Ay seçin"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onCsv}>
                <i className="fa-solid fa-file-csv me-1" aria-hidden="true" /> CSV indir
              </button>
              {role === 'hr' && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowManual(true)}>
                  <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Manuel kayıt
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="card-body px-1 pt-2 pb-2">
          {!summary && <p className="text-body-secondary px-3 mb-0">Yükleniyor…</p>}
          {summary && (
            <div className="table-responsive">
              <table className="table table-sm table-row-rounded align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Çalışan</th>
                    <th>Çalışılan gün</th>
                    <th>Çalışılan süre</th>
                    <th>Geç kalma</th>
                    <th>Erken çıkış</th>
                    <th>Fazla mesai</th>
                    <th>Planlı gün</th>
                    <th>Eksik gün</th>
                    <th>Açık kayıt</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.length === 0 && (
                    <tr>
                      <td colSpan={9} className="text-body-secondary">Bu ay için kayıt yok.</td>
                    </tr>
                  )}
                  {summary.map((r) => (
                    <tr key={r.employeeId}>
                      <td>{r.employeeName}</td>
                      <td>{r.workDays}</td>
                      <td>{formatMinutes(r.workedMinutes)}</td>
                      <td>{r.lateMinutes ? `${r.lateMinutes} dk` : '—'}</td>
                      <td>{r.earlyLeaveMinutes ? `${r.earlyLeaveMinutes} dk` : '—'}</td>
                      <td>{r.overtimeMinutes ? `${r.overtimeMinutes} dk` : '—'}</td>
                      <td>{r.scheduledDays}</td>
                      <td>{r.missingDays > 0 ? <span className="badge text-bg-danger">{r.missingDays}</span> : '—'}</td>
                      <td>{r.openRecords > 0 ? <span className="badge text-bg-warning">{r.openRecords}</span> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                {summary.length > 0 && (
                  <tfoot>
                    <tr className="fw-semibold">
                      <td>Toplam</td>
                      <td />
                      <td>{formatMinutes(totals.worked)}</td>
                      <td>{totals.late ? `${totals.late} dk` : '—'}</td>
                      <td />
                      <td>{totals.overtime ? `${totals.overtime} dk` : '—'}</td>
                      <td />
                      <td>{totals.missing || '—'}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
          <p className="text-body-secondary small px-3 mt-2 mb-0">
            Eksik gün: vardiyası planlanmış ama giriş kaydı olmayan geçmiş günler. Geç kalma ve fazla mesai yalnızca vardiyası olan günlerde hesaplanır.
          </p>
          {error && <div className="alert alert-danger mx-3 mt-2 mb-0 py-2" role="alert">{error}</div>}
          {notice && <div className="alert alert-success mx-3 mt-2 mb-0 py-2" role="status">{notice}</div>}
        </div>
      </div>

      <div className="card">
        <div className="card-header border-0 pb-0">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <h6 className="mb-0">Günlük kayıtlar</h6>
            {role === 'hr' && employees.length > 0 && (
              <select
                className="form-select form-select-sm w-auto"
                aria-label="Çalışana göre filtrele"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
              >
                <option value="">Tüm çalışanlar</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className="card-body px-1 pt-2 pb-2">
          <RecordsTable records={records} showEmployee onEdit={role === 'hr' ? setEditing : undefined} />
        </div>
      </div>

      {role === 'hr' && (
        <Modal open={showManual} title="Manuel puantaj kaydı" onClose={() => setShowManual(false)} size="md">
          <AttendanceForm
            token={token}
            employees={employees}
            onDone={(message) => {
              setShowManual(false);
              setNotice(message);
              load();
            }}
          />
        </Modal>
      )}
      {role === 'hr' && (
        <Modal open={editing !== null} title="Kaydı düzelt" onClose={() => setEditing(null)} size="md">
          {editing && (
            <AttendanceForm
              key={editing.id}
              token={token}
              employees={employees}
              existing={editing}
              onDone={(message) => {
                setEditing(null);
                setNotice(message);
                load();
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}

// Yeni manuel kayıt veya mevcut kaydın düzeltmesi. Düzeltmede not zorunludur.
function AttendanceForm({
  token,
  employees,
  existing,
  onDone,
}: {
  token: string;
  employees: Employee[];
  existing?: AttendanceRecord;
  onDone: (message: string) => void;
}) {
  const [employeeId, setEmployeeId] = useState(existing?.employeeId ?? '');
  const [workDate, setWorkDate] = useState(existing?.workDate ?? '');
  const [clockInAt, setClockInAt] = useState(isoToLocalInput(existing?.clockInAt ?? null));
  const [clockOutAt, setClockOutAt] = useState(isoToLocalInput(existing?.clockOutAt ?? null));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!clockInAt) return setError('Giriş saati zorunlu.');
    if (note.trim().length < 3) return setError('Not en az 3 karakter olmalı.');
    setSaving(true);
    try {
      if (existing) {
        await updateAttendance(token, existing.id, {
          clockInAt: localInputToIso(clockInAt),
          clockOutAt: clockOutAt ? localInputToIso(clockOutAt) : null,
          note: note.trim(),
        });
        onDone(`${existing.employeeName} kaydı güncellendi.`);
      } else {
        if (!employeeId || !workDate) return setError('Çalışan ve tarih seçin.');
        const created = await createManualAttendance(token, {
          employeeId,
          workDate,
          clockInAt: localInputToIso(clockInAt),
          clockOutAt: clockOutAt ? localInputToIso(clockOutAt) : null,
          note: note.trim(),
        });
        onDone(`${created.employeeName} için kayıt eklendi.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Kayıt kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="d-grid gap-3">
      {!existing && (
        <>
          <div>
            <label htmlFor="att-employee" className="form-label">Çalışan</label>
            <select id="att-employee" className="form-select" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} disabled={saving}>
              <option value="">Seçiniz</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.fullName}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="att-date" className="form-label">Çalışma günü</label>
            <input id="att-date" type="date" className="form-control" value={workDate} onChange={(e) => setWorkDate(e.target.value)} disabled={saving} />
          </div>
        </>
      )}
      {existing && (
        <p className="mb-0 text-body-secondary small">
          {existing.employeeName} · {formatDayLabel(existing.workDate)}
        </p>
      )}
      <div>
        <label htmlFor="att-in" className="form-label">Giriş saati</label>
        <input id="att-in" type="datetime-local" className="form-control" value={clockInAt} onChange={(e) => setClockInAt(e.target.value)} disabled={saving} />
      </div>
      <div>
        <label htmlFor="att-out" className="form-label">Çıkış saati (boş bırakılabilir)</label>
        <input id="att-out" type="datetime-local" className="form-control" value={clockOutAt} onChange={(e) => setClockOutAt(e.target.value)} disabled={saving} />
      </div>
      <div>
        <label htmlFor="att-note" className="form-label">Not (zorunlu)</label>
        <input id="att-note" className="form-control" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} disabled={saving} placeholder="Ör. telefon bozuldu, kağıt puantaj" />
      </div>
      {error && <div className="alert alert-danger py-2 mb-0" role="alert">{error}</div>}
      <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
    </form>
  );
}
