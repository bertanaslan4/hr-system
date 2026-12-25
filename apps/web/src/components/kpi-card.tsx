import type { ReactNode } from 'react';

type KpiCardProps = {
  title: string;
  value: ReactNode;
  badge?: { text: string; tone: 'success' | 'danger' | 'primary' | 'warning' };
  footer?: string;
};

// NexLink şablonunun KPI kartı: başlık, büyük değer, isteğe bağlı rozet ve alt metin.
export function KpiCard({ title, value, badge, footer }: KpiCardProps) {
  return (
    <div className="card h-100">
      <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0">
        <div className="clearfix">
          <h6>{title}</h6>
        </div>
      </div>
      <div className="card-body py-0 d-flex align-items-start justify-content-between">
        <div className="d-flex align-items-center gap-2">
          <h2 className="mb-0">{value}</h2>
          {badge && <span className={`badge badge-sm bg-${badge.tone}-subtle text-${badge.tone}`}>{badge.text}</span>}
        </div>
      </div>
      {footer && (
        <div className="card-footer border-0 pt-0 mt-n1">
          <div className="border-top pb-2" />
          <p className="mb-0">{footer}</p>
        </div>
      )}
    </div>
  );
}
