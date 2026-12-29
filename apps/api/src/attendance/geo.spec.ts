import { describe, expect, it } from 'vitest';
import { distanceMeters } from './geo.js';

describe('distanceMeters', () => {
  it('is zero for the same point', () => {
    expect(distanceMeters({ latitude: 41.0082, longitude: 28.9784 }, { latitude: 41.0082, longitude: 28.9784 })).toBe(0);
  });

  it('measures one degree of latitude as about 111 km', () => {
    const d = distanceMeters({ latitude: 40, longitude: 29 }, { latitude: 41, longitude: 29 });
    expect(d).toBeGreaterThan(111_000);
    expect(d).toBeLessThan(111_300);
  });

  it('is symmetric', () => {
    const a = { latitude: 41.0082, longitude: 28.9784 };
    const b = { latitude: 39.9334, longitude: 32.8597 };
    expect(distanceMeters(a, b)).toBeCloseTo(distanceMeters(b, a), 6);
  });

  it('puts a point 200 m north of a location at about 200 m', () => {
    const origin = { latitude: 41.0082, longitude: 28.9784 };
    const north = { latitude: 41.0082 + 200 / 111_195, longitude: 28.9784 };
    expect(distanceMeters(origin, north)).toBeGreaterThan(195);
    expect(distanceMeters(origin, north)).toBeLessThan(205);
  });
});
