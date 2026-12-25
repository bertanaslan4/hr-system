'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSession } from '../lib/session';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from '../lib/notifications';

const POLL_MS = 60_000;

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'şimdi';
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} sa önce`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

// Üst çubuktaki zil: okunmamış sayısı, açılır liste, dakikada bir yeniler.
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const token = getSession()?.accessToken;
    if (!token) return;
    try {
      const data = await listNotifications(token);
      setItems(data.items);
      setUnread(data.unreadCount);
      setError(null);
    } catch {
      setError('Bildirimler yüklenemedi.');
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  // Dışarı tıklanınca paneli kapat.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  async function readOne(n: AppNotification) {
    const token = getSession()?.accessToken;
    if (!token || n.readAt) return;
    await markNotificationRead(token, n.id).catch(() => undefined);
    await load();
  }

  async function readAll() {
    const token = getSession()?.accessToken;
    if (!token) return;
    await markAllNotificationsRead(token).catch(() => undefined);
    await load();
  }

  return (
    <div className="position-relative" ref={wrapRef}>
      <button
        type="button"
        className="btn btn-icon btn-action-gray rounded-circle position-relative"
        aria-label={unread > 0 ? `Bildirimler, ${unread} okunmamış` : 'Bildirimler'}
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          if (!open) load();
        }}
      >
        <i className="fa-regular fa-bell" aria-hidden="true" />
        {unread > 0 && (
          <span className="badge bg-danger rounded-pill position-absolute" style={{ top: 0, right: 0, fontSize: 10 }}>
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          className="card shadow position-absolute end-0 mt-2"
          style={{ width: 340, maxHeight: 420, overflowY: 'auto', zIndex: 1050 }}
          role="dialog"
          aria-label="Bildirimler"
        >
          <div className="card-header d-flex align-items-center justify-content-between">
            <h6 className="mb-0">Bildirimler</h6>
            {unread > 0 && (
              <button type="button" className="btn btn-link btn-sm p-0" onClick={readAll}>Tümünü okundu say</button>
            )}
          </div>
          <div className="list-group list-group-flush">
            {error && <div className="p-3 text-danger small">{error}</div>}
            {!error && items.length === 0 && <div className="p-3 text-body-secondary small">Bildirim yok.</div>}
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`list-group-item list-group-item-action text-start ${n.readAt ? '' : 'bg-primary-subtle'}`}
                onClick={() => readOne(n)}
              >
                <div className="d-flex justify-content-between gap-2">
                  <strong className="small">{n.title}</strong>
                  <span className="text-body-secondary small text-nowrap">{timeAgo(n.createdAt)}</span>
                </div>
                <div className="small text-body-secondary">{n.body}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
