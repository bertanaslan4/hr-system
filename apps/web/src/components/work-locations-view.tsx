'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { listEmployees, type Employee } from '../lib/employees';
import { clearSession } from '../lib/session';
import {
  assignWorkLocation,
  createWorkLocation,
  deleteWorkLocation,
  listWorkLocations,
  type NewWorkLocation,
  type WorkLocation,
} from '../lib/work-locations';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../lib/use-session';
import { AppShell } from './app-shell';
import { Modal } from './modal';

// İK'nın saha/ofis konumlarını tanımladığı ve çalışanları konuma atadığı ekran.
export function WorkLocationsView() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;

  const [locations, setLocations] = useState<WorkLocation[] | null>(null);
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showNew, setShowNew] = useState(false);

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
      const [locs, emps] = await Promise.all([listWorkLocations(token), listEmployees(token)]);
      setLocations(locs);
      setEmployees(emps.filter((e) => e.status === 'active'));
    } catch (err) {
      handle(err, 'Konumlar yüklenemedi.');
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

  function removeLocation(id: string, name: string) {
    if (!token) return;
    const assigned = employees?.filter((e) => e.workLocationId === id).length ?? 0;
    const note = assigned > 0 ? `\n\nBu konuma atanmış ${assigned} çalışanın ataması kaldırılacak; bu çalışanlar konum kontrolü olmadan giriş-çıkış yapabilir.` : '';
    if (!window.confirm(`"${name}" konumu silinsin mi?${note}`)) return;
    void run(() => deleteWorkLocation(token, id), `"${name}" silindi.`, 'Konum silinemedi.');
  }

  const nameOf = (id: string | null) => locations?.find((l) => l.id === id)?.name ?? 'Atanmamış';

  return (
    <AppShell role="hr" active="work-locations" breadcrumb="Konumlar" onLogout={signOut}>
      {notice && <div className="alert alert-success py-2" role="status">{notice}</div>}
      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

      <div className="card mb-4">
        <div className="card-header border-0 pb-0 d-flex justify-content-between align-items-center">
          <h6 className="mb-0">Konumlar</h6>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNew(true)} disabled={busy || !token}>
            <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Konum ekle
          </button>
        </div>
        <div className="card-body px-1 pt-2 pb-2">
          <div className="table-responsive">
            <table className="table table-sm align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th>Ad</th>
                  <th>Enlem, boylam</th>
                  <th>Yarıçap</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {locations === null && <tr><td colSpan={4} className="text-body-secondary">Yükleniyor…</td></tr>}
                {locations?.length === 0 && <tr><td colSpan={4} className="text-body-secondary">Henüz konum tanımlanmadı.</td></tr>}
                {locations?.map((l) => (
                  <tr key={l.id}>
                    <td>{l.name}</td>
                    <td className="small">{l.latitude.toFixed(5)}, {l.longitude.toFixed(5)}</td>
                    <td>{l.radiusMeters} m</td>
                    <td className="text-end">
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeLocation(l.id, l.name)} disabled={busy}>
                        Sil
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header border-0 pb-0">
          <h6 className="mb-0">Çalışan konumları</h6>
          <div className="small text-body-secondary">Atanmış çalışan, yalnızca konumunun yarıçapı içinden giriş-çıkış yapabilir.</div>
        </div>
        <div className="card-body px-1 pt-2 pb-2">
          <div className="table-responsive">
            <table className="table table-sm align-middle mb-0">
              <thead className="table-light">
                <tr>
                  <th>Çalışan</th>
                  <th>Konum</th>
                </tr>
              </thead>
              <tbody>
                {employees === null && <tr><td colSpan={2} className="text-body-secondary">Yükleniyor…</td></tr>}
                {employees?.map((e) => (
                  <tr key={e.id}>
                    <td>{e.fullName}</td>
                    <td>
                      <select
                        className="form-select form-select-sm"
                        style={{ maxWidth: 280 }}
                        aria-label={`${e.fullName} konumu`}
                        value={e.workLocationId ?? ''}
                        disabled={busy || !locations}
                        onChange={(ev) =>
                          run(
                            () => assignWorkLocation(token!, e.id, ev.target.value || null),
                            `${e.fullName} için konum güncellendi (${nameOf(ev.target.value || null)}).`,
                            'Konum atanamadı.',
                          )
                        }
                      >
                        <option value="">Atanmamış (kontrol yok)</option>
                        {locations?.map((l) => (
                          <option key={l.id} value={l.id}>{l.name}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Modal open={showNew} title="Yeni konum" onClose={() => setShowNew(false)} size="md">
        <NewLocationForm
          busy={busy}
          onSubmit={async (body) => {
            const ok = await run(() => createWorkLocation(token!, body), 'Konum eklendi.', 'Konum eklenemedi.');
            if (ok) setShowNew(false);
          }}
        />
      </Modal>
    </AppShell>
  );
}

function NewLocationForm({ busy, onSubmit }: { busy: boolean; onSubmit: (body: NewWorkLocation) => Promise<void> }) {
  const [name, setName] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radius, setRadius] = useState('150');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const lat = Number(latitude.replace(',', '.'));
    const lng = Number(longitude.replace(',', '.'));
    const r = Number(radius);
    if (!name.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setLocalError('Ad, enlem ve boylam gerekli.');
      return;
    }
    if (!Number.isInteger(r) || r < 20 || r > 5000) {
      setLocalError('Yarıçap 20 ile 5000 metre arasında olmalı.');
      return;
    }
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSubmit({ name: name.trim(), latitude: lat, longitude: lng, radiusMeters: r });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Konum eklenemedi.');
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = busy || submitting;
  return (
    <form onSubmit={submit} noValidate className="row g-3">
      <div className="col-12">
        <label className="form-label" htmlFor="wl-name">Ad</label>
        <input id="wl-name" className="form-control" value={name} onChange={(e) => setName(e.target.value)} disabled={disabled} placeholder="Örn. Merkez ofis" />
      </div>
      <div className="col-6">
        <label className="form-label" htmlFor="wl-lat">Enlem</label>
        <input id="wl-lat" className="form-control" inputMode="decimal" value={latitude} onChange={(e) => setLatitude(e.target.value)} disabled={disabled} placeholder="41.0082" />
      </div>
      <div className="col-6">
        <label className="form-label" htmlFor="wl-lng">Boylam</label>
        <input id="wl-lng" className="form-control" inputMode="decimal" value={longitude} onChange={(e) => setLongitude(e.target.value)} disabled={disabled} placeholder="28.9784" />
      </div>
      <div className="col-12">
        <label className="form-label" htmlFor="wl-radius">Yarıçap (metre)</label>
        <input id="wl-radius" className="form-control" inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value)} disabled={disabled} />
        <div className="form-text">Koordinatı haritadan (Google Maps’te sağ tık) alabilirsiniz.</div>
      </div>
      <div className="col-12 d-flex justify-content-end">
        <button type="submit" className="btn btn-primary" disabled={disabled}>Ekle</button>
      </div>
      {localError && <div className="col-12"><div className="alert alert-danger py-2 mb-0" role="alert">{localError}</div></div>}
    </form>
  );
}
