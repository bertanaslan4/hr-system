'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppShell } from './app-shell';
import { AuthImage } from './auth-image';
import { EmployeeEditForm } from './employee-edit-form';
import { OffboardForm } from './offboard-form';
import { FileDropzone } from './file-dropzone';
import { Modal } from './modal';
import { ApiError, saveBlob } from '../lib/api';
import { formatDateTime, listAssets, listMyAssets, type Asset, type MyAssignment } from '../lib/assets';
import { downloadDocument, formatFileSize, listDocuments, type DocumentItem } from '../lib/documents';
import { type ModuleKey, useEnabledModules } from '../lib/modules';
import {
  educationLabels,
  getEmployeeDetails,
  saveEmployeeDetails,
  type EducationLevel,
  type EmployeeDetails,
} from '../lib/employee-details';
import { employeeStatusLabels, formatHireDate, listEmployees, updateEmployee, workTypeLabels, type Employee } from '../lib/employees';
import { MAX_PHOTO_MB, PHOTO_TYPES, employeePhotoPath, initials, uploadEmployeePhoto } from '../lib/photos';
import { clearSession } from '../lib/session';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../lib/use-session';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CONTACTS = 5;

type ContactDraft = { fullName: string; relation: string; phone: string };
type Tab = 'personal' | 'assets' | 'documents';

// Şablondaki çalışan profili düzeni: solda profil kartı, sağda sekmeli içerik.
export function EmployeeDetailView({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const session = useRequireSession();
  const enabledModules = useEnabledModules(session?.user.role);
  const modulesOn = (key: ModuleKey) => !enabledModules || enabledModules.has(key);
  const signOut = useSignOut();
  const token = session?.accessToken;
  const role = session?.user.role;
  const isHr = role === 'hr';
  const isSelf = session?.user.employeeId === employeeId;

  const [employee, setEmployee] = useState<Employee | null>(null);
  const [managers, setManagers] = useState<Employee[]>([]);
  const [details, setDetails] = useState<EmployeeDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [tab, setTab] = useState<Tab>('personal');
  const [photoVersion, setPhotoVersion] = useState(0);
  const [showEdit, setShowEdit] = useState(false);
  const [showOffboard, setShowOffboard] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'danger' | 'warning'; text: string } | null>(null);

  const handleError = useCallback(
    (err: unknown) => {
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return true;
      }
      return false;
    },
    [router],
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoadError(null);
    Promise.all([listEmployees(token), getEmployeeDetails(token, employeeId)])
      .then(([list, d]) => {
        if (cancelled) return;
        setEmployee(list.find((e) => e.id === employeeId) ?? null);
        setManagers(list);
        setDetails(d);
        setContacts(d.emergencyContacts.map((c) => ({ fullName: c.fullName, relation: c.relation, phone: c.phone })));
        fillForm(d);
      })
      .catch((err: unknown) => {
        if (cancelled || handleError(err)) return;
        setLoadError(errorMessage(err, 'Çalışan bilgileri yüklenemedi.'));
      });
    return () => {
      cancelled = true;
    };
    // fillForm kararlı bir yardımcıdır; yalnızca kimlik ve yeniden deneme anahtarı değişince yükle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, employeeId, retryKey, handleError]);

  // Form alanları
  const [birthDate, setBirthDate] = useState('');
  const [educationLevel, setEducationLevel] = useState<EducationLevel | ''>('');
  const [educationSchool, setEducationSchool] = useState('');
  const [personalPhone, setPersonalPhone] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [address, setAddress] = useState('');
  const [contacts, setContacts] = useState<ContactDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function fillForm(d: EmployeeDetails) {
    setBirthDate(d.birthDate ?? '');
    setEducationLevel(d.educationLevel ?? '');
    setEducationSchool(d.educationSchool ?? '');
    setPersonalPhone(d.personalPhone ?? '');
    setCity(d.city ?? '');
    setDistrict(d.district ?? '');
    setAddress(d.address ?? '');
  }

  function updateContact(index: number, patch: Partial<ContactDraft>) {
    setContacts((list) => list.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setFormError(null);
    if (birthDate && !dateRe.test(birthDate)) return setFormError('Doğum tarihi geçerli değil.');
    for (const c of contacts) {
      if (c.fullName.trim().length < 2) return setFormError('Acil durum kişisinin adı en az 2 karakter olmalı.');
      if (c.relation.trim().length < 2) return setFormError('Acil durum kişisi için yakınlık belirtin.');
      if (c.phone.trim().length < 7) return setFormError('Acil durum kişisi için geçerli bir telefon girin.');
    }
    setSaving(true);
    try {
      const updated = await saveEmployeeDetails(token, employeeId, {
        birthDate: birthDate || null,
        educationLevel: educationLevel || null,
        educationSchool: educationSchool.trim() || null,
        personalPhone: personalPhone.trim() || null,
        city: city.trim() || null,
        district: district.trim() || null,
        address: address.trim() || null,
        emergencyContacts: contacts.map((c) => ({ fullName: c.fullName.trim(), relation: c.relation.trim(), phone: c.phone.trim() })),
      });
      setDetails(updated);
      fillForm(updated);
      setContacts(updated.emergencyContacts.map((c) => ({ fullName: c.fullName, relation: c.relation, phone: c.phone })));
      setNotice({ type: 'success', text: 'Bilgiler kaydedildi.' });
    } catch (err) {
      if (handleError(err)) return;
      setFormError(err instanceof ApiError ? err.message : 'Bilgiler kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  if (!session) return null;

  const canEditDetails = isHr;
  const tabs: { key: Tab; label: string; icon: string; show: boolean }[] = [
    { key: 'personal', label: 'Kişisel bilgiler', icon: 'fa-id-card', show: true },
    { key: 'assets', label: 'Zimmetler', icon: 'fa-laptop', show: (isHr || isSelf) && modulesOn('assets') },
    { key: 'documents', label: 'Belgeler', icon: 'fa-folder-open', show: (isHr || isSelf) && modulesOn('documents') },
  ];

  async function reactivate() {
    if (!token || !employee) return;
    try {
      await updateEmployee(token, employee.id, { status: 'active' });
      setNotice({ type: 'success', text: 'Çalışan yeniden aktifleştirildi. Giriş hesabı açıldı.' });
      setRetryKey((k) => k + 1);
    } catch (err) {
      setNotice({ type: 'danger', text: err instanceof ApiError ? err.message : 'Çalışan aktifleştirilemedi.' });
    }
  }

  return (
    <AppShell role={session.user.role} active="employees" breadcrumb="Çalışan detayı" onLogout={signOut}>
      <div className="app-page-head d-flex flex-wrap gap-3 align-items-center justify-content-between mb-3">
        <Link href="/employees" className="btn btn-outline-primary btn-sm">
          <i className="fa-solid fa-arrow-left me-1" aria-hidden="true" /> Çalışanlar
        </Link>
        {isHr && employee && (
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowEdit(true)}>
              <i className="fa-solid fa-pen me-1" aria-hidden="true" /> Düzenle
            </button>
            {employee.status === 'active' ? (
              <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setShowOffboard(true)}>
                <i className="fa-solid fa-user-minus me-1" aria-hidden="true" /> İşten çıkar
              </button>
            ) : (
              <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => reactivate()}>
                <i className="fa-solid fa-user-check me-1" aria-hidden="true" /> Yeniden aktifleştir
              </button>
            )}
          </div>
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
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setRetryKey((k) => k + 1)}>
              Tekrar dene
            </button>
          </div>
        </div>
      )}

      {!loadError && !employee && <div className="text-body-secondary">Yükleniyor…</div>}

      {employee && (
        <div className="row">
          <div className="col-xl-4 col-lg-5 mb-4">
            <div className="card">
              <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0 p-3">
                <span
                  className={`badge ${
                    employee.status === 'active' ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'
                  }`}
                >
                  {employeeStatusLabels[employee.status]}
                </span>
              </div>
              <div className="card-body p-2 pt-0">
                <div className="text-center mb-3">
                  <div className="position-relative d-inline-block mb-3">
                    <div className="avatar avatar-xxl rounded-4 d-flex align-items-center justify-content-center overflow-hidden bg-primary-subtle text-primary fw-bold fs-2">
                      {token && employee.hasPhoto ? (
                        <AuthImage
                          token={token}
                          path={employeePhotoPath(employee.id)}
                          alt={employee.fullName}
                          className="w-100 h-100 object-fit-cover"
                          version={photoVersion}
                          fallback={initials(employee.fullName)}
                        />
                      ) : (
                        initials(employee.fullName)
                      )}
                    </div>
                    {isHr && (
                      <button
                        type="button"
                        className="btn btn-primary btn-icon btn-sm rounded-circle position-absolute bottom-0 end-0"
                        aria-label="Fotoğrafı değiştir"
                        title="Fotoğrafı değiştir"
                        onClick={() => setShowPhoto(true)}
                      >
                        <i className="fa-solid fa-camera" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <h5 className="mb-0 fw-bold">{employee.fullName}</h5>
                  <p className="text-primary mb-0">{employee.title ?? '—'}</p>
                </div>
                <div className="p-3 bg-light rounded">
                  <div className="d-flex gap-3">
                    <div className="w-50">
                      <span className="text-1xs">Çalışma tipi</span>
                      <h6 className="mb-0">{workTypeLabels[employee.workType]}</h6>
                    </div>
                    <div className="w-50">
                      <span className="text-1xs">İşe giriş</span>
                      <h6 className="mb-0">{formatHireDate(employee.hiredAt)}</h6>
                    </div>
                  </div>
                  <hr className="border-dashed" />
                  <div className="d-grid gap-2 small">
                    <span>
                      <i className="fa-solid fa-envelope me-2 text-primary" aria-hidden="true" />
                      {employee.email}
                    </span>
                    <span>
                      <i className="fa-solid fa-phone me-2 text-primary" aria-hidden="true" />
                      {details?.personalPhone ?? 'Telefon girilmemiş'}
                    </span>
                    <span>
                      <i className="fa-solid fa-user-tie me-2 text-primary" aria-hidden="true" />
                      {employee.managerName ?? 'Yönetici yok'}
                    </span>
                    <span>
                      <i className="fa-solid fa-location-dot me-2 text-primary" aria-hidden="true" />
                      {details?.city ? `${details.district ? details.district + ' / ' : ''}${details.city}` : 'Adres girilmemiş'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-xl-8 col-lg-7 mb-4">
            <div className="card">
              <div className="card-header border-0 pb-0 p-3">
                <ul className="nav nav-pills gap-2" role="tablist">
                  {tabs
                    .filter((t) => t.show)
                    .map((t) => (
                      <li className="nav-item" key={t.key} role="presentation">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={tab === t.key}
                          className={`nav-link${tab === t.key ? ' active' : ''}`}
                          onClick={() => setTab(t.key)}
                        >
                          <i className={`fa-solid ${t.icon} me-1`} aria-hidden="true" /> {t.label}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
              <div className="card-body">
                {tab === 'personal' && (
                  <form onSubmit={onSubmit} noValidate>
                    <div className="row g-3">
                      <div className="col-md-4">
                        <label className="form-label" htmlFor="birthDate">Doğum tarihi</label>
                        <input id="birthDate" type="date" className="form-control" value={birthDate} disabled={!canEditDetails} onChange={(e) => setBirthDate(e.target.value)} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label" htmlFor="educationLevel">Eğitim durumu</label>
                        <select id="educationLevel" className="form-select" value={educationLevel} disabled={!canEditDetails} onChange={(e) => setEducationLevel(e.target.value as EducationLevel | '')}>
                          <option value="">Seçiniz</option>
                          {(Object.keys(educationLabels) as EducationLevel[]).map((key) => (
                            <option key={key} value={key}>{educationLabels[key]}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-4">
                        <label className="form-label" htmlFor="educationSchool">Okul / bölüm</label>
                        <input id="educationSchool" className="form-control" maxLength={200} value={educationSchool} disabled={!canEditDetails} onChange={(e) => setEducationSchool(e.target.value)} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label" htmlFor="personalPhone">Kişisel telefon</label>
                        <input id="personalPhone" className="form-control" maxLength={30} value={personalPhone} disabled={!canEditDetails} onChange={(e) => setPersonalPhone(e.target.value)} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label" htmlFor="city">İl</label>
                        <input id="city" className="form-control" maxLength={100} value={city} disabled={!canEditDetails} onChange={(e) => setCity(e.target.value)} />
                      </div>
                      <div className="col-md-4">
                        <label className="form-label" htmlFor="district">İlçe</label>
                        <input id="district" className="form-control" maxLength={100} value={district} disabled={!canEditDetails} onChange={(e) => setDistrict(e.target.value)} />
                      </div>
                      <div className="col-12">
                        <label className="form-label" htmlFor="address">İkamet adresi</label>
                        <textarea id="address" className="form-control" rows={2} maxLength={500} value={address} disabled={!canEditDetails} onChange={(e) => setAddress(e.target.value)} />
                      </div>
                    </div>

                    <hr className="my-4" />

                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <h6 className="mb-0">Acil durumda aranacak kişiler</h6>
                      {canEditDetails && contacts.length < MAX_CONTACTS && (
                        <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setContacts((list) => [...list, { fullName: '', relation: '', phone: '' }])}>
                          <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Kişi ekle
                        </button>
                      )}
                    </div>
                    {contacts.length === 0 && <div className="small text-body-secondary">Kayıtlı acil durum kişisi yok.</div>}
                    {contacts.map((c, index) => (
                      <div className="row g-2 align-items-end mb-2" key={index}>
                        <div className="col-md-4">
                          <label className="form-label small" htmlFor={`cName${index}`}>Ad soyad</label>
                          <input id={`cName${index}`} className="form-control" maxLength={120} value={c.fullName} disabled={!canEditDetails} onChange={(e) => updateContact(index, { fullName: e.target.value })} />
                        </div>
                        <div className="col-md-3">
                          <label className="form-label small" htmlFor={`cRel${index}`}>Yakınlık</label>
                          <input id={`cRel${index}`} className="form-control" maxLength={60} placeholder="Eş, anne, kardeş…" value={c.relation} disabled={!canEditDetails} onChange={(e) => updateContact(index, { relation: e.target.value })} />
                        </div>
                        <div className="col-md-3">
                          <label className="form-label small" htmlFor={`cPhone${index}`}>Telefon</label>
                          <input id={`cPhone${index}`} className="form-control" maxLength={30} value={c.phone} disabled={!canEditDetails} onChange={(e) => updateContact(index, { phone: e.target.value })} />
                        </div>
                        {canEditDetails && (
                          <div className="col-md-2 text-end">
                            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setContacts((list) => list.filter((_, i) => i !== index))}>Kaldır</button>
                          </div>
                        )}
                      </div>
                    ))}

                    {formError && <div className="alert alert-danger mt-3 mb-0" role="alert">{formError}</div>}
                    {canEditDetails && (
                      <div className="d-flex justify-content-end mt-3">
                        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
                      </div>
                    )}
                  </form>
                )}

                {tab === 'assets' && <AssetsTab token={token!} isHr={isHr} employeeId={employeeId} />}
                {tab === 'documents' && <DocumentsTab token={token!} isHr={isHr} employeeId={employeeId} />}
              </div>
            </div>
          </div>
        </div>
      )}

      {employee && employee.status === 'inactive' && (
        <div className="alert alert-secondary py-2" role="status">
          <strong>Eski çalışan.</strong> İşten çıkış tarihi: {employee.terminatedAt ?? '—'}
          {employee.terminationReason && <> · Neden: {employee.terminationReason}</>}. Kayıtları görüntülenebilir; giriş yapamaz.
        </div>
      )}

      <Modal open={showOffboard} title="İşten çıkış" onClose={() => setShowOffboard(false)}>
        {token && employee && (
          <OffboardForm
            token={token}
            employee={employee}
            onDone={() => {
              setShowOffboard(false);
              setNotice({ type: 'success', text: 'Çalışan eski çalışanlar listesine taşındı.' });
              setRetryKey((k) => k + 1);
            }}
          />
        )}
      </Modal>

      <Modal open={showEdit} title="Çalışanı düzenle" onClose={() => setShowEdit(false)}>
        {token && employee && (
          <EmployeeEditForm
            token={token}
            employee={employee}
            managers={managers}
            onSaved={() => {
              setShowEdit(false);
              setNotice({ type: 'success', text: 'Çalışan bilgileri güncellendi.' });
              setRetryKey((k) => k + 1);
            }}
            onCancel={() => setShowEdit(false)}
          />
        )}
      </Modal>

      <Modal open={showPhoto} title="Profil fotoğrafı" onClose={() => setShowPhoto(false)} size="md">
        {token && (
          <PhotoForm
            token={token}
            employeeId={employeeId}
            onDone={() => {
              setShowPhoto(false);
              setPhotoVersion((v) => v + 1);
              setRetryKey((k) => k + 1);
              setNotice({ type: 'success', text: 'Fotoğraf güncellendi.' });
            }}
            onError={(err) => {
              if (!handleError(err)) setNotice({ type: 'danger', text: errorMessage(err, 'Fotoğraf yüklenemedi.') });
            }}
          />
        )}
      </Modal>
    </AppShell>
  );
}

function PhotoForm({
  token,
  employeeId,
  onDone,
  onError,
}: {
  token: string;
  employeeId: string;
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
      await uploadEmployeePhoto(token, employeeId, file);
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

// Zimmetler sekmesi: İK, çalışana ait açık zimmetleri görür; çalışan kendi zimmetlerini görür.
function AssetsTab({ token, isHr, employeeId }: { token: string; isHr: boolean; employeeId: string }) {
  const [rows, setRows] = useState<Asset[] | MyAssignment[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const request = isHr
      ? listAssets(token).then((list) => list.filter((a) => a.holder?.employeeId === employeeId))
      : listMyAssets(token);
    request
      .then((list) => {
        if (!cancelled) setRows(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err, 'Zimmetler yüklenemedi.'));
      });
    return () => {
      cancelled = true;
    };
  }, [token, isHr, employeeId]);

  if (error) return <div className="text-danger">{error}</div>;
  if (rows === null) return <div className="text-body-secondary">Yükleniyor…</div>;
  if (rows.length === 0) return <div className="text-body-secondary">Zimmetli varlık yok.</div>;

  return (
    <div className="table-responsive">
      <table className="table table-sm align-middle">
        <thead className="table-light">
          <tr>
            <th scope="col">Varlık</th>
            <th scope="col">Kategori</th>
            <th scope="col">Seri no</th>
            <th scope="col">Zimmet tarihi</th>
          </tr>
        </thead>
        <tbody>
          {isHr
            ? (rows as Asset[]).map((a) => (
                <tr key={a.id}>
                  <td className="fw-semibold">{a.name}</td>
                  <td>{a.category}</td>
                  <td>{a.serialNumber ?? '—'}</td>
                  <td>{a.holder ? formatDateTime(a.holder.assignedAt) : '—'}</td>
                </tr>
              ))
            : (rows as MyAssignment[]).map((m) => (
                <tr key={m.assignmentId}>
                  <td className="fw-semibold">{m.assetName}</td>
                  <td>{m.category}</td>
                  <td>{m.serialNumber ?? '—'}</td>
                  <td>
                    {formatDateTime(m.assignedAt)}
                    {m.returnedAt && <span className="badge bg-secondary-subtle text-secondary-emphasis ms-2">İade edildi</span>}
                  </td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}

// Belgeler sekmesi: İK ilgili çalışanın dosyalarını görür; çalışan kendi dosyalarını.
function DocumentsTab({ token, isHr, employeeId }: { token: string; isHr: boolean; employeeId: string }) {
  const [docs, setDocs] = useState<DocumentItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listDocuments(token, isHr ? employeeId : undefined)
      .then((list) => {
        if (!cancelled) setDocs(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err, 'Belgeler yüklenemedi.'));
      });
    return () => {
      cancelled = true;
    };
  }, [token, isHr, employeeId]);

  async function onDownload(doc: DocumentItem) {
    try {
      saveBlob(await downloadDocument(token, doc.id), doc.fileName);
    } catch (err) {
      setError(errorMessage(err, 'Dosya indirilemedi.'));
    }
  }

  if (error) return <div className="text-danger">{error}</div>;
  if (docs === null) return <div className="text-body-secondary">Yükleniyor…</div>;
  if (docs.length === 0) return <div className="text-body-secondary">Kayıtlı belge yok.</div>;

  return (
    <div className="table-responsive">
      <table className="table table-sm align-middle">
        <thead className="table-light">
          <tr>
            <th scope="col">Belge</th>
            <th scope="col">Dosya</th>
            <th scope="col">Boyut</th>
            <th scope="col">Yüklenme</th>
            <th scope="col" aria-label="İşlemler" />
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id}>
              <td className="fw-semibold">{d.title}</td>
              <td className="small">{d.fileName}</td>
              <td>{formatFileSize(d.sizeBytes)}</td>
              <td>{formatDateTime(d.createdAt)}</td>
              <td className="text-end">
                <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => onDownload(d)}>İndir</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

