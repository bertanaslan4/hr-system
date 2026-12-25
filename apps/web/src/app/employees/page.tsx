'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AppShell } from '../../components/app-shell';
import { clearSession } from '../../lib/session';
import { EmployeeForm } from '../../components/employee-form';
import { EmployeeEditForm } from '../../components/employee-edit-form';
import {
  employeeStatusLabels,
  formatHireDate,
  listEmployees,
  workTypeLabels,
  type Employee,
} from '../../lib/employees';
import { errorMessage, isUnauthorized, useRequireSession, useSignOut } from '../../lib/use-session';

export default function EmployeesPage() {
  const router = useRouter();
  const session = useRequireSession();
  const signOut = useSignOut();
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);

  const token = session?.accessToken;
  const [retryKey, setRetryKey] = useState(0);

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
    if (!q) return employees;
    return employees.filter((e) =>
      [e.fullName, e.email, e.title ?? '', e.managerName ?? ''].some((v) =>
        v.toLocaleLowerCase('tr-TR').includes(q),
      ),
    );
  }, [employees, query]);

  if (!session) return null;

  return (
    <AppShell role={session.user.role} active="employees" breadcrumb="Çalışanlar" onLogout={signOut}>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3">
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
          {session.user.role === 'hr' && !showForm && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>
              <i className="fa-solid fa-user-plus me-1" aria-hidden="true" /> Çalışan ekle
            </button>
          )}
        <span className="small text-body-secondary">
          {session.user.role === 'employee'
            ? 'Kendiniz ve doğrudan ekibiniz'
            : 'Şirketteki tüm çalışanlar'}
        </span>
        </div>
      </div>

      {editing && token && employees && (
        <EmployeeEditForm
          key={editing.id}
          token={token}
          employee={editing}
          managers={employees}
          onSaved={() => {
            setEditing(null);
            setRetryKey((k) => k + 1);
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      {showForm && token && employees && (
        <EmployeeForm
          token={token}
          managers={employees}
          onCreated={() => {
            setShowForm(false);
            setRetryKey((k) => k + 1);
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      <div className="card">
        <div className="card-header d-flex align-items-center justify-content-between border-0 pb-0">
          <h6>Çalışanlar</h6>
        </div>
        {loadError && (
          <div className="card-body d-flex align-items-center justify-content-between gap-3">
            <span className="text-danger">{loadError}</span>
            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setRetryKey((k) => k + 1)}>
              Tekrar dene
            </button>
          </div>
        )}
        {!loadError && employees === null && <div className="card-body text-body-secondary">Yükleniyor…</div>}
        {!loadError && employees !== null && visible.length === 0 && (
          <div className="card-body text-body-secondary">Eşleşen çalışan yok.</div>
        )}
        {!loadError && visible.length > 0 && (
          <div className="card-body px-1 pt-2 pb-2"><div className="table-responsive">
            <table className="table table-sm table-row-rounded align-middle">
              <thead className="table-light">
                <tr>
                  <th scope="col">Ad soyad</th>
                  <th scope="col">Unvan</th>
                  <th scope="col">Çalışma tipi</th>
                  <th scope="col">Yönetici</th>
                  <th scope="col">İşe giriş</th>
                  <th scope="col">Durum</th>
                  {session.user.role !== 'boss' && <th scope="col" aria-label="İşlemler" />}
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div className="fw-semibold">{e.fullName}</div>
                      <div className="small text-body-secondary">{e.email}</div>
                    </td>
                    <td>{e.title ?? '—'}</td>
                    <td>{workTypeLabels[e.workType]}</td>
                    <td>{e.managerName ?? '—'}</td>
                    <td>{formatHireDate(e.hiredAt)}</td>
                    <td>
                      <span
                        className={`badge rounded-pill ${
                          e.status === 'active' ? 'bg-success-subtle text-success-emphasis' : 'bg-secondary-subtle text-secondary-emphasis'
                        }`}
                      >
                        {employeeStatusLabels[e.status]}
                      </span>
                    </td>
                    {session.user.role !== 'boss' && (
                      <td className="text-end text-nowrap">
                        {(session.user.role === 'hr' || e.id === session.user.employeeId) && (
                          <Link href={`/employees/${e.id}`} className="btn btn-outline-primary btn-sm me-1">
                            Detay
                          </Link>
                        )}
                        {session.user.role === 'hr' && (
                          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => { setShowForm(false); setEditing(e); }}>
                            Düzenle
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
