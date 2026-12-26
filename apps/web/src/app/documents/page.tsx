'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppShell } from '../../components/app-shell';
import { FileDropzone } from '../../components/file-dropzone';
import { Modal } from '../../components/modal';
import { ApiError, saveBlob } from '../../lib/api';
import { formatDateTime } from '../../lib/assets';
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
import { clearSession } from '../../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

type Notice = { type: 'success' | 'danger'; text: string };
type ModalKind = 'request' | 'hrUpload' | 'selfUpload' | null;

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
  const [modal, setModal] = useState<ModalKind>(null);
  const [uploadFor, setUploadFor] = useState<DocumentRequest | null>(null);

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
      listDocuments(token).then((list) => {
        if (!cancelled) setDocuments(list);
      }),
      listDocumentRequests(token).then((list) => {
        if (!cancelled) setRequests(list);
      }),
    ];
    if (isHr) {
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
      saveBlob(await downloadDocument(token, doc.id), doc.fileName);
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
  const done = (text: string) => {
    setModal(null);
    setUploadFor(null);
    setNotice({ type: 'success', text });
    setRefreshKey((k) => k + 1);
  };

  return (
    <AppShell role={session.user.role} active="documents" breadcrumb="Belgeler" onLogout={signOut}>
      <div className="d-flex flex-wrap gap-2 justify-content-end mb-3">
        {isHr && (
          <>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setModal('request')}>
              <i className="fa-solid fa-paper-plane me-1" aria-hidden="true" /> Belge talebi oluştur
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('hrUpload')}>
              <i className="fa-solid fa-cloud-arrow-up me-1" aria-hidden="true" /> Özlük dosyasına belge ekle
            </button>
          </>
        )}
        {role === 'employee' && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal('selfUpload')}>
            <i className="fa-solid fa-cloud-arrow-up me-1" aria-hidden="true" /> Belge yükle
          </button>
        )}
      </div>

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

      {role === 'employee' && (
        <div className="card mb-3">
          <div className="card-header border-0">
            <h6 className="mb-0">İstenen belgeler</h6>
          </div>
          <div className="card-body">
            {requests !== null && pendingRequests.length === 0 && <div className="text-body-secondary">Bekleyen belge talebiniz yok.</div>}
            <div className="row g-3">
              {pendingRequests.map((r) => (
                <div className="col-md-6 col-xl-4" key={r.id}>
                  <div className="border rounded-3 p-3 h-100 d-flex flex-column">
                    <div className="fw-semibold">{r.title}</div>
                    {r.description && <div className="small text-body-secondary mb-2">{r.description}</div>}
                    <div className="small text-body-secondary mb-3">{formatDateTime(r.createdAt)} tarihinde istendi</div>
                    <button type="button" className="btn btn-outline-primary btn-sm mt-auto" onClick={() => setUploadFor(r)}>
                      <i className="fa-solid fa-upload me-1" aria-hidden="true" /> Bu belgeyi yükle
                    </button>
                  </div>
                </div>
              ))}
            </div>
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

      <Modal open={modal === 'request'} title="Çalışandan belge iste" onClose={() => setModal(null)}>
        {token && (
          <RequestForm
            token={token}
            employees={employees}
            onCreated={() => done('Belge talebi oluşturuldu. Çalışana bildirim gönderildi.')}
            onError={(err) => handleError(err, 'Talep oluşturulamadı.')}
          />
        )}
      </Modal>

      <Modal open={modal === 'hrUpload'} title="Özlük dosyasına belge ekle" onClose={() => setModal(null)}>
        {token && (
          <HrUploadForm
            token={token}
            employees={employees}
            onUploaded={() => done('Belge özlük dosyasına eklendi.')}
            onError={(err) => handleError(err, 'Belge yüklenemedi.')}
          />
        )}
      </Modal>

      <Modal open={modal === 'selfUpload'} title="Belge yükle" onClose={() => setModal(null)}>
        {token && (
          <UploadForm
            token={token}
            titleLabel="Belge adı"
            titlePlaceholder="Örn. Diploma"
            onUploaded={() => done("Belge yüklendi. İK'ya bildirim gönderildi.")}
            onError={(err) => handleError(err, 'Belge yüklenemedi.')}
          />
        )}
      </Modal>

      <Modal open={uploadFor !== null} title={`İstenen belge · ${uploadFor?.title ?? ''}`} onClose={() => setUploadFor(null)}>
        {token && uploadFor && (
          <UploadForm
            token={token}
            titleLabel="Belge adı"
            fixedTitle={uploadFor.title}
            requestId={uploadFor.id}
            onUploaded={() => done("Belge yüklendi. İK'ya bildirim gönderildi.")}
            onError={(err) => handleError(err, 'Belge yüklenemedi.')}
          />
        )}
      </Modal>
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
      onCreated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Talep oluşturulamadı.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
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
    </form>
  );
}

// HR için: çalışan seçilir, belge adı girilir, dosya Dropzone ile eklenir.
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
  return (
    <div>
      <div className="mb-3">
        <label className="form-label" htmlFor="upEmployee">Çalışan</label>
        <select id="upEmployee" className="form-select" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
          <option value="">Seçiniz</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>{e.fullName}</option>
          ))}
        </select>
      </div>
      <UploadForm
        token={token}
        titleLabel="Belge adı"
        employeeId={employeeId}
        requireEmployee
        onUploaded={onUploaded}
        onError={onError}
      />
    </div>
  );
}

// Ortak yükleme formu: belge adı + Dropzone + gönder. Çalışan/talep bilgisi dışarıdan verilir.
function UploadForm({
  token,
  titleLabel,
  titlePlaceholder,
  fixedTitle,
  employeeId,
  requireEmployee,
  requestId,
  onUploaded,
  onError,
}: {
  token: string;
  titleLabel: string;
  titlePlaceholder?: string;
  fixedTitle?: string;
  employeeId?: string;
  requireEmployee?: boolean;
  requestId?: string;
  onUploaded: () => void;
  onError: (err: unknown) => void;
}) {
  const [title, setTitle] = useState(fixedTitle ?? '');
  const [file, setFile] = useState<File | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (requireEmployee && !employeeId) return setError('Çalışan seçin.');
    const finalTitle = (fixedTitle ?? title).trim();
    if (finalTitle.length < 2) return setError('Belge adı en az 2 karakter olmalı.');
    if (!file) return setError('Bir dosya seçin.');
    if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) return setError('Yalnızca PDF, JPG veya PNG yüklenebilir.');
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return setError(`Dosya en fazla ${MAX_UPLOAD_MB} MB olabilir.`);
    setSaving(true);
    try {
      await uploadDocument(token, file, { title: finalTitle, employeeId: employeeId || undefined, requestId });
      onUploaded();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onError(err);
      setError(err instanceof ApiError ? err.message : 'Belge yüklenemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      {fixedTitle === undefined && (
        <div className="mb-3">
          <label className="form-label" htmlFor="upTitle">{titleLabel}</label>
          <input id="upTitle" className="form-control" maxLength={120} placeholder={titlePlaceholder} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
      )}
      <div className="mb-3">
        <label className="form-label">Dosya (PDF, JPG, PNG; en fazla {MAX_UPLOAD_MB} MB)</label>
        <FileDropzone
          accept={ALLOWED_UPLOAD_TYPES}
          maxMb={MAX_UPLOAD_MB}
          onFile={setFile}
          message="Dosyayı buraya sürükleyin veya seçmek için tıklayın"
        />
      </div>
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      <div className="d-flex justify-content-end">
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Yükleniyor…' : 'Yükle'}</button>
      </div>
    </form>
  );
}
