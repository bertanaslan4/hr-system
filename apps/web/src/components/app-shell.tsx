'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import type { Role } from '../lib/session';
import { BrandLogo } from './brand-logo';
import { NotificationBell } from './notification-bell';

const roleLabels: Record<Role, string> = {
  hr: 'İK',
  employee: 'Çalışan',
  boss: 'Patron (salt okunur)',
  platform_admin: 'Süper admin',
};

export type NavKey =
  | 'overview'
  | 'employees'
  | 'leave'
  | 'shifts'
  | 'attendance'
  | 'audit'
  | 'calendar'
  | 'assets'
  | 'documents'
  | 'balances'
  | 'holidays'
  | 'admin';

const navItems: {
  key: NavKey;
  href: string;
  label: string;
  icon: string;
  hrOnly?: boolean;
  platformOnly?: boolean;
  hideFromBoss?: boolean;
}[] = [
  { key: 'overview', href: '/', label: 'Genel bakış', icon: 'fa-chart-pie' },
  { key: 'employees', href: '/employees', label: 'Çalışanlar', icon: 'fa-users' },
  { key: 'leave', href: '/leave', label: 'İzin ve onay', icon: 'fa-calendar-check' },
  { key: 'shifts', href: '/shifts', label: 'Vardiya', icon: 'fa-clock' },
  { key: 'attendance', href: '/attendance', label: 'Puantaj', icon: 'fa-user-clock' },
  { key: 'calendar', href: '/calendar', label: 'Takvim', icon: 'fa-calendar-days' },
  { key: 'assets', href: '/assets', label: 'Zimmet', icon: 'fa-laptop' },
  { key: 'documents', href: '/documents', label: 'Belgeler', icon: 'fa-folder-open', hideFromBoss: true },
  { key: 'balances', href: '/balances', label: 'İzin bakiyeleri', icon: 'fa-scale-balanced', hrOnly: true },
  { key: 'holidays', href: '/holidays', label: 'Resmi tatiller', icon: 'fa-umbrella-beach', hrOnly: true },
  { key: 'audit', href: '/audit-logs', label: 'Denetim kaydı', icon: 'fa-clipboard-list', hrOnly: true },
  { key: 'admin', href: '/admin', label: 'Süper admin', icon: 'fa-shield-halved', platformOnly: true },
];

const THEME_KEY = 'saha-ik-theme';

type AppShellProps = {
  role: Role;
  active: NavKey;
  breadcrumb: string;
  onLogout: () => void;
  children: ReactNode;
};

// NexLink şablonunun düzeni: üst çubuk, ikon sekmeleri + menü paneli, sayfa başlığı ve altbilgi.
// Tema seçimi (açık/koyu) tarayıcıda saklanır; 1200px altında menü paneli açılır/kapanır.
export function AppShell({ role, active, breadcrumb, onLogout, children }: AppShellProps) {
  // Süper admin yalnızca kendi paneli menüsünü görür; diğer roller bu öğeleri görmez.
  const visibleItems = navItems.filter((item) =>
    role === 'platform_admin'
      ? item.platformOnly
      : !item.platformOnly && (!item.hrOnly || role === 'hr') && !(item.hideFromBoss && role === 'boss'),
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    setTheme(saved);
    document.documentElement.setAttribute('data-bs-theme', saved);
    // Template gibi: geniş ekranda menü paneli tam (etiketli) modda, dar ekranda gizli başlar.
    const applySidebar = () => {
      if (window.innerWidth >= 1191) document.documentElement.setAttribute('data-app-sidebar', 'full');
      else document.documentElement.removeAttribute('data-app-sidebar');
    };
    applySidebar();
    window.addEventListener('resize', applySidebar);
    return () => window.removeEventListener('resize', applySidebar);
  }, []);

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.setAttribute('data-bs-theme', next);
    window.localStorage.setItem(THEME_KEY, next);
  }

  return (
    <div className="page-layout">
      <header className="app-header">
        <div className="app-header-inner">
          <button
            type="button"
            className={`app-toggler${menuOpen ? ' active' : ''}`}
            aria-label="Menüyü aç veya kapat"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <i className="fa-solid fa-bars" aria-hidden="true" />
          </button>
          <div className="app-header-start d-flex align-items-center gap-2">
            <Link href="/" aria-label="b-HR ana sayfa" className="d-inline-flex align-items-center">
              <BrandLogo height={40} />
            </Link>
            <span className="badge-standard d-none d-lg-inline-block">{roleLabels[role]}</span>
          </div>
          <div className="app-header-end">
            <div className="px-lg-4 px-2 ps-0 d-flex align-items-center">
              <button
                type="button"
                className="btn btn-icon btn-action-gray rounded-circle"
                aria-label={theme === 'light' ? 'Koyu temaya geç' : 'Açık temaya geç'}
                onClick={toggleTheme}
              >
                <i className={`fa-solid ${theme === 'light' ? 'fa-moon' : 'fa-sun'}`} aria-hidden="true" />
              </button>
            </div>
            <div className="vr my-3" />
            <div className="d-flex align-items-center gap-sm-2 gap-0 px-lg-4 px-sm-2 px-1">
              <NotificationBell />
              <Link href="/account/password" className="btn btn-sm btn-outline-primary">Parolamı değiştir</Link>
              <button type="button" className="btn btn-sm btn-primary" onClick={onLogout}>
                <i className="fa-solid fa-right-from-bracket me-1" aria-hidden="true" /> Çıkış yap
              </button>
            </div>
          </div>
        </div>
      </header>

      <aside className={`app-menubar-tabs${menuOpen ? ' open' : ''}`} id="appMenubar" aria-label="Ana menü">
        <div className="app-navbar-brand">
          <span className="navbar-brand-logo fw-bold text-primary fs-4">İK</span>
        </div>
        <div className="app-navbar-tabs">
          <ul className="nav" role="tablist" aria-orientation="vertical">
            {visibleItems.map((item) => {
              const isActive = item.key === active;
              return (
                <li key={item.key} className="nav-item" title={item.label}>
                  <Link
                    href={item.href}
                    className={`menu-link${isActive ? ' active' : ''}`}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <i className={`fa-solid ${item.icon}`} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="app-tab-content">
          <div className="app-content-inner">
            <nav className="app-navbar" aria-label="Modüller">
              <ul className="side-menubar">
                <li className="menu-heading">
                  <span className="menu-label">Modüller</span>
                </li>
                {visibleItems.map((item) => (
                  <li key={item.key} className="menu-item">
                    <Link
                      className={`menu-link${item.key === active ? ' active' : ''}`}
                      href={item.href}
                      aria-current={item.key === active ? 'page' : undefined}
                    >
                      <i className={`fa-solid ${item.icon}`} aria-hidden="true" />
                      <span className="menu-label">{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
      </aside>

      <main className="app-wrapper">
        <div className="container-fluid">
          <div className="app-page-head d-flex align-items-center justify-content-between">
            <nav aria-label="breadcrumb">
              <ol className="breadcrumb mb-0">
                <li className="breadcrumb-item">
                  <Link href="/">
                    <i className="fa-solid fa-house me-1" aria-hidden="true" /> b-HR
                  </Link>
                </li>
                <li className="breadcrumb-item active" aria-current="page">
                  {breadcrumb}
                </li>
              </ol>
            </nav>
          </div>
          {children}
        </div>
      </main>

      <footer className="footer-wrapper bg-body">
        <div className="container-fluid">
          <p className="mb-0 small text-body-secondary text-center text-md-start">© b-HR · Yerel geliştirme sürümü</p>
        </div>
      </footer>
    </div>
  );
}
