'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { type Employee, offboardEmployee } from '../lib/employees';

// İşten çıkış formu. Kayıtlar silinmez; çalışan eski çalışanlar listesine taşınır.
export function OffboardForm({ token, employee, onDone }: { token: string; employee: Employee; onDone: () => void }) {
  // Tarih istemcide, form açıldığında ayarlanır.
  const [terminatedAt, setTerminatedAt] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTerminatedAt(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10));
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!terminatedAt) return setError('Çıkış tarihi zorunlu.');
    setSaving(true);
    try {
      await offboardEmployee(token, employee.id, { terminatedAt, reason: reason.trim() || undefined });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'İşten çıkış kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="d-grid gap-3">
      <p className="mb-0">
        <strong>{employee.fullName}</strong> eski çalışan yapılacak. Bu işlem:
      </p>
      <ul className="small mb-0">
        <li>Giriş hesabını kapatır ve bekleyen izin taleplerini iptal eder.</li>
        <li>Çıkış tarihinden sonraki vardiyaları kaldırır.</li>
        <li>Kayıtları (puantaj, belge, zimmet geçmişi, denetim kaydı) siler, saklar.</li>
      </ul>
      <div className="alert alert-warning py-2 small mb-0">
        Üzerinde açık zimmet veya açık puantaj girişi varsa işlem tamamlanmaz.
      </div>
      <div>
        <label htmlFor="off-date" className="form-label">Çıkış tarihi</label>
        <input id="off-date" type="date" className="form-control" value={terminatedAt} onChange={(e) => setTerminatedAt(e.target.value)} disabled={saving} />
      </div>
      <div>
        <label htmlFor="off-reason" className="form-label">Neden (isteğe bağlı)</label>
        <input id="off-reason" className="form-control" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} disabled={saving} placeholder="Ör. Kendi isteğiyle ayrıldı" />
      </div>
      {error && <div className="alert alert-danger py-2 mb-0" role="alert">{error}</div>}
      <button type="submit" className="btn btn-danger" disabled={saving}>{saving ? 'Kaydediliyor…' : 'İşten çıkışı kaydet'}</button>
    </form>
  );
}
