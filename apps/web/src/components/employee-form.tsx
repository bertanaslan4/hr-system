'use client';

import { useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { FileDropzone } from './file-dropzone';
import { MAX_PHOTO_MB, PHOTO_TYPES, uploadEmployeePhoto } from '../lib/photos';
import { createEmployee, workTypeLabels, type Employee, type WorkType } from '../lib/employees';

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;

type EmployeeFormProps = {
  token: string;
  managers: Employee[];
  onCreated: (warning?: string) => void;
  onCancel: () => void;
};

// İK için yeni çalışan formu. İsteğe bağlı olarak giriş hesabı ve geçici parola da oluşturur.
export function EmployeeForm({ token, managers, onCreated, onCancel }: EmployeeFormProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [workType, setWorkType] = useState<WorkType>('office');
  const [managerId, setManagerId] = useState('');
  const [hiredAt, setHiredAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [withAccount, setWithAccount] = useState(true);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<File | undefined>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) return setError('Ad soyad en az 2 karakter olmalı.');
    if (!emailRe.test(email.trim())) return setError('Geçerli bir e-posta girin.');
    if (!dateRe.test(hiredAt)) return setError('İşe giriş tarihi zorunlu.');
    if (withAccount && password.length < 8) return setError('Geçici parola en az 8 karakter olmalı.');

    setSaving(true);
    try {
      const created = await createEmployee(token, {
        fullName: fullName.trim(),
        email: email.trim(),
        title: title.trim() || undefined,
        workType,
        managerId: managerId || null,
        hiredAt,
        account: withAccount ? { password } : undefined,
      });
      let warning: string | undefined;
      if (photo) {
        try {
          await uploadEmployeePhoto(token, created.id, photo);
        } catch {
          warning = 'Çalışan eklendi, ancak fotoğraf yüklenemedi. Çalışan detayından tekrar deneyebilirsiniz.';
        }
      }
      onCreated(warning);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Çalışan kaydedilemedi.');
    } finally {
      setSaving(false);
      setPassword('');
    }
  }

  return (
    <div className="card mb-3">
      <div className="card-header bg-transparent d-flex justify-content-between align-items-center">
        <h6 className="mb-0">Yeni çalışan</h6>
        <button type="button" className="btn-close" aria-label="Kapat" onClick={onCancel} />
      </div>
      <div className="card-body">
        <form onSubmit={onSubmit} noValidate className="row g-3">
          <div className="col-md-6">
            <label htmlFor="emp-name" className="form-label fw-semibold">
              Ad soyad
            </label>
            <input id="emp-name" className="form-control" value={fullName} onChange={(e) => setFullName(e.target.value)} disabled={saving} />
          </div>
          <div className="col-md-6">
            <label htmlFor="emp-email" className="form-label fw-semibold">
              E-posta
            </label>
            <input id="emp-email" type="email" className="form-control" value={email} onChange={(e) => setEmail(e.target.value)} disabled={saving} />
          </div>
          <div className="col-md-4">
            <label htmlFor="emp-title" className="form-label fw-semibold">
              Unvan
            </label>
            <input id="emp-title" className="form-control" value={title} onChange={(e) => setTitle(e.target.value)} disabled={saving} />
          </div>
          <div className="col-md-4">
            <label htmlFor="emp-type" className="form-label fw-semibold">
              Çalışma tipi
            </label>
            <select id="emp-type" className="form-select" value={workType} onChange={(e) => setWorkType(e.target.value as WorkType)} disabled={saving}>
              {(Object.keys(workTypeLabels) as WorkType[]).map((k) => (
                <option key={k} value={k}>
                  {workTypeLabels[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-4">
            <label htmlFor="emp-manager" className="form-label fw-semibold">
              Yönetici
            </label>
            <select id="emp-manager" className="form-select" value={managerId} onChange={(e) => setManagerId(e.target.value)} disabled={saving}>
              <option value="">Yok</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-4">
            <label htmlFor="emp-hired" className="form-label fw-semibold">
              İşe giriş tarihi
            </label>
            <input id="emp-hired" type="date" className="form-control" value={hiredAt} onChange={(e) => setHiredAt(e.target.value)} disabled={saving} />
          </div>

          <div className="col-12">
            <div className="form-check">
              <input id="emp-account" className="form-check-input" type="checkbox" checked={withAccount} onChange={(e) => setWithAccount(e.target.checked)} disabled={saving} />
              <label htmlFor="emp-account" className="form-check-label">
                Giriş hesabı oluştur (çalışan rolünde)
              </label>
            </div>
          </div>
          {withAccount && (
            <div className="col-md-4">
              <label htmlFor="emp-password" className="form-label fw-semibold">
                Geçici parola
              </label>
              <input
                id="emp-password"
                type="password"
                autoComplete="new-password"
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={saving}
              />
              <div className="form-text">En az 8 karakter. Çalışan ilk girişte bunu değiştirmeli (henüz zorunlu değil).</div>
            </div>
          )}

          {error && (
            <div className="col-12">
              <div className="alert alert-danger py-2 mb-0" role="alert">
                {error}
              </div>
            </div>
          )}

          <div className="col-12">
            <label className="form-label fw-semibold">Fotoğraf (isteğe bağlı)</label>
            <FileDropzone accept={PHOTO_TYPES} maxMb={MAX_PHOTO_MB} onFile={setPhoto} message="Fotoğrafı buraya sürükleyin veya seçmek için tıklayın" />
          </div>

          <div className="col-12 d-flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Kaydediliyor…' : 'Çalışanı ekle'}
            </button>
            <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={saving}>
              Vazgeç
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
