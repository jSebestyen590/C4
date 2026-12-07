import { describe, expect, it } from 'vitest';
import { kontrastTabelle, rahmenRechteck } from './scanLogik';

describe('rahmenRechteck', () => {
  it('is a centred portrait frame with integer values', () => {
    expect(rahmenRechteck(1000, 2000)).toEqual({ x: 200, y: 100, breite: 600, hoehe: 1800 });
    const r = rahmenRechteck(1281, 721);
    for (const v of Object.values(r)) expect(Number.isInteger(v)).toBe(true);
  });
});

describe('kontrastTabelle', () => {
  it('is the identity for a flat histogram', () => {
    const h = new Array<number>(256).fill(0);
    h[128] = 1000;
    const t = kontrastTabelle(h);
    expect(Array.from(t)).toEqual(Array.from({ length: 256 }, (_, i) => i));
  });

  it('stretches a narrow range to 0-255, monotonic and clamped', () => {
    const h = new Array<number>(256).fill(0);
    for (let i = 100; i <= 200; i++) h[i] = 10;
    const t = kontrastTabelle(h);
    expect(t[0]).toBe(0);
    expect(t[255]).toBe(255);
    expect(t[101]).toBeLessThanOrEqual(5);
    expect(t[199]).toBeGreaterThanOrEqual(250);
    for (let i = 1; i < 256; i++) expect(t[i]!).toBeGreaterThanOrEqual(t[i - 1]!);
  });
});
