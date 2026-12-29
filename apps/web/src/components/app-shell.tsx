'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { MODULE_LABELS, type ModuleKey, useEnabledModules } from '../lib/modules';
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
  | 'company-users'
  | 'work-locations'
  | 'admin';

const navItems: {
  key: NavKey;
  href: string;
  label: string;
  icon: string;
  hrOnly?: boolean;
  platformOnly?: boolean;
  hideFromBoss?: boolean;
  module?: ModuleKey;
}[] = [
  { key: 'overview', href: '/', label: 'Genel bakış', icon: 'fa-chart-pie' },
  { key: 'employees', href: '/employees', label: 'Çalışanlar', icon: 'fa-users', module: 'employees' },
  { key: 'leave', href: '/leave', label: 'İzin ve onay', icon: 'fa-calendar-check', module: 'leave' },
  { key: 'shifts', href: '/shifts', label: 'Vardiya', icon: 'fa-clock', module: 'shifts' },
  { key: 'attendance', href: '/attendance', label: 'Puantaj', icon: 'fa-user-clock', module: 'attendance' },
  { key: 'calendar', href: '/calendar', label: 'Takvim', icon: 'fa-calendar-days', module: 'calendar' },
  { key: 'assets', href: '/assets', label: 'Zimmet', icon: 'fa-laptop', module: 'assets' },
  { key: 'documents', href: '/documents', label: 'Belgeler', icon: 'fa-folder-open', hideFromBoss: true, module: 'documents' },
  { key: 'balances', href: '/balances', label: 'İzin bakiyeleri', icon: 'fa-scale-balanced', hrOnly: true, module: 'leave' },
  { key: 'holidays', href: '/holidays', label: 'Resmi tatiller', icon: 'fa-umbrella-beach', hrOnly: true, module: 'holidays' },
  { key: 'audit', href: '/audit-logs', label: 'Denetim kaydı', icon: 'fa-clipboard-list', hrOnly: true, module: 'audit' },
  { key: 'company-users', href: '/company-users', label: 'Kullanıcılar', icon: 'fa-user-gear', hrOnly: true },
  { key: 'work-locations', href: '/work-locations', label: 'Konumlar', icon: 'fa-location-dot', hrOnly: true, module: 'attendance' },
  { key: 'admin', href: '/admin', label: 'Süper admin', icon: 'fa-shield-halved', platformOnly: true },
];

const THEME_KEY = 'saha-ik-theme';
const SIDEBAR_KEY = 'b-hr-sidebar';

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
  // Şirket modülü kapalıysa menüde görünmez ve sayfası "etkin değil" uyarısı gösterir.
  const enabledModules = useEnabledModules(role);
  const moduleOn = (item: { module?: ModuleKey }) => !enabledModules || !item.module || enabledModules.has(item.module);
  const visibleItems = navItems.filter(
    (item) =>
      (role === 'platform_admin'
        ? item.platformOnly
        : !item.platformOnly && (!item.hrOnly || role === 'hr') && !(item.hideFromBoss && role === 'boss')) &&
      moduleOn(item),
  );
  const activeItem = navItems.find((item) => item.key === active);
  const activeDisabled = !!activeItem && !moduleOn(activeItem);
  // Mobil (<1200px): menü çekmecesi açık/kapalı. Geniş ekran: etiketli panel ile sadece ikon rayı arasında geçiş.
  const [menuOpen, setMenuOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [compact, setCompact] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const drawerOpen = wide ? !compact : menuOpen;

  useEffect(() => {
    const saved = window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    setTheme(saved);
    document.documentElement.setAttribute('data-bs-theme', saved);
    const savedSidebar = window.localStorage.getItem(SIDEBAR_KEY);
    // İlk açılışta 1480px altında ikon rayı, üstünde etiketli panel başlar.
    setCompact(savedSidebar ? savedSidebar === 'mini' : window.innerWidth <= 1480);
    const media = window.matchMedia('(min-width: 1200px)');
    const syncWide = () => setWide(media.matches);
    syncWide();
    media.addEventListener('change', syncWide);
    return () => media.removeEventListener('change', syncWide);
  }, []);

  useEffect(() => {
    if (wide) document.documentElement.setAttribute('data-app-sidebar', compact ? 'mini' : 'full');
    else document.documentElement.removeAttribute('data-app-sidebar');
  }, [wide, compact]);

  function toggleDrawer() {
    if (!wide) {
      setMenuOpen((open) => !open);
      return;
    }
    const nextCompact = !compact;
    setCompact(nextCompact);
    window.localStorage.setItem(SIDEBAR_KEY, nextCompact ? 'mini' : 'full');
  }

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
            className={`app-toggler${drawerOpen ? ' active' : ''}`}
            aria-label="Menüyü aç veya kapat"
            aria-expanded={drawerOpen}
            onClick={toggleDrawer}
          >
            <span />
            <span />
            <span />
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

      <aside className={`app-menubar-tabs${drawerOpen ? ' open' : ''}`} id="appMenubar" aria-label="Ana menü">
        <div className="app-navbar-brand">
          <button
            type="button"
            className="btn p-0 border-0 bg-transparent navbar-brand-logo fw-bold text-primary fs-4"
            aria-label="Menüyü daralt veya genişlet"
            onClick={toggleDrawer}
          >
            İK
          </button>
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
          {activeDisabled && activeItem?.module ? (
            <div className="card">
              <div className="card-body">
                <h6 className="mb-2">{MODULE_LABELS[activeItem.module]} modülü etkin değil</h6>
                <p className="text-body-secondary mb-0">Bu modül şirketiniz için açık değil. Açılması için b-HR ile iletişime geçin.</p>
              </div>
            </div>
          ) : (
            children
          )}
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
