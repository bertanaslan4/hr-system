'use client';

import { useMemo } from 'react';
import { ApexChart } from './apex-chart';
import { approvedDaysByMonth, monthLabels, statusCounts } from '../lib/leave-stats';
import type { LeaveRequest } from '../lib/leave';

const colors = { pending: '#f59e0b', approved: '#22c55e', rejected: '#ef4444', cancelled: '#94a3b8', primary: '#4f46e5' };
const statusColor: Record<string, string> = { pending: colors.pending, manager_approved: colors.pending, approved: colors.approved, rejected: colors.rejected, cancelled: colors.cancelled };

// Overview'daki iki grafik: durum dağılımı (halka) ve aylık onaylı izin günleri (çubuk).
export function LeaveCharts({ requests, year }: { requests: LeaveRequest[]; year: string }) {
  const counts = useMemo(() => statusCounts(requests), [requests]);
  const monthly = useMemo(() => approvedDaysByMonth(requests, year), [requests, year]);
  const total = counts.reduce((sum, c) => sum + c.count, 0);

  const donutBuild = useMemo(
    () => (dark: boolean) => ({
      chart: { type: 'donut' as const, background: 'transparent' },
      series: counts.map((c) => c.count),
      labels: counts.map((c) => c.label),
      colors: counts.map((c) => statusColor[c.status]),
      legend: { position: 'bottom' as const, labels: { colors: dark ? '#cbd5e1' : '#475569' } },
      dataLabels: { enabled: false },
      stroke: { colors: [dark ? '#1e293b' : '#ffffff'] },
      plotOptions: { pie: { donut: { size: '68%' } } },
      tooltip: { theme: (dark ? 'dark' : 'light') as 'dark' | 'light' },
    }),
    [counts],
  );

  const barBuild = useMemo(
    () => (dark: boolean) => ({
      chart: { type: 'bar' as const, background: 'transparent' },
      series: [{ name: 'Onaylı izin günü', data: monthly }],
      xaxis: { categories: monthLabels, labels: { style: { colors: dark ? '#94a3b8' : '#64748b' } } },
      yaxis: { labels: { style: { colors: dark ? '#94a3b8' : '#64748b' } }, forceNiceScale: true },
      colors: [colors.primary],
      plotOptions: { bar: { borderRadius: 4, columnWidth: '45%' } },
      grid: { borderColor: dark ? '#334155' : '#e2e8f0' },
      dataLabels: { enabled: false },
      tooltip: { theme: (dark ? 'dark' : 'light') as 'dark' | 'light' },
    }),
    [monthly],
  );

  return (
    <div className="row g-3 mb-4">
      <div className="col-lg-5">
        <div className="card h-100">
          <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0">
            <h6>İzin durumu dağılımı</h6>
            <span className="small text-body-secondary">{total} talep</span>
          </div>
          <div className="card-body">
            {total === 0 ? (
              <p className="text-body-secondary mb-0">Henüz talep yok.</p>
            ) : (
              <ApexChart build={donutBuild} height={260} label="İzin talepleri durum dağılımı" />
            )}
          </div>
        </div>
      </div>
      <div className="col-lg-7">
        <div className="card h-100">
          <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0">
            <h6>Aylık onaylı izin günleri ({year})</h6>
            <span className="small text-body-secondary">Başlangıç tarihine göre</span>
          </div>
          <div className="card-body">
            <ApexChart build={barBuild} height={260} label={`${year} yılı aylık onaylı izin günleri`} />
          </div>
        </div>
      </div>
    </div>
  );
}
