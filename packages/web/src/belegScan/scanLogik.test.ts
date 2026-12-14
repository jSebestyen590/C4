import { describe, expect, it } from 'vitest';
import {
  begrenzteGroesse,
  kontrastTabelle,
  rahmenRechteck,
  zuschnittPixel,
  zuschnittRelativ,
} from './scanLogik';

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

describe('zuschnitt', () => {
  it('converts relative to clamped integer pixels', () => {
    expect(zuschnittPixel({ x: 0.1, y: 0.25, breite: 0.5, hoehe: 0.5 }, 1000, 400)).toEqual({
      x: 100,
      y: 100,
      breite: 500,
      hoehe: 200,
    });
    expect(zuschnittPixel({ x: 0.9, y: 0.9, breite: 0.5, hoehe: 0.5 }, 1000, 400)).toEqual({
      x: 900,
      y: 360,
      breite: 100,
      hoehe: 40,
    });
    expect(zuschnittPixel({ x: 2, y: 2, breite: 0, hoehe: 0 }, 10, 10)).toEqual({
      x: 9,
      y: 9,
      breite: 1,
      hoehe: 1,
    });
  });

  it('round-trips pixels and relative values', () => {
    const px = { x: 100, y: 50, breite: 300, hoehe: 200 };
    const rel = zuschnittRelativ(px, 1000, 400);
    expect(zuschnittPixel(rel, 1000, 400)).toEqual(px);
  });
});

describe('begrenzteGroesse', () => {
  it('keeps sizes within the limit and scales larger ones proportionally', () => {
    expect(begrenzteGroesse(4000, 3000)).toEqual({ breite: 4000, hoehe: 3000 });
    const g = begrenzteGroesse(6000, 6000);
    expect(g.breite * g.hoehe).toBeLessThanOrEqual(16_000_000);
    expect(g.breite).toBe(g.hoehe);
  });
});
