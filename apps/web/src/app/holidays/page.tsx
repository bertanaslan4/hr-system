'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/app-shell';
import { Modal } from '../../components/modal';
import { ApiError } from '../../lib/api';
import { createHoliday, listHolidays, type Holiday } from '../../lib/holidays';
import { clearSession } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

// İK'nın resmi tatilleri listelediği ve eklediği ekran. Aynı tarihe ikinci tatil eklenemez.
export default function HolidaysPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;

  const [holidays, setHolidays] = useState<Holiday[] | null>(null);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    listHolidays(token)
      .then(setHolidays)
      .catch((err: unknown) => handle(err, 'Tatiller yüklenemedi.'));
  }, [token, handle]);

  useEffect(() => {
    load();
  }, [load]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setError(null);
    setNotice(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError('Geçerli bir tarih seçin.');
    if (name.trim().length === 0) return setError('Tatil adı zorunlu.');
    setSaving(true);
    try {
      await createHoliday(token, { date, name: name.trim() });
      setNotice(`${name.trim()} eklendi.`);
      setShowAdd(false);
      setDate('');
      setName('');
      load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError('Bu tarihte zaten bir tatil tanımlı.');
      } else {
        handle(err, 'Tatil eklenemedi.');
      }
    } finally {
      setSaving(false);
    }
  }

  const [showAdd, setShowAdd] = useState(false);
  const years = Array.from(new Set((holidays ?? []).map((h) => h.date.slice(0, 4)))).sort();

  return (
    <AppShell role={session?.user.role ?? 'hr'} active="holidays" breadcrumb="Resmi tatiller" onLogout={signOut}>
      <div className="row g-3">
        <div className="col-lg-8">
          <div className="card">
            <div className="card-header border-0 pb-0">
              <div className="d-flex justify-content-between align-items-center">
                <h6 className="mb-0">Resmi tatiller</h6>
                {session?.user.role === 'hr' && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}>
                    <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Tatil ekle
                  </button>
                )}
              </div>
            </div>
            <div className="card-body px-1 pt-2 pb-2">
              {holidays === null && !error && <p className="text-body-secondary px-3 mb-0">Yükleniyor…</p>}
              {holidays && (
                <div className="table-responsive">
                  <table className="table table-sm table-row-rounded align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Tarih</th>
                        <th>Tatil</th>
                      </tr>
                    </thead>
                    <tbody>
                      {holidays.length === 0 && (
                        <tr>
                          <td colSpan={2} className="text-body-secondary">Henüz tatil tanımlı değil.</td>
                        </tr>
                      )}
                      {holidays.map((h) => (
                        <tr key={h.id}>
                          <td className="text-nowrap">{h.date}</td>
                          <td>{h.name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {years.length > 0 && (
                <p className="text-body-secondary small px-3 mt-2 mb-0">Kayıtlı yıllar: {years.join(', ')}</p>
              )}
            </div>
          </div>
        </div>
        {session?.user.role === 'hr' && (
          <Modal open={showAdd} title="Resmi tatil ekle" onClose={() => setShowAdd(false)} size="md">
                <form onSubmit={onSubmit} noValidate className="d-grid gap-3">
                  <div>
                    <label htmlFor="hol-date" className="form-label">Tarih</label>
                    <input id="hol-date" type="date" className="form-control" value={date} onChange={(e) => setDate(e.target.value)} disabled={saving} />
                  </div>
                  <div>
                    <label htmlFor="hol-name" className="form-label">Tatil adı</label>
                    <input id="hol-name" className="form-control" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} disabled={saving} placeholder="Ramazan Bayramı 1. gün" />
                  </div>
                  {error && <div className="alert alert-danger py-2 mb-0" role="alert">{error}</div>}
                  {notice && <div className="alert alert-success py-2 mb-0" role="status">{notice}</div>}
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Ekleniyor…' : 'Ekle'}</button>
                </form>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
