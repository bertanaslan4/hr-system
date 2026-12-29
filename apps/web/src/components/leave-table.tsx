'use client';

import { formatRange, statusLabels, type LeaveRequest } from '../lib/leave';

const statusBadge: Record<LeaveRequest['status'], string> = {
  pending: 'bg-warning-subtle text-warning',
  manager_approved: 'bg-info-subtle text-info',
  approved: 'bg-success-subtle text-success',
  rejected: 'bg-danger-subtle text-danger',
  cancelled: 'bg-secondary-subtle text-secondary',
};

type LeaveTableProps = {
  requests: LeaveRequest[];
  busyId: string | null;
  onDecide: (request: LeaveRequest, decision: 'approve' | 'reject') => void;
  onCancel?: (request: LeaveRequest) => void;
};

// NexLink tablo düzeni (card-body px-1 içinde table-sm). Onay düğmeleri yalnızca canDecide olduğunda çıkar.
export function LeaveTable({ requests, busyId, onDecide, onCancel }: LeaveTableProps) {
  return (
    <div className="card-body px-1 pt-2 pb-2">
      <div className="table-responsive">
        <table className="table table-sm table-row-rounded align-middle">
          <thead className="table-light">
            <tr>
              <th scope="col">Çalışan</th>
              <th scope="col">Talep</th>
              <th scope="col">Tarih</th>
              <th scope="col">Durum</th>
              <th scope="col" className="text-end">
                İşlem
              </th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id}>
                <td>
                  <div className="fw-semibold">{r.employeeName}</div>
                  {r.employeeTitle && <div className="small text-body-secondary">{r.employeeTitle}</div>}
                </td>
                <td>
                  <div>{r.leaveTypeName}</div>
                  <div className="small text-body-secondary">{r.days} gün</div>
                </td>
                <td>{formatRange(r.startDate, r.endDate)}</td>
                <td>
                  <span className={`badge ${statusBadge[r.status]}`}>{statusLabels[r.status]}</span>
                </td>
                <td className="text-end">
                  {r.canCancel && onCancel && (
                    <button type="button" disabled={busyId === r.id} onClick={() => onCancel(r)} className="btn btn-outline-secondary btn-sm me-2">
                      İptal et
                    </button>
                  )}
                  {r.canDecide && (
                    <div className="d-inline-flex gap-2">
                      <button type="button" disabled={busyId === r.id} onClick={() => onDecide(r, 'reject')} className="btn btn-outline-danger btn-sm">
                        Reddet
                      </button>
                      <button type="button" disabled={busyId === r.id} onClick={() => onDecide(r, 'approve')} className="btn btn-primary btn-sm">
                        Onayla
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
