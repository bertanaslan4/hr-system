'use client';

import { useEffect, type ReactNode } from 'react';

type ModalProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  size?: 'md' | 'lg' | 'xl';
  children: ReactNode;
};

// Şablonun modal görünümü (modal, modal-dialog-centered, modal-content). Bootstrap JS gerektirmez;
// Escape tuşu ve arka plana tıklama kapatır.
export function Modal({ open, title, onClose, size = 'lg', children }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
    };
  }, [open, onClose]);

  if (!open) return null;

  const sizeClass = size === 'xl' ? ' modal-xl' : size === 'lg' ? ' modal-lg' : '';

  return (
    <>
      <div className="modal-backdrop fade show" />
      <div
        className="modal fade show d-block"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable${sizeClass}`}>
          <div className="modal-content">
            <div className="modal-header py-3">
              <h5 className="modal-title">{title}</h5>
              <button type="button" className="btn-close" aria-label="Kapat" onClick={onClose} />
            </div>
            <div className="modal-body">{children}</div>
          </div>
        </div>
      </div>
    </>
  );
}
