'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppShell } from '../../components/app-shell';
import { ApiError } from '../../lib/api';
import { listEmployees, type Employee } from '../../lib/employees';
import {
  ALLOWED_UPLOAD_TYPES,
  MAX_UPLOAD_MB,
  cancelDocumentRequest,
  createDocumentRequest,
  deleteDocument,
  downloadDocument,
  formatFileSize,
  listDocumentRequests,
  listDocuments,
  requestStatusLabels,
  uploadDocument,
  type DocumentItem,
  type DocumentRequest,
} from '../../lib/documents';
import { saveBlob } from '../../lib/api';
import { formatDateTime } from '../../lib/assets';
import { clearSession } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

type Notice = { type: 'success' | 'danger'; text: string };

function validateFile(file: File | undefined): string | null {
  if (!file) return 'Dosya seçin.';
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) return 'Yalnızca PDF, JPG veya PNG yüklenebilir.';
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `Dosya en fazla ${MAX_UPLOAD_MB} MB olabilir.`;
  return null;
}

export default function DocumentsPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;
  const role = session?.user.role;
  const isHr = role === 'hr';

  const [documents, setDocuments] = useState<DocumentItem[] | null>(null);
  const [requests, setRequests] = useState<DocumentRequest[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [filterEmployee, setFilterEmployee] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setNotice({ type: 'danger', text: errorMessage(err, fallback) });
    },
    [router],
  );

  useEffect(() => {
    if (!token || !role) return;
    let cancelled = false;
    setLoadError(null);
    const tasks: Promise<unknown>[] = [
      listDocuments(token).then((list) => !cancelled && setDocuments(list)),
      listDocumentRequests(token).then((list) => !cancelled && setRequests(list)),
    ];
    if (isHr) {
      tasks.push(listEmployees(token).then((list) => !cancelled && setEmployees(list.filter((e) => e.status === 'active'))));
    }
    Promise.all(tasks).catch((err: unknown) => {
      if (cancelled) return;
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setLoadError(errorMessage(err, 'Belgeler yüklenemedi.'));
    });
    return () => {
      cancelled = true;
    };
  }, [token, role, isHr, refreshKey, router]);

  const visibleDocuments = useMemo(() => {
    if (!documents) return [];
    return filterEmployee ? documents.filter((d) => d.employeeId === filterEmployee) : documents;
  }, [documents, filterEmployee]);

  async function onDownload(doc: DocumentItem) {
    if (!token) return;
    try {
      const blob = await downloadDocument(token, doc.id);
      saveBlob(blob, doc.fileName);
    } catch (err) {
      handleError(err, 'Dosya indirilemedi.');
    }
  }

  async function onDelete(doc: DocumentItem) {
    if (!token) return;
    if (!window.confirm(`"${doc.title}" belgesi kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`)) return;
    try {
      await deleteDocument(token, doc.id);
      setNotice({ type: 'success', text: 'Belge silindi.' });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      handleError(err, 'Belge silinemedi.');
    }
  }

  async function onCancelRequest(req: DocumentRequest) {
    if (!token) return;
    try {
      await cancelDocumentRequest(token, req.id);
      setNotice({ type: 'success', text: 'Talep iptal edildi.' });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      handleError(err, 'Talep iptal edilemedi.');
    }
  }

  if (!session) return null;

  const pendingRequests = (requests ?? []).filter((r) => r.status === 'pending');

  return (
    <AppShell role={session.user.role} active="documents" breadcrumb="Belgeler" onLogout={signOut}>
      {notice && (
        <div className={`alert alert-${notice.type} d-flex justify-content-between align-items-center`} role="alert">
          <span>{notice.text}</span>
          <button type="button" className="btn-close" aria-label="Kapat" onClick={() => setNotice(null)} />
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

      {isHr && token && (
        <div className="row g-3 mb-3">
          <div className="col-lg-6">
            <RequestForm
              token={token}
              employees={employees}
              onCreated={() => {
                setNotice({ type: 'success', text: 'Belge talebi oluşturuldu. Çalışana bildirim gönderildi.' });
                setRefreshKey((k) => k + 1);
              }}
              onError={(err) => handleError(err, 'Talep oluşturulamadı.')}
            />
          </div>
          <div className="col-lg-6">
            <HrUploadForm
              token={token}
              employees={employees}
              onUploaded={() => {
                setNotice({ type: 'success', text: 'Belge özlük dosyasına eklendi.' });
                setRefreshKey((k) => k + 1);
              }}
              onError={(err) => handleError(err, 'Belge yüklenemedi.')}
            />
          </div>
        </div>
      )}

      {isHr && (
        <div className="card mb-3">
          <div className="card-header border-0 d-flex align-items-center justify-content-between">
            <h6 className="mb-0">Belge talepleri</h6>
          </div>
          {requests === null && !loadError && <div className="card-body text-body-secondary">Yükleniyor…</div>}
          {requests !== null && requests.length === 0 && <div className="card-body text-body-secondary">Henüz talep yok.</div>}
          {requests !== null && requests.length > 0 && (
            <div className="card-body px-1 pt-2 pb-2">
              <div className="table-responsive">
                <table className="table table-sm align-middle">
                  <thead className="table-light">
                    <tr>
                      <th scope="col">Çalışan</th>
                      <th scope="col">Belge</th>
                      <th scope="col">Durum</th>
                      <th scope="col">Talep tarihi</th>
                      <th scope="col" aria-label="İşlemler" />
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((r) => (
                      <tr key={r.id}>
                        <td>{r.employeeName}</td>
                        <td>
                          <div className="fw-semibold">{r.title}</div>
                          {r.description && <div className="small text-body-secondary">{r.description}</div>}
                        </td>
                        <td>{requestStatusLabels[r.status]}</td>
                        <td>{formatDateTime(r.createdAt)}</td>
                        <td className="text-end">
                          {r.status === 'pending' && (
                            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => onCancelRequest(r)}>
                              İptal et
                            </button>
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

      {role === 'employee' && token && (
        <div className="row g-3 mb-3">
          <div className="col-lg-6">
            <div className="card h-100">
              <div className="card-header border-0">
                <h6 className="mb-0">İstenen belgeler</h6>
              </div>
              <div className="card-body">
                {pendingRequests.length === 0 && <div className="text-body-secondary">Bekleyen belge talebiniz yok.</div>}
                {pendingRequests.map((r) => (
                  <PendingRequestRow
                    key={r.id}
                    token={token}
                    request={r}
                    onUploaded={() => {
                      setNotice({ type: 'success', text: `"${r.title}" yüklendi. İK'ya bildirim gönderildi.` });
                      setRefreshKey((k) => k + 1);
                    }}
                    onError={(err) => handleError(err, 'Belge yüklenemedi.')}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="col-lg-6">
            <SelfUploadForm
              token={token}
              onUploaded={() => {
                setNotice({ type: 'success', text: 'Belge yüklendi. İK\'ya bildirim gönderildi.' });
                setRefreshKey((k) => k + 1);
              }}
              onError={(err) => handleError(err, 'Belge yüklenemedi.')}
            />
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header border-0 d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h6 className="mb-0">{isHr ? 'Özlük dosyaları' : 'Belgelerim'}</h6>
          {isHr && (
            <select
              className="form-select form-select-sm"
              style={{ maxWidth: 260 }}
              aria-label="Çalışana göre filtrele"
              value={filterEmployee}
              onChange={(e) => setFilterEmployee(e.target.value)}
            >
              <option value="">Tüm çalışanlar</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.fullName}</option>
              ))}
            </select>
          )}
        </div>
        {documents === null && !loadError && <div className="card-body text-body-secondary">Yükleniyor…</div>}
        {documents !== null && visibleDocuments.length === 0 && <div className="card-body text-body-secondary">Kayıtlı belge yok.</div>}
        {documents !== null && visibleDocuments.length > 0 && (
          <div className="card-body px-1 pt-2 pb-2">
            <div className="table-responsive">
              <table className="table table-sm align-middle">
                <thead className="table-light">
                  <tr>
                    {isHr && <th scope="col">Çalışan</th>}
                    <th scope="col">Belge</th>
                    <th scope="col">Dosya</th>
                    <th scope="col">Boyut</th>
                    <th scope="col">Yüklenme</th>
                    <th scope="col" aria-label="İşlemler" />
                  </tr>
                </thead>
                <tbody>
                  {visibleDocuments.map((d) => (
                    <tr key={d.id}>
                      {isHr && <td>{d.employeeName}</td>}
                      <td className="fw-semibold">{d.title}</td>
                      <td className="small">{d.fileName}</td>
                      <td>{formatFileSize(d.sizeBytes)}</td>
                      <td>{formatDateTime(d.createdAt)}</td>
                      <td className="text-end text-nowrap">
                        <button type="button" className="btn btn-outline-primary btn-sm me-1" onClick={() => onDownload(d)}>
                          İndir
                        </button>
                        {isHr && (
                          <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => onDelete(d)}>
                            Sil
                          </button>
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
    </AppShell>
  );
}

function RequestForm({
  token,
  employees,
  onCreated,
  onError,
}: {
  token: string;
  employees: Employee[];
  onCreated: () => void;
  onError: (err: unknown) => void;
}) {
  const [employeeId, setEmployeeId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!employeeId) return setError('Çalışan seçin.');
    if (title.trim().length < 2) return setError('Belge adı en az 2 karakter olmalı.');
    setSaving(true);
    try {
      await createDocumentRequest(token, { employeeId, title: title.trim(), description: description.trim() || null });
      setTitle('');
      setDescription('');
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Talep oluşturulamadı.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card h-100">
      <div className="card-header border-0">
        <h6 className="mb-0">Çalışandan belge iste</h6>
      </div>
      <div className="card-body">
        <div className="mb-3">
          <label className="form-label" htmlFor="reqEmployee">Çalışan</label>
          <select id="reqEmployee" className="form-select" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Seçiniz</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.fullName}</option>
            ))}
          </select>
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="reqTitle">Belge adı</label>
          <input id="reqTitle" className="form-control" maxLength={120} placeholder="Örn. Adli sicil kaydı" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="reqDesc">Açıklama (isteğe bağlı)</label>
          <input id="reqDesc" className="form-control" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <div className="d-flex justify-content-end">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Gönderiliyor…' : 'Talep oluştur'}</button>
        </div>
      </div>
    </form>
  );
}

function HrUploadForm({
  token,
  employees,
  onUploaded,
  onError,
}: {
  token: string;
  employees: Employee[];
  onUploaded: () => void;
  onError: (err: unknown) => void;
}) {
  const [employeeId, setEmployeeId] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!employeeId) return setError('Çalışan seçin.');
    if (title.trim().length < 2) return setError('Belge adı en az 2 karakter olmalı.');
    const fileError = validateFile(file);
    if (fileError) return setError(fileError);
    setSaving(true);
    try {
      await uploadDocument(token, file!, { title: title.trim(), employeeId });
      setTitle('');
      setFile(undefined);
      (event.target as HTMLFormElement).reset();
      onUploaded();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Belge yüklenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card h-100">
      <div className="card-header border-0">
        <h6 className="mb-0">Özlük dosyasına belge ekle</h6>
      </div>
      <div className="card-body">
        <div className="mb-3">
          <label className="form-label" htmlFor="upEmployee">Çalışan</label>
          <select id="upEmployee" className="form-select" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Seçiniz</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.fullName}</option>
            ))}
          </select>
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="upTitle">Belge adı</label>
          <input id="upTitle" className="form-control" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="upFile">Dosya (PDF, JPG, PNG; en fazla {MAX_UPLOAD_MB} MB)</label>
          <input id="upFile" type="file" className="form-control" accept={ALLOWED_UPLOAD_TYPES.join(',')} onChange={(e) => setFile(e.target.files?.[0])} />
        </div>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <div className="d-flex justify-content-end">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Yükleniyor…' : 'Yükle'}</button>
        </div>
      </div>
    </form>
  );
}

function SelfUploadForm({
  token,
  onUploaded,
  onError,
}: {
  token: string;
  onUploaded: () => void;
  onError: (err: unknown) => void;
}) {
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (title.trim().length < 2) return setError('Belge adı en az 2 karakter olmalı.');
    const fileError = validateFile(file);
    if (fileError) return setError(fileError);
    setSaving(true);
    try {
      await uploadDocument(token, file!, { title: title.trim() });
      setTitle('');
      setFile(undefined);
      (event.target as HTMLFormElement).reset();
      onUploaded();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Belge yüklenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card h-100">
      <div className="card-header border-0">
        <h6 className="mb-0">Belge yükle</h6>
      </div>
      <div className="card-body">
        <div className="mb-3">
          <label className="form-label" htmlFor="selfTitle">Belge adı</label>
          <input id="selfTitle" className="form-control" maxLength={120} placeholder="Örn. Diploma" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="selfFile">Dosya (PDF, JPG, PNG; en fazla {MAX_UPLOAD_MB} MB)</label>
          <input id="selfFile" type="file" className="form-control" accept={ALLOWED_UPLOAD_TYPES.join(',')} onChange={(e) => setFile(e.target.files?.[0])} />
        </div>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <div className="d-flex justify-content-end">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Yükleniyor…' : 'Yükle'}</button>
        </div>
      </div>
    </form>
  );
}

function PendingRequestRow({
  token,
  request,
  onUploaded,
  onError,
}: {
  token: string;
  request: DocumentRequest;
  onUploaded: () => void;
  onError: (err: unknown) => void;
}) {
  const [file, setFile] = useState<File | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onUpload() {
    setError(null);
    const fileError = validateFile(file);
    if (fileError) return setError(fileError);
    setSaving(true);
    try {
      await uploadDocument(token, file!, { title: request.title, requestId: request.id });
      onUploaded();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Belge yüklenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border rounded p-3 mb-3">
      <div className="fw-semibold">{request.title}</div>
      {request.description && <div className="small text-body-secondary mb-2">{request.description}</div>}
      <div className="d-flex flex-wrap gap-2 align-items-center">
        <input
          type="file"
          className="form-control form-control-sm"
          style={{ maxWidth: 320 }}
          aria-label={`${request.title} dosyası`}
          accept={ALLOWED_UPLOAD_TYPES.join(',')}
          onChange={(e) => setFile(e.target.files?.[0])}
        />
        <button type="button" className="btn btn-primary btn-sm" disabled={saving || !file} onClick={onUpload}>
          {saving ? 'Yükleniyor…' : 'Gönder'}
        </button>
      </div>
      {error && <div className="text-danger small mt-2">{error}</div>}
    </div>
  );
}
