'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage, isUnauthorized } from './use-session';
import { approveLeaveRequest, cancelLeaveRequest, listLeaveRequests, rejectLeaveRequest, type LeaveRequest } from './leave';
import { clearSession, type Session } from './session';

// İzin talepleri: yükleme, yenileme ve onay/red. Oturum süresi dolarsa giriş ekranına döner.
// active=false iken istek atılmaz (örn. izin modülü şirkette kapalıyken).
export function useLeaveRequests(session: Session | null, active = true) {
  const router = useRouter();
  const [requests, setRequests] = useState<LeaveRequest[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const token = session?.accessToken;

  const expire = useCallback(() => {
    clearSession();
    router.replace('/login');
  }, [router]);

  const reload = useCallback(async () => {
    if (!token || !active) return;
    setLoadError(null);
    try {
      setRequests(await listLeaveRequests(token));
    } catch (err) {
      if (isUnauthorized(err)) return expire();
      setLoadError(errorMessage(err, 'Talepler yüklenemedi.'));
    }
  }, [token, expire, active]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const decide = useCallback(
    async (request: LeaveRequest, decision: 'approve' | 'reject') => {
      if (!token) return;
      setBusyId(request.id);
      setActionError(null);
      try {
        if (decision === 'approve') await approveLeaveRequest(token, request.id);
        else await rejectLeaveRequest(token, request.id);
        await reload();
      } catch (err) {
        if (isUnauthorized(err)) return expire();
        setActionError(errorMessage(err, 'İşlem tamamlanamadı.'));
      } finally {
        setBusyId(null);
      }
    },
    [token, reload, expire],
  );

  // Talep sahibi kendi talebini iptal eder; onay istenir.
  const cancel = useCallback(
    async (request: LeaveRequest) => {
      if (!token) return;
      if (!window.confirm('Bu izin talebini iptal etmek istediğinize emin misiniz?')) return;
      setBusyId(request.id);
      setActionError(null);
      try {
        await cancelLeaveRequest(token, request.id);
        await reload();
      } catch (err) {
        if (isUnauthorized(err)) return expire();
        setActionError(errorMessage(err, 'İzin iptal edilemedi.'));
      } finally {
        setBusyId(null);
      }
    },
    [token, reload, expire],
  );

  return { requests, loadError, busyId, actionError, reload, decide, cancel };
}
