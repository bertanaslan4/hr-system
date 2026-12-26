import { describe, expect, it } from 'vitest';
import { dayMetrics, monthRange } from './attendance.calc.js';

const at = (iso: string) => new Date(iso);

describe('dayMetrics', () => {
  const day = { startTime: '08:00', endTime: '17:00' };

  it('hesaplar: geç kalma ve fazla mesai', () => {
    // 08:30 giriş, 17:45 çıkış (İstanbul = UTC+3)
    const m = dayMetrics('2026-12-22', at('2026-12-22T05:30:00Z'), at('2026-12-22T14:45:00Z'), day);
    expect(m).toEqual({ workedMinutes: 555, lateMinutes: 30, earlyLeaveMinutes: 0, overtimeMinutes: 45 });
  });

  it('erken çıkışı sayar', () => {
    const m = dayMetrics('2026-12-22', at('2026-12-22T05:00:00Z'), at('2026-12-22T13:30:00Z'), day);
    expect(m.earlyLeaveMinutes).toBe(30);
    expect(m.lateMinutes).toBe(0);
  });

  it('gece vardiyası ertesi güne sarkan çıkışı doğru hesaplar', () => {
    const night = { startTime: '22:00', endTime: '06:00' };
    // 22:10 giriş (D), 06:20 çıkış (D+1)
    const m = dayMetrics('2026-12-22', at('2026-12-22T19:10:00Z'), at('2026-12-23T03:20:00Z'), night);
    expect(m).toEqual({ workedMinutes: 490, lateMinutes: 10, earlyLeaveMinutes: 0, overtimeMinutes: 20 });
  });

  it('vardiya yoksa geç kalma ve fazla mesai sıfırdır', () => {
    const m = dayMetrics('2026-12-22', at('2026-12-22T05:00:00Z'), at('2026-12-22T15:00:00Z'), null);
    expect(m).toEqual({ workedMinutes: 600, lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0 });
  });

  it('açık kayıtta çalışılan süre boştur', () => {
    const m = dayMetrics('2026-12-22', at('2026-12-22T05:30:00Z'), null, day);
    expect(m.workedMinutes).toBeNull();
    expect(m.lateMinutes).toBe(30);
  });
});

describe('monthRange', () => {
  it('şubat ve 31 günlük ayları doğru verir', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});
