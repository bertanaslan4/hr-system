'use client';

import { useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { employeeStatusLabels, resetEmployeePassword, updateEmployee, workTypeLabels, type Employee, type EmployeeStatus, type WorkType } from '../lib/employees';

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;

type EmployeeEditFormProps = {
  token: string;
  employee: Employee;
  managers: Employee[];
  onSaved: () => void;
  onCancel: () => void;
};

// İK için mevcut çalışanı düzenleme formu. Yalnızca değişen alanlar gönderilir.
export function EmployeeEditForm({ token, employee, managers, onSaved, onCancel }: EmployeeEditFormProps) {
  const [fullName, setFullName] = useState(employee.fullName);
  const [email, setEmail] = useState(employee.email);
  const [title, setTitle] = useState(employee.title ?? '');
  const [workType, setWorkType] = useState<WorkType>(employee.workType);
  const [managerId, setManagerId] = useState(employee.managerId ?? '');
  const [hiredAt, setHiredAt] = useState(employee.hiredAt);
  const [status, setStatus] = useState<EmployeeStatus>(employee.status);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Yönetici adayları: çalışanın kendisi hariç (yine de sunucu döngüyü ayrıca engeller).
  const managerOptions = managers.filter((m) => m.id !== employee.id);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) return setError('Ad soyad en az 2 karakter olmalı.');
    if (!emailRe.test(email.trim())) return setError('Geçerli bir e-posta girin.');
    if (!dateRe.test(hiredAt)) return setError('İşe giriş tarihi zorunlu.');

    const body: Parameters<typeof updateEmployee>[2] = {};
    if (fullName.trim() !== employee.fullName) body.fullName = fullName.trim();
    if (email.trim().toLowerCase() !== employee.email) body.email = email.trim();
    if ((title.trim() || null) !== employee.title) body.title = title.trim() || null;
    if (workType !== employee.workType) body.workType = workType;
    if ((managerId || null) !== employee.managerId) body.managerId = managerId || null;
    if (hiredAt !== employee.hiredAt) body.hiredAt = hiredAt;
    if (status !== employee.status) body.status = status;

    if (Object.keys(body).length === 0) return onCancel();

    setSaving(true);
    try {
      await updateEmployee(token, employee.id, body);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Değişiklikler kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card mb-3">
      <div className="card-header bg-transparent d-flex justify-content-between align-items-center">
        <h6 className="mb-0">Çalışanı düzenle: {employee.fullName}</h6>
        <button type="button" className="btn-close" aria-label="Kapat" onClick={onCancel} />
      </div>
      <div className="card-body">
        <form onSubmit={onSubmit} noValidate className="row g-3">
          <div className="col-md-6">
            <label htmlFor="edit-name" className="form-label fw-semibold">Ad soyad</label>
            <input id="edit-name" className="form-control" value={fullName} onChange={(e) => setFullName(e.target.value)} disabled={saving} />
          </div>
          <div className="col-md-6">
            <label htmlFor="edit-email" className="form-label fw-semibold">E-posta</label>
            <input id="edit-email" type="email" className="form-control" value={email} onChange={(e) => setEmail(e.target.value)} disabled={saving} />
            <div className="form-text">Giriş hesabı varsa e-posta orada da güncellenir.</div>
          </div>
          <div className="col-md-4">
            <label htmlFor="edit-title" className="form-label fw-semibold">Unvan</label>
            <input id="edit-title" className="form-control" value={title} onChange={(e) => setTitle(e.target.value)} disabled={saving} />
          </div>
          <div className="col-md-4">
            <label htmlFor="edit-type" className="form-label fw-semibold">Çalışma tipi</label>
            <select id="edit-type" className="form-select" value={workType} onChange={(e) => setWorkType(e.target.value as WorkType)} disabled={saving}>
              {(Object.keys(workTypeLabels) as WorkType[]).map((k) => (
                <option key={k} value={k}>{workTypeLabels[k]}</option>
              ))}
            </select>
          </div>
          <div className="col-md-4">
            <label htmlFor="edit-manager" className="form-label fw-semibold">Yönetici</label>
            <select id="edit-manager" className="form-select" value={managerId} onChange={(e) => setManagerId(e.target.value)} disabled={saving}>
              <option value="">Yok</option>
              {managerOptions.map((m) => (
                <option key={m.id} value={m.id}>{m.fullName}</option>
              ))}
            </select>
          </div>
          <div className="col-md-4">
            <label htmlFor="edit-hired" className="form-label fw-semibold">İşe giriş tarihi</label>
            <input id="edit-hired" type="date" className="form-control" value={hiredAt} onChange={(e) => setHiredAt(e.target.value)} disabled={saving} />
          </div>
          <div className="col-md-4">
            <label htmlFor="edit-status" className="form-label fw-semibold">Durum</label>
            <select id="edit-status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as EmployeeStatus)} disabled={saving}>
              {(Object.keys(employeeStatusLabels) as EmployeeStatus[]).map((k) => (
                <option key={k} value={k}>{employeeStatusLabels[k]}</option>
              ))}
            </select>
            <div className="form-text">Pasif çalışanın giriş hesabı kapanır.</div>
          </div>

          {error && (
            <div className="col-12">
              <div className="alert alert-danger py-2 mb-0" role="alert">{error}</div>
            </div>
          )}

          <div className="col-12 d-flex gap-2">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Kaydediliyor…' : 'Değişiklikleri kaydet'}
            </button>
            <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={saving}>Vazgeç</button>
          </div>
        </form>

        {employee.hasAccount && <ResetPasswordSection token={token} employeeId={employee.id} />}
      </div>
    </div>
  );
}

// İK: çalışanın giriş hesabına geçici parola atar. Parola sohbete veya kayda yazılmaz.
function ResetPasswordSection({ token, employeeId }: { token: string; employeeId: string }) {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onReset() {
    setError(null);
    setMessage(null);
    if (password.length < 8) return setError("Geçici parola en az 8 karakter olmalı.");
    if (!window.confirm("Çalışanın mevcut oturumları kapanacak ve bir sonraki girişte parolasını değiştirmesi istenecek. Devam edilsin mi?")) return;

    setSaving(true);
    try {
      await resetEmployeePassword(token, employeeId, password);
      setMessage("Geçici parola atandı. Parolayı çalışana güvenli bir şekilde iletin.");
      setPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Parola sıfırlanamadı.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-top pt-3 mt-4">
      <h6 className="fw-semibold mb-2">Parola sıfırlama</h6>
      <div className="row g-2 align-items-end">
        <div className="col-md-6">
          <label htmlFor="reset-password" className="form-label small fw-semibold mb-1">Geçici parola</label>
          <input id="reset-password" type="password" autoComplete="new-password" className="form-control" value={password} onChange={(e) => setPassword(e.target.value)} disabled={saving} />
        </div>
        <div className="col-md-6">
          <button type="button" className="btn btn-outline-danger" onClick={onReset} disabled={saving}>
            {saving ? "Sıfırlanıyor…" : "Geçici parola ata"}
          </button>
        </div>
      </div>
      {message && <div className="alert alert-success py-2 small mt-3 mb-0" role="status">{message}</div>}
      {error && <div className="alert alert-danger py-2 small mt-3 mb-0" role="alert">{error}</div>}
    </div>
  );
}
