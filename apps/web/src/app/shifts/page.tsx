'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppShell } from '../../components/app-shell';
import { Modal } from '../../components/modal';
import { listEmployees, type Employee } from '../../lib/employees';
import {
  createShiftTemplate,
  formatTime,
  listShiftAssignments,
  listShiftTemplates,
  setShiftAssignment,
  startOfWeek,
  toIsoDate,
  weekDays,
  type ShiftAssignment,
  type ShiftTemplate,
} from '../../lib/shifts';
import { ApiError } from '../../lib/api';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';
import { useRouter } from 'next/navigation';
import { clearSession } from '../../lib/session';

const dayFormat = new Intl.DateTimeFormat('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

export default function ShiftsPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;
  const isHr = session?.user.role === 'hr';

  const [monday, setMonday] = useState<Date | null>(null);
  // Hafta tarihi yalnızca istemcide hesaplanır (sunucu ön işlemede yanlış tarih üretmesin).
  useEffect(() => {
    setMonday(startOfWeek(new Date()));
  }, []);
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [assignments, setAssignments] = useState<ShiftAssignment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const days = useMemo(() => (monday ? weekDays(monday) : []), [monday]);
  const from = days[0] ? toIsoDate(days[0]) : '';
  const to = days[6] ? toIsoDate(days[6]) : '';

  // Oturum süresi dolduysa giriş ekranına dön.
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
    if (!token || !from) return;
    let cancelled = false;
    setError(null);
    Promise.all([
      listEmployees(token),
      listShiftTemplates(token),
      listShiftAssignments(token, from, to),
    ])
      .then(([emps, tpls, asg]) => {
        if (cancelled) return;
        setEmployees(emps);
        setTemplates(tpls);
        setAssignments(asg);
      })
      .catch((err: unknown) => {
        if (!cancelled) handle(err, 'Vardiyalar yüklenemedi.');
      });
    return () => {
      cancelled = true;
    };
  }, [token, from, to, reloadKey, handle]);

  const byCell = useMemo(() => {
    const map = new Map<string, ShiftAssignment>();
    for (const a of assignments ?? []) map.set(`${a.employeeId}|${a.workDate}`, a);
    return map;
  }, [assignments]);

  async function assign(employeeId: string, workDate: string, templateId: string | null) {
    if (!token) return;
    const key = `${employeeId}|${workDate}`;
    setBusyKey(key);
    setError(null);
    try {
      await setShiftAssignment(token, { employeeId, workDate, templateId });
      setReloadKey((k) => k + 1);
    } catch (err) {
      handle(err, 'Vardiya kaydedilemedi.');
    } finally {
      setBusyKey(null);
    }
  }

  function shiftWeek(offset: number) {
    setMonday((m) => (m ? new Date(m.getFullYear(), m.getMonth(), m.getDate() + offset * 7) : m));
  }

  if (!session) return null;

  return (
    <AppShell role={session.user.role} active="shifts" breadcrumb="Vardiya" onLogout={signOut}>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
        <div className="d-flex align-items-center gap-2">
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => shiftWeek(-1)} aria-label="Önceki hafta">
            <i className="fa-solid fa-chevron-left" aria-hidden="true" />
          </button>
          <span className="fw-semibold">
            {days.length === 7 ? `${dayFormat.format(days[0])} – ${dayFormat.format(days[6])}` : '…'}
          </span>
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => shiftWeek(1)} aria-label="Sonraki hafta">
            <i className="fa-solid fa-chevron-right" aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-link btn-sm" onClick={() => setMonday(startOfWeek(new Date()))}>
            Bu hafta
          </button>
        </div>
        <span className="small text-body-secondary">
          {isHr ? 'Hücreden vardiya seçerek atayın.' : 'Yalnızca İK vardiya atayabilir.'}
        </span>
      </div>

      {error && (
        <div className="alert alert-danger py-2" role="alert">
          {error}
        </div>
      )}

      <div className="card mb-4">
        {employees === null || assignments === null ? (
          <div className="card-body text-body-secondary">Yükleniyor…</div>
        ) : employees.length === 0 ? (
          <div className="card-body text-body-secondary">Gösterilecek çalışan yok.</div>
        ) : (
          <div className="card-body px-1 pt-2 pb-2"><div className="table-responsive">
            <table className="table table-sm table-row-rounded align-middle">
              <thead className="table-light">
                <tr>
                  <th scope="col" className="ps-3">
                    Çalışan
                  </th>
                  {days.map((d) => (
                    <th key={toIsoDate(d)} scope="col" className="text-center">
                      {dayFormat.format(d)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="ps-3 fw-semibold text-nowrap">{e.fullName}</td>
                    {days.map((d) => {
                      const iso = toIsoDate(d);
                      const key = `${e.id}|${iso}`;
                      const cell = byCell.get(key);
                      const busy = busyKey === key;
                      return (
                        <td key={iso} className="text-center">
                          {isHr ? (
                            <select
                              className="form-select form-select-sm"
                              aria-label={`${e.fullName}, ${dayFormat.format(d)}`}
                              value={cell?.templateId ?? ''}
                              disabled={busy}
                              onChange={(ev) => assign(e.id, iso, ev.target.value || null)}
                            >
                              <option value="">—</option>
                              {templates.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name} ({formatTime(t.startTime)}–{formatTime(t.endTime)})
                                </option>
                              ))}
                            </select>
                          ) : cell ? (
                            <span className="badge bg-primary-subtle text-primary-emphasis">
                              {cell.templateName} · {formatTime(cell.startTime)}–{formatTime(cell.endTime)}
                            </span>
                          ) : (
                            <span className="text-body-secondary">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        )}
      </div>

      <TemplatePanel token={token} canManage={!!isHr} templates={templates} onCreated={() => setReloadKey((k) => k + 1)} onError={(err) => handle(err, 'Şablon kaydedilemedi.')} />
    </AppShell>
  );
}

type TemplatePanelProps = {
  token: string | undefined;
  canManage: boolean;
  templates: ShiftTemplate[];
  onCreated: () => void;
  onError: (err: unknown) => void;
};

function TemplatePanel({ token, canManage, templates, onCreated, onError }: TemplatePanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:00');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!name.trim()) return setFormError('Şablon adı zorunlu.');
    if (!timeRe.test(startTime) || !timeRe.test(endTime)) return setFormError('Saatler HH:MM biçiminde olmalı.');
    if (startTime === endTime) return setFormError('Başlangıç ve bitiş aynı olamaz.');
    if (!token) return;

    setSaving(true);
    try {
      await createShiftTemplate(token, { name: name.trim(), startTime, endTime });
      setName('');
      setShowAdd(false);
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setFormError('Bu adda bir şablon zaten var.');
      else onError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header bg-transparent d-flex justify-content-between align-items-center">
        <h6 className="mb-0">Vardiya şablonları</h6>
        {canManage && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}>
            <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Şablon ekle
          </button>
        )}
      </div>
      <div className="card-body">
        <div className="d-flex flex-wrap gap-2 mb-3">
          {templates.length === 0 && <span className="text-body-secondary">Henüz şablon yok.</span>}
          {templates.map((t) => (
            <span key={t.id} className="badge rounded-pill bg-primary-subtle text-primary-emphasis fs-6 fw-normal">
              {t.name} · {formatTime(t.startTime)}–{formatTime(t.endTime)}
            </span>
          ))}
        </div>

        {canManage && (
          <Modal open={showAdd} title="Vardiya şablonu ekle" onClose={() => setShowAdd(false)} size="md">
          <form onSubmit={onSubmit} noValidate className="row g-2 align-items-end">
            <div className="col-md-4">
              <label htmlFor="tpl-name" className="form-label small fw-semibold">
                Ad
              </label>
              <input id="tpl-name" className="form-control" value={name} onChange={(e) => setName(e.target.value)} placeholder="Gündüz, Gece…" />
            </div>
            <div className="col-md-2">
              <label htmlFor="tpl-start" className="form-label small fw-semibold">
                Başlangıç
              </label>
              <input id="tpl-start" type="time" className="form-control" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div className="col-md-2">
              <label htmlFor="tpl-end" className="form-label small fw-semibold">
                Bitiş
              </label>
              <input id="tpl-end" type="time" className="form-control" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </div>
            <div className="col-md-2">
              <button type="submit" disabled={saving} className="btn btn-primary w-100">
                Şablon ekle
              </button>
            </div>
            {formError && (
              <div className="col-12">
                <div className="alert alert-danger py-2 mb-0 small" role="alert">
                  {formError}
                </div>
              </div>
            )}
          </form>
          </Modal>
        )}
      </div>
    </div>
  );
}
