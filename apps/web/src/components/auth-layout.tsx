'use client';

import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { BrandLogo } from './brand-logo';

// NexLink kimlik doğrulama düzeni: solda tanıtım paneli, sağda form. Kayıtlı tema (açık/koyu) uygulanır.
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  useEffect(() => {
    document.documentElement.setAttribute('data-bs-theme', window.localStorage.getItem('saha-ik-theme') === 'dark' ? 'dark' : 'light');
  }, []);

  return (
    <div className="page-layout">
      <div className="auth-cover-wrapper">
        <div className="row g-0">
          <div className="col-md-6 order-md-1 d-none d-md-block">
            <div className="auth-cover">
              <div className="clearfix">
                <div className="auth-content">
                  <h1 className="mb-3">
                    <BrandLogo height={96} />
                  </h1>
                  <p>Vardiyalı ve ofis ekipleriniz için izin, onay ve vardiya yönetimi tek ekranda.</p>
                </div>
              </div>
            </div>
          </div>
          <div className="col-md-6 align-self-center">
            <div className="px-3 py-5 p-sm-5 maxw-450px m-auto">
              <div className="text-center mb-5">
                <h5 className="mb-1">{title}</h5>
                <p>{subtitle}</p>
              </div>
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
