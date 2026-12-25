import { Suspense } from 'react';
import { EmployeeDetailView } from '../../../components/employee-detail-view';

// Parametre istek anında okunur; Suspense sınırı ön-render'ı engellemeden yüklemeyi açar.
async function EmployeeDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EmployeeDetailView employeeId={id} />;
}

export default function EmployeeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-4">Yükleniyor…</div>}>
      <EmployeeDetailContent params={params} />
    </Suspense>
  );
}
