'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from './api';
import { getSession, type Role } from './session';

// Şirket modülleri (API ile aynı anahtarlar). Süper admin şirket bazında açıp kapatır.
export type ModuleKey =
  | 'employees'
  | 'leave'
  | 'shifts'
  | 'attendance'
  | 'calendar'
  | 'assets'
  | 'documents'
  | 'holidays'
  | 'audit';

export type ModuleState = { key: ModuleKey; enabled: boolean; core: boolean };

export const MODULE_LABELS: Record<ModuleKey, string> = {
  employees: 'Çalışanlar',
  leave: 'İzin ve onay',
  shifts: 'Vardiya',
  attendance: 'Puantaj',
  calendar: 'Takvim',
  assets: 'Zimmet',
  documents: 'Belgeler',
  holidays: 'Resmi tatiller',
  audit: 'Denetim kaydı',
};

export const fetchModules = (token: string) => apiRequest<ModuleState[]>('/modules', { token });

// Oturumdaki şirketin açık modülleri. Yükleniene kadar null; süper admin için her zaman null (modül menüsü yok).
export function useEnabledModules(role: Role | undefined): Set<ModuleKey> | null {
  const [enabled, setEnabled] = useState<Set<ModuleKey> | null>(null);
  useEffect(() => {
    const session = getSession();
    if (!session || !role || role === 'platform_admin') return;
    let cancelled = false;
    fetchModules(session.accessToken)
      .then((list) => {
        if (!cancelled) setEnabled(new Set(list.filter((m) => m.enabled).map((m) => m.key)));
      })
      .catch(() => {
        // Modül listesi alınamazsa menü tam açık kalır; API her modül uç noktasında ayrıca denetler.
      });
    return () => {
      cancelled = true;
    };
  }, [role]);
  return enabled;
}
