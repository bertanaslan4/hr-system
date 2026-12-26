'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '../../components/app-shell';
import { AuthImage } from '../../components/auth-image';
import { FileDropzone } from '../../components/file-dropzone';
import { Modal } from '../../components/modal';
import { MAX_PHOTO_MB, PHOTO_TYPES, assetPhotoPath, uploadAssetPhoto } from '../../lib/photos';
import {
  assetCategories,
  assignAsset,
  createAsset,
  formatDateTime,
  listAssets,
  listMyAssets,
  returnAsset,
  type Asset,
  type MyAssignment,
} from '../../lib/assets';
import { ApiError } from '../../lib/api';
import { listEmployees, type Employee } from '../../lib/employees';
import { clearSession } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

export default function AssetsPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;
  const role = session?.user.role;
  const isHr = role === 'hr';

  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [mine, setMine] = useState<MyAssignment[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [photoAsset, setPhotoAsset] = useState<Asset | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickedEmployee, setPickedEmployee] = useState<Record<string, string>>({});
  const [refreshKey, setRefreshKey] = useState(0);

  // Oturum süresi dolduysa giriş ekranına dön.
  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setMessage({ type: 'danger', text: errorMessage(err, fallback) });
    },
    [router],
  );

  useEffect(() => {
    if (!token || !role) return;
    let cancelled = false;
    setLoadError(null);

    const tasks: Promise<unknown>[] = [];
    if (role === 'hr' || role === 'boss') {
      tasks.push(
        listAssets(token).then((list) => {
          if (!cancelled) setAssets(list);
        }),
      );
    }
    if (role === 'employee' || role === 'hr') {
      tasks.push(
        listMyAssets(token).then((list) => {
          if (!cancelled) setMine(list);
        }),
      );
    }
    if (role === 'hr') {
      tasks.push(
        listEmployees(token).then((list) => {
          if (!cancelled) setEmployees(list.filter((e) => e.status === 'active'));
        }),
      );
    }

    Promise.all(tasks).catch((err: unknown) => {
      if (cancelled) return;
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setLoadError(errorMessage(err, 'Zimmet bilgileri yüklenemedi.'));
    });
    return () => {
      cancelled = true;
    };
  }, [token, role, refreshKey, router]);

  async function onAssign(asset: Asset) {
    if (!token) return;
    const employeeId = pickedEmployee[asset.id];
    if (!employeeId) return setMessage({ type: 'danger', text: 'Önce bir çalışan seçin.' });
    setBusyId(asset.id);
    setMessage(null);
    try {
      await assignAsset(token, asset.id, { employeeId });
      setPickedEmployee((m) => ({ ...m, [asset.id]: '' }));
      setMessage({ type: 'success', text: `${asset.name} zimmetlendi. Çalışana bildirim gönderildi.` });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      handleError(err, 'Zimmet atanamadı.');
    } finally {
      setBusyId(null);
    }
  }

  async function onReturn(asset: Asset) {
    if (!token) return;
    if (!window.confirm(`"${asset.name}" iade alındı olarak kaydedilsin mi?`)) return;
    setBusyId(asset.id);
    setMessage(null);
    try {
      await returnAsset(token, asset.id, {});
      setMessage({ type: 'success', text: `${asset.name} iade alındı.` });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      handleError(err, 'İade kaydedilemedi.');
    } finally {
      setBusyId(null);
    }
  }

  if (!session) return null;

  return (
    <AppShell role={session.user.role} active="assets" breadcrumb="Zimmet" onLogout={signOut}>
      {message && (
        <div className={`alert alert-${message.type} d-flex justify-content-between align-items-center`} role="alert">
          <span>{message.text}</span>
          <button type="button" className="btn-close" aria-label="Kapat" onClick={() => setMessage(null)} />
        </div>
      )}

      {loadError && (
        <div className="card mb-3">
          <div className="card-body d-flex align-items-center justify-content-between gap-3">
            <span className="text-danger">{loadError}</span>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setRefreshKey((k) => k + 1)}>
              Tekrar dene
            </button>
          </div>
        </div>
      )}

      <Modal open={isHr && showForm} title="Yeni varlık" onClose={() => setShowForm(false)}>
      {isHr && token && showForm && (
        <CreateAssetForm
          token={token}
          onCancel={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false);
            setMessage({ type: 'success', text: 'Varlık envantere eklendi.' });
            setRefreshKey((k) => k + 1);
          }}
          onError={(err) => handleError(err, 'Varlık eklenemedi.')}
        />
      )}
      </Modal>

      <Modal open={photoAsset !== null} title={`${photoAsset?.name ?? ''} · fotoğraf`} onClose={() => setPhotoAsset(null)} size="md">
        {photoAsset && token && (
          <AssetPhotoForm
            token={token}
            asset={photoAsset}
            onDone={() => {
              setPhotoAsset(null);
              setMessage({ type: 'success', text: 'Fotoğraf kaydedildi.' });
              setRefreshKey((k) => k + 1);
            }}
            onError={(err) => handleError(err, 'Fotoğraf yüklenemedi.')}
          />
        )}
      </Modal>

      {(role === 'hr' || role === 'boss') && (
        <div className="card mb-3">
          <div className="card-header border-0 d-flex align-items-center justify-content-between">
            <h6 className="mb-0">Şirket envanteri</h6>
            {isHr && !showForm && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>
                <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Varlık ekle
              </button>
            )}
          </div>
          {assets === null && !loadError && <div className="card-body text-body-secondary">Yükleniyor…</div>}
          {assets !== null && assets.length === 0 && <div className="card-body text-body-secondary">Henüz envanterde varlık yok.</div>}
          {assets !== null && assets.length > 0 && (
            <div className="card-body px-1 pt-2 pb-2">
              <div className="table-responsive">
                <table className="table table-sm align-middle">
                  <thead className="table-light">
                    <tr>
                      <th scope="col">Fotoğraf</th>
                      <th scope="col">Varlık</th>
                      <th scope="col">Kategori</th>
                      <th scope="col">Seri no</th>
                      <th scope="col">Zimmetli</th>
                      {isHr && <th scope="col">İşlem</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {assets.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <button
                            type="button"
                            className="btn p-0 border-0 bg-transparent"
                            title={isHr ? (a.hasPhoto ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle') : a.name}
                            disabled={!isHr}
                            onClick={() => setPhotoAsset(a)}
                          >
                            <span
                              className="d-inline-flex align-items-center justify-content-center overflow-hidden rounded-3 bg-secondary-subtle text-secondary"
                              style={{ width: 48, height: 48 }}
                            >
                              {token && a.hasPhoto ? (
                                <AuthImage token={token} path={assetPhotoPath(a.id)} alt={a.name} className="w-100 h-100 object-fit-cover" version={refreshKey} fallback="" />
                              ) : (
                                <i className="fa-solid fa-camera" aria-hidden="true" />
                              )}
                            </span>
                          </button>
                        </td>
                        <td>
                          <div className="fw-semibold">{a.name}</div>
                          {a.notes && <div className="small text-body-secondary">{a.notes}</div>}
                        </td>
                        <td>{a.category}</td>
                        <td>{a.serialNumber ?? '—'}</td>
                        <td>
                          {a.holder ? (
                            <>
                              <div>{a.holder.fullName}</div>
                              <div className="small text-body-secondary">{formatDateTime(a.holder.assignedAt)} tarihinden beri</div>
                            </>
                          ) : (
                            <span className="badge rounded-pill bg-success-subtle text-success-emphasis">Boşta</span>
                          )}
                        </td>
                        {isHr && (
                          <td style={{ minWidth: 280 }}>
                            {a.holder ? (
                              <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busyId === a.id} onClick={() => onReturn(a)}>
                                İade al
                              </button>
                            ) : (
                              <div className="d-flex gap-2">
                                <select
                                  className="form-select form-select-sm"
                                  aria-label={`${a.name} için çalışan seç`}
                                  value={pickedEmployee[a.id] ?? ''}
                                  onChange={(e) => setPickedEmployee((m) => ({ ...m, [a.id]: e.target.value }))}
                                >
                                  <option value="">Çalışan seçin</option>
                                  {employees.map((e) => (
                                    <option key={e.id} value={e.id}>{e.fullName}</option>
                                  ))}
                                </select>
                                <button type="button" className="btn btn-primary btn-sm text-nowrap" disabled={busyId === a.id} onClick={() => onAssign(a)}>
                                  Zimmet ver
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {(role === 'employee' || role === 'hr') && (
        <div className="card">
          <div className="card-header border-0">
            <h6 className="mb-0">Zimmetlerim</h6>
          </div>
          {mine === null && !loadError && <div className="card-body text-body-secondary">Yükleniyor…</div>}
          {mine !== null && mine.length === 0 && <div className="card-body text-body-secondary">Üzerinize zimmetli bir şey yok.</div>}
          {mine !== null && mine.length > 0 && (
            <div className="card-body px-1 pt-2 pb-2">
              <div className="table-responsive">
                <table className="table table-sm align-middle">
                  <thead className="table-light">
                    <tr>
                      <th scope="col">Varlık</th>
                      <th scope="col">Kategori</th>
                      <th scope="col">Seri no</th>
                      <th scope="col">Zimmet tarihi</th>
                      <th scope="col">Durum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mine.map((m) => (
                      <tr key={m.assignmentId}>
                        <td className="fw-semibold">{m.assetName}</td>
                        <td>{m.category}</td>
                        <td>{m.serialNumber ?? '—'}</td>
                        <td>{formatDateTime(m.assignedAt)}</td>
                        <td>
                          {m.returnedAt ? (
                            <span className="badge rounded-pill bg-secondary-subtle text-secondary-emphasis">
                              İade edildi · {formatDateTime(m.returnedAt)}
                            </span>
                          ) : (
                            <span className="badge rounded-pill bg-primary-subtle text-primary-emphasis">Üzerimde</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}

function CreateAssetForm({
  token,
  onCreated,
  onCancel,
  onError,
}: {
  token: string;
  onCreated: () => void;
  onCancel: () => void;
  onError: (err: unknown) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState(assetCategories[0]);
  const [serialNumber, setSerialNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<File | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Varlık adı en az 2 karakter olmalı.');
    setSaving(true);
    try {
      const created = await createAsset(token, {
        name: name.trim(),
        category,
        serialNumber: serialNumber.trim() || null,
        notes: notes.trim() || null,
      });
      onCreated();
      if (photo) {
        try {
          await uploadAssetPhoto(token, created.id, photo);
        } catch {
          onError(new ApiError('Varlık eklendi, ancak fotoğraf yüklenemedi. Envanterden tekrar deneyebilirsiniz.', 0));
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Varlık eklenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card mb-3">
      <div className="card-header border-0">
        <h6 className="mb-0">Yeni varlık</h6>
      </div>
      <div className="card-body">
        <div className="row g-3">
          <div className="col-md-4">
            <label className="form-label" htmlFor="assetName">Ad</label>
            <input id="assetName" className="form-control" maxLength={120} placeholder="Örn. Dell Latitude 5440" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="col-md-3">
            <label className="form-label" htmlFor="assetCategory">Kategori</label>
            <select id="assetCategory" className="form-select" value={category} onChange={(e) => setCategory(e.target.value)}>
              {assetCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="col-md-3">
            <label className="form-label" htmlFor="assetSerial">Seri no</label>
            <input id="assetSerial" className="form-control" maxLength={100} value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
          </div>
          <div className="col-md-2 d-flex align-items-end">
            <span className="small text-body-secondary">Girişten sonra zimmet verebilirsiniz.</span>
          </div>
          <div className="col-12">
            <label className="form-label" htmlFor="assetNotes">Not</label>
            <input id="assetNotes" className="form-control" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <div className="mt-3">
          <label className="form-label">Fotoğraf (isteğe bağlı)</label>
          <FileDropzone accept={PHOTO_TYPES} maxMb={MAX_PHOTO_MB} onFile={setPhoto} message="Fotoğrafı buraya sürükleyin veya seçmek için tıklayın" />
        </div>
        {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
        <div className="d-flex justify-content-end gap-2 mt-3">
          <button type="button" className="btn btn-outline-secondary" onClick={onCancel}>Vazgeç</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Kaydediliyor…' : 'Ekle'}</button>
        </div>
      </div>
    </form>
  );
}

// Mevcut varlığa fotoğraf yükleme (Dropzone).
function AssetPhotoForm({
  token,
  asset,
  onDone,
  onError,
}: {
  token: string;
  asset: Asset;
  onDone: () => void;
  onError: (err: unknown) => void;
}) {
  const [file, setFile] = useState<File | undefined>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSave() {
    if (!file) return setError('Önce bir fotoğraf seçin.');
    setError(null);
    setSaving(true);
    try {
      await uploadAssetPhoto(token, asset.id, file);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Fotoğraf yüklenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <FileDropzone accept={PHOTO_TYPES} maxMb={MAX_PHOTO_MB} onFile={setFile} message="Fotoğrafı buraya sürükleyin veya seçmek için tıklayın" />
      {error && <div className="alert alert-danger mt-3 mb-0" role="alert">{error}</div>}
      <div className="d-flex justify-content-end mt-3">
        <button type="button" className="btn btn-primary" disabled={saving || !file} onClick={onSave}>
          {saving ? 'Yükleniyor…' : 'Fotoğrafı kaydet'}
        </button>
      </div>
    </div>
  );
}
