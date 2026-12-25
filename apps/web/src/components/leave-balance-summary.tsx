'use client';

import { useEffect, useState } from 'react';
import { apiRequest, ApiError } from '../lib/api';
import { localTodayIso } from '../lib/leave';
import type { LeaveBalanceRow } from '../lib/leave-balances';

// Çalışanın bu yılki izin bakiyesi (salt okunur). Bakiye tanımlı olmayan türler gösterilmez.
export function LeaveBalanceSummary({ token }: { token: string }) {
  const [rows, setRows] = useState<LeaveBalanceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const year = localTodayIso().slice(0, 4);
    apiRequest<LeaveBalanceRow[]>(`/leave-balances/me?year=${year}`, { token })
      .then(setRows)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Bakiye yüklenemedi.'));
  }, [token]);

  if (error) return null;
  const visible = (rows ?? []).filter((r) => r.hasRecord);
  if (rows && visible.length === 0) return null;

  return (
    <div className="card mb-3">
      <div className="card-header border-0 pb-0">
        <h6>Bu yılki izin bakiyem</h6>
      </div>
      <div className="card-body">
        {rows === null && <p className="text-body-secondary mb-0">Yükleniyor…</p>}
        <div className="row g-3">
          {visible.map((r) => (
            <div key={r.leaveTypeId} className="col-md-4">
              <div className="border rounded p-3 h-100">
                <div className="small text-body-secondary">{r.leaveTypeName}</div>
                <div className="h4 mb-1">{r.remainingDays} gün</div>
                <div className="small text-body-secondary">
                  Toplam {r.totalDays} · kullanılan {r.usedDays} · bekleyen {r.pendingDays}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
