'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { AppShell } from './app-shell';
import { ApiError } from '../lib/api';
import { clearSession } from '../lib/session';
import {
  educationLabels,
  getEmployeeDetails,
  saveEmployeeDetails,
  type EducationLevel,
  type EmployeeDetails,
} from '../lib/employee-details';
import { employeeStatusLabels, listEmployees, workTypeLabels, type Employee } from '../lib/employees';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../lib/use-session';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CONTACTS = 5;

type ContactDraft = { fullName: string; relation: string; phone: string };

export function EmployeeDetailView({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const token = session?.accessToken;
  const canEdit = session?.user.role === 'hr';

  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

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
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoadError(null);
    Promise.all([listEmployees(token), getEmployeeDetails(token, employeeId)])
      .then(([list, details]) => {
        if (cancelled) return;
        setEmployee(list.find((e) => e.id === employeeId) ?? null);
        fillForm(details);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isUnauthorized(err)) {
          clearSession();
          router.replace('/login');
          return;
        }
        setLoadError(errorMessage(err, 'Çalışan bilgileri yüklenemedi.'));
      });
    return () => {
      cancelled = true;
    };
  }, [token, employeeId, retryKey, router]);

  function fillForm(d: EmployeeDetails) {
    setBirthDate(d.birthDate ?? '');
    setEducationLevel(d.educationLevel ?? '');
    setEducationSchool(d.educationSchool ?? '');
    setPersonalPhone(d.personalPhone ?? '');
    setCity(d.city ?? '');
    setDistrict(d.district ?? '');
    setAddress(d.address ?? '');
    setContacts(d.emergencyContacts.map((c) => ({ fullName: c.fullName, relation: c.relation, phone: c.phone })));
  }

  function updateContact(index: number, patch: Partial<ContactDraft>) {
    setContacts((list) => list.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setFormError(null);
    setSaved(false);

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
        emergencyContacts: contacts.map((c) => ({
          fullName: c.fullName.trim(),
          relation: c.relation.trim(),
          phone: c.phone.trim(),
        })),
      });
      fillForm(updated);
      setSaved(true);
    } catch (err) {
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setFormError(err instanceof ApiError ? err.message : 'Bilgiler kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  if (!session) return null;

  return (
    <AppShell role={session.user.role} active="employees" breadcrumb="Çalışan detayı" onLogout={signOut}>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
        <Link href="/employees" className="btn btn-outline-primary btn-sm">
          <i className="fa-solid fa-arrow-left me-1" aria-hidden="true" /> Çalışanlar
        </Link>
        {canEdit && (
          <Link href="/documents" className="btn btn-outline-primary btn-sm">
            <i className="fa-solid fa-folder-open me-1" aria-hidden="true" /> Belgeler ve talepler
          </Link>
        )}
      </div>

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

      {!loadError && employee === null && !token && <div className="card"><div className="card-body">Yükleniyor…</div></div>}

      {employee && (
        <div className="card mb-3">
          <div className="card-body d-flex flex-wrap align-items-center gap-4">
            <div>
              <div className="fs-5 fw-semibold">{employee.fullName}</div>
              <div className="small text-body-secondary">{employee.email}</div>
            </div>
            <div className="small">
              <div><span className="text-body-secondary">Unvan:</span> {employee.title ?? '—'}</div>
              <div><span className="text-body-secondary">Çalışma tipi:</span> {workTypeLabels[employee.workType]}</div>
            </div>
            <div className="small">
              <div><span className="text-body-secondary">Yönetici:</span> {employee.managerName ?? '—'}</div>
              <div><span className="text-body-secondary">Durum:</span> {employeeStatusLabels[employee.status]}</div>
            </div>
          </div>
        </div>
      )}

      {!loadError && token && (
        <form onSubmit={onSubmit} className="card">
          <div className="card-header border-0 pb-0 d-flex align-items-center justify-content-between">
            <h6>Kişisel ve eğitim bilgileri</h6>
            {!canEdit && <span className="small text-body-secondary">Yalnızca İK düzenleyebilir</span>}
          </div>
          <div className="card-body">
            <div className="row g-3">
              <div className="col-md-4">
                <label className="form-label" htmlFor="birthDate">Doğum tarihi</label>
                <input id="birthDate" type="date" className="form-control" value={birthDate} disabled={!canEdit} onChange={(e) => setBirthDate(e.target.value)} />
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="educationLevel">Eğitim durumu</label>
                <select id="educationLevel" className="form-select" value={educationLevel} disabled={!canEdit} onChange={(e) => setEducationLevel(e.target.value as EducationLevel | '')}>
                  <option value="">Seçiniz</option>
                  {(Object.keys(educationLabels) as EducationLevel[]).map((key) => (
                    <option key={key} value={key}>{educationLabels[key]}</option>
                  ))}
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="educationSchool">Okul / bölüm</label>
                <input id="educationSchool" className="form-control" maxLength={200} value={educationSchool} disabled={!canEdit} onChange={(e) => setEducationSchool(e.target.value)} />
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="personalPhone">Kişisel telefon</label>
                <input id="personalPhone" className="form-control" maxLength={30} value={personalPhone} disabled={!canEdit} onChange={(e) => setPersonalPhone(e.target.value)} />
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="city">İl</label>
                <input id="city" className="form-control" maxLength={100} value={city} disabled={!canEdit} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="district">İlçe</label>
                <input id="district" className="form-control" maxLength={100} value={district} disabled={!canEdit} onChange={(e) => setDistrict(e.target.value)} />
              </div>
              <div className="col-12">
                <label className="form-label" htmlFor="address">İkamet adresi</label>
                <textarea id="address" className="form-control" rows={2} maxLength={500} value={address} disabled={!canEdit} onChange={(e) => setAddress(e.target.value)} />
              </div>
            </div>

            <hr className="my-4" />

            <div className="d-flex align-items-center justify-content-between mb-2">
              <h6 className="mb-0">Acil durumda aranacak kişiler</h6>
              {canEdit && contacts.length < MAX_CONTACTS && (
                <button
                  type="button"
                  className="btn btn-outline-primary btn-sm"
                  onClick={() => setContacts((list) => [...list, { fullName: '', relation: '', phone: '' }])}
                >
                  <i className="fa-solid fa-plus me-1" aria-hidden="true" /> Kişi ekle
                </button>
              )}
            </div>
            {contacts.length === 0 && <div className="small text-body-secondary">Kayıtlı acil durum kişisi yok.</div>}
            {contacts.map((c, index) => (
              <div className="row g-2 align-items-end mb-2" key={index}>
                <div className="col-md-4">
                  <label className="form-label small" htmlFor={`cName${index}`}>Ad soyad</label>
                  <input id={`cName${index}`} className="form-control" maxLength={120} value={c.fullName} disabled={!canEdit} onChange={(e) => updateContact(index, { fullName: e.target.value })} />
                </div>
                <div className="col-md-3">
                  <label className="form-label small" htmlFor={`cRel${index}`}>Yakınlık</label>
                  <input id={`cRel${index}`} className="form-control" maxLength={60} placeholder="Eş, anne, kardeş…" value={c.relation} disabled={!canEdit} onChange={(e) => updateContact(index, { relation: e.target.value })} />
                </div>
                <div className="col-md-3">
                  <label className="form-label small" htmlFor={`cPhone${index}`}>Telefon</label>
                  <input id={`cPhone${index}`} className="form-control" maxLength={30} value={c.phone} disabled={!canEdit} onChange={(e) => updateContact(index, { phone: e.target.value })} />
                </div>
                {canEdit && (
                  <div className="col-md-2 text-end">
                    <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setContacts((list) => list.filter((_, i) => i !== index))}>
                      Kaldır
                    </button>
                  </div>
                )}
              </div>
            ))}

            {formError && <div className="alert alert-danger mt-3 mb-0" role="alert">{formError}</div>}
            {saved && <div className="alert alert-success mt-3 mb-0" role="status">Bilgiler kaydedildi.</div>}

            {canEdit && (
              <div className="d-flex justify-content-end mt-3">
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Kaydediliyor…' : 'Kaydet'}
                </button>
              </div>
            )}
          </div>
        </form>
      )}
    </AppShell>
  );
}
