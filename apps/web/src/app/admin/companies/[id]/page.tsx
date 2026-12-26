import { Suspense } from 'react';
import { AdminCompanyDetailView } from '../../../../components/admin-company-detail-view';

// Parametre istek anında okunur; Suspense sınırı ön-render'ı engellemeden yüklemeyi açar.
async function CompanyContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminCompanyDetailView companyId={id} />;
}

export default function AdminCompanyPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-4">Yükleniyor…</div>}>
      <CompanyContent params={params} />
    </Suspense>
  );
}
