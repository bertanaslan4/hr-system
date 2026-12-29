'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AppShell } from '../../components/app-shell';
import { AuthImage } from '../../components/auth-image';
import { EmployeeEditForm } from '../../components/employee-edit-form';
import { EmployeeForm } from '../../components/employee-form';
import { Modal } from '../../components/modal';
import { clearSession } from '../../lib/session';
import { employeePhotoPath, initials } from '../../lib/photos';
import { downloadEmployeesCsv } from '../../lib/exports';
import {
  employeeStatusLabels,
  formatHireDate,
  listEmployees,
  workTypeLabels,
  type Employee,
} from '../../lib/employees';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

type Notice = { type: 'success' | 'warning' | 'danger'; text: string };

export default function EmployeesPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [tab, setTab] = useState<'active' | 'former'>('active');

  const token = session?.accessToken;

  async function exportCsv() {
    if (!token) return;
    try {
      await downloadEmployeesCsv(token);
    } catch (err) {
      if (isUnauthorized(err)) {
        clearSession();
        router.replace('/login');
        return;
      }
      setNotice({ type: 'warning', text: errorMessage(err, 'CSV indirilemedi.') });
    }
  }
  const role = session?.user.role;
  const isHr = role === 'hr';

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoadError(null);
    listEmployees(token)
      .then((list) => {
        if (!cancelled) setEmployees(list);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isUnauthorized(err)) {
          clearSession();
          router.replace('/login');
          return;
        }
        setLoadError(errorMessage(err, 'Çalışanlar yüklenemedi.'));
      });
    return () => {
      cancelled = true;
    };
  }, [token, retryKey, router]);

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    if (!employees) return [];
    const inTab = employees.filter((e) => (tab === 'former' ? e.status === 'inactive' : e.status === 'active'));
    if (!q) return inTab;
    return inTab.filter((e) =>
      [e.fullName, e.email, e.title ?? '', e.managerName ?? ''].some((v) =>
        v.toLocaleLowerCase('tr-TR').includes(q),
      ),
    );
  }, [employees, query, tab]);

  const counts = {
    active: (employees ?? []).filter((e) => e.status === 'active').length,
    former: (employees ?? []).filter((e) => e.status === 'inactive').length,
  };

  if (!session) return null;

  return (
    <AppShell role={session.user.role} active="employees" breadcrumb="Çalışanlar" onLogout={signOut}>
      <div className="app-page-head d-flex flex-wrap gap-3 align-items-center justify-content-between mb-3">
        <input
          type="search"
          className="form-control"
          style={{ maxWidth: 360 }}
          placeholder="Ad, e-posta, unvan veya yönetici ara"
          aria-label="Çalışan ara"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="d-flex align-items-center gap-3">
          <span className="small text-body-secondary">
            {role === 'employee' ? 'Kendiniz ve doğrudan ekibiniz' : 'Şirketteki tüm çalışanlar'}
          </span>
          {isHr && (
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => void exportCsv()}>
              <i className="fa-solid fa-file-csv me-1" aria-hidden="true" /> CSV indir
            </button>
          )}
          {isHr && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>
              <i className="fa-solid fa-user-plus me-1" aria-hidden="true" /> Çalışan ekle
            </button>
          )}
        </div>
      </div>

      <ul className="nav nav-pills mb-3" role="tablist">
        <li className="nav-item">
          <button type="button" role="tab" aria-selected={tab === 'active'} className={`nav-link ${tab === 'active' ? 'active' : ''}`} onClick={() => setTab('active')}>
            Aktif çalışanlar <span className="badge text-bg-light ms-1">{counts.active}</span>
          </button>
        </li>
        <li className="nav-item">
          <button type="button" role="tab" aria-selected={tab === 'former'} className={`nav-link ${tab === 'former' ? 'active' : ''}`} onClick={() => setTab('former')}>
            Eski çalışanlar <span className="badge text-bg-light ms-1">{counts.former}</span>
          </button>
        </li>
      </ul>

      {notice && (
        <div className={`alert alert-${notice.type} d-flex justify-content-between align-items-center`} role="alert">
          <span>{notice.text}</span>
          <button type="button" className="btn-close" aria-label="Kapat" onClick={() => setNotice(null)} />
        </div>
      )}

      {loadError && (
        <div className="card mb-3">
          <div className="card-body d-flex align-items-center justify-content-between gap-3">
            <span className="text-danger">{loadError}</span>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setRetryKey((k) => k + 1)}>
              Tekrar dene
            </button>
          </div>
        </div>
      )}

      {!loadError && employees === null && <div className="text-body-secondary">Yükleniyor…</div>}
      {!loadError && employees !== null && visible.length === 0 && (
        <div className="card"><div className="card-body text-body-secondary">Eşleşen çalışan yok.</div></div>
      )}

      <div className="row">
        {visible.map((e) => (
          <div className="col-xxl-3 col-lg-4 col-md-6 mb-4" key={e.id}>
            <div className="card h-100">
              <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0 p-3">
                <span
                  className={`badge ${
                    e.status === 'active' ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'
                  }`}
                >
                  {employeeStatusLabels[e.status]}
                </span>
                {isHr && (
                  <button
                    type="button"
                    className="btn btn-white btn-sm btn-shadow btn-icon"
                    aria-label={`${e.fullName} düzenle`}
                    title="Düzenle"
                    onClick={() => {
                      setShowForm(false);
                      setEditing(e);
                    }}
                  >
                    <i className="fa-solid fa-pen" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="card-body p-2 pt-0 d-flex flex-column">
                <div className="text-center mb-3">
                  <div
                    className="avatar avatar-xxl rounded-4 mx-auto mb-3 d-flex align-items-center justify-content-center overflow-hidden bg-primary-subtle text-primary fw-bold fs-3"
                  >
                    {token && e.hasPhoto ? (
                      <AuthImage
                        token={token}
                        path={employeePhotoPath(e.id)}
                        alt={e.fullName}
                        className="w-100 h-100 object-fit-cover"
                        fallback={initials(e.fullName)}
                      />
                    ) : (
                      initials(e.fullName)
                    )}
                  </div>
                  <h5 className="mb-0 fw-bold">{e.fullName}</h5>
                  <p className="text-primary mb-0">{e.title ?? '—'}</p>
                </div>
                <div className="p-3 bg-light rounded mt-auto">
                  <div className="d-flex gap-3">
                    <div className="w-50">
                      <span className="text-1xs">Çalışma tipi</span>
                      <h6 className="mb-0">{workTypeLabels[e.workType]}</h6>
                    </div>
                    <div className="w-50">
                      <span className="text-1xs">İşe giriş</span>
                      <h6 className="mb-0">{formatHireDate(e.hiredAt)}</h6>
                    </div>
                  </div>
                  <hr className="border-dashed" />
                  <div className="d-grid gap-2 small text-truncate">
                    <span>
                      <i className="fa-solid fa-envelope me-2 text-primary" aria-hidden="true" />
                      {e.email}
                    </span>
                    <span>
                      <i className="fa-solid fa-user-tie me-2 text-primary" aria-hidden="true" />
                      {e.managerName ?? 'Yönetici yok'}
                    </span>
                  </div>
                </div>
                {(isHr || e.id === session.user.employeeId) && (
                  <Link href={`/employees/${e.id}`} className="btn btn-outline-primary btn-sm w-100 mt-3">
                    Detayı görüntüle
                  </Link>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={showForm} title="Yeni çalışan" onClose={() => setShowForm(false)}>
        {token && employees && (
          <EmployeeForm
            token={token}
            managers={employees}
            onCreated={(warning) => {
              setShowForm(false);
              setNotice(warning ? { type: 'warning', text: warning } : { type: 'success', text: 'Çalışan eklendi.' });
              setRetryKey((k) => k + 1);
            }}
            onCancel={() => setShowForm(false)}
          />
        )}
      </Modal>

      <Modal open={editing !== null} title="Çalışanı düzenle" onClose={() => setEditing(null)}>
        {token && employees && editing && (
          <EmployeeEditForm
            key={editing.id}
            token={token}
            employee={editing}
            managers={employees}
            onSaved={() => {
              setEditing(null);
              setNotice({ type: 'success', text: 'Çalışan bilgileri güncellendi.' });
              setRetryKey((k) => k + 1);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>
    </AppShell>
  );
}
