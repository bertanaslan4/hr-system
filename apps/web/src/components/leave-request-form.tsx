'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { createLeaveRequest, listLeaveTypes, localTodayIso, type LeaveTypeOption } from '../lib/leave';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

type LeaveRequestFormProps = {
  token: string;
  onCreated: () => void;
  onCancel: () => void;
};

// Çalışanın yeni izin talebi formu. Kurallar (bakiye, çakışma, çalışma günü) sunucuda kontrol edilir; hata mesajı gösterilir.
export function LeaveRequestForm({ token, onCreated, onCancel }: LeaveRequestFormProps) {
  const today = localTodayIso();
  const [types, setTypes] = useState<LeaveTypeOption[] | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listLeaveTypes(token)
      .then((list) => {
        if (cancelled) return;
        setTypes(list);
        if (list[0]) setLeaveTypeId(list[0].id);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'İzin türleri yüklenemedi.');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const selected = types?.find((t) => t.id === leaveTypeId);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!leaveTypeId) return setError('İzin türü seçin.');
    if (!dateRe.test(startDate) || !dateRe.test(endDate)) return setError('Başlangıç ve bitiş tarihi zorunlu.');
    if (endDate < startDate) return setError('Bitiş tarihi başlangıçtan önce olamaz.');

    setSaving(true);
    try {
      await createLeaveRequest(token, {
        leaveTypeId,
        startDate,
        endDate,
        reason: reason.trim() || undefined,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Talep oluşturulamadı.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card mb-3">
      <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0">
        <h6>Yeni izin talebi</h6>
        <button type="button" className="btn-close" aria-label="Kapat" onClick={onCancel} />
      </div>
      <div className="card-body">
        {types === null && !error && <p className="text-body-secondary mb-0">Yükleniyor…</p>}
        {types !== null && (
          <form onSubmit={onSubmit} noValidate className="row g-3">
            <div className="col-md-4">
              <label htmlFor="lr-type" className="form-label">İzin türü</label>
              <select id="lr-type" className="form-select" value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} disabled={saving}>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.remainingDays !== null ? ` (kalan ${t.remainingDays} gün)` : ''}
                  </option>
                ))}
              </select>
              {selected && (
                <div className="form-text">
                  {selected.excludeNonWorkingDays ? 'Hafta sonu ve resmi tatiller düşülür.' : 'Takvim günleri sayılır.'}
                </div>
              )}
            </div>
            <div className="col-md-3">
              <label htmlFor="lr-start" className="form-label">Başlangıç</label>
              <input id="lr-start" type="date" className="form-control" value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={saving} />
            </div>
            <div className="col-md-3">
              <label htmlFor="lr-end" className="form-label">Bitiş</label>
              <input id="lr-end" type="date" className="form-control" value={endDate} onChange={(e) => setEndDate(e.target.value)} disabled={saving} />
            </div>
            <div className="col-md-12">
              <label htmlFor="lr-reason" className="form-label">Açıklama (isteğe bağlı)</label>
              <input id="lr-reason" className="form-control" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} disabled={saving} />
            </div>
            {error && (
              <div className="col-12">
                <div className="alert alert-danger py-2 mb-0" role="alert">{error}</div>
              </div>
            )}
            <div className="col-12 d-flex gap-2">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Gönderiliyor…' : 'Talebi gönder'}
              </button>
              <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={saving}>Vazgeç</button>
            </div>
          </form>
        )}
        {types === null && error && <div className="alert alert-danger py-2 mb-0" role="alert">{error}</div>}
      </div>
    </div>
  );
}
