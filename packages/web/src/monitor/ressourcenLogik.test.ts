import { describe, expect, it } from 'vitest';
import type { MonitorRessourceDto } from '@c4/shared';
import {
  felderAusFormat,
  filtereRessourcen,
  formatAusFeldern,
  formatAusSlider,
  formatGleich,
  monitorVerhaeltnisse,
  sliderAusFormat,
  waehleVerhaeltnis,
} from './ressourcenLogik';

const m = (b: number, h: number) => ({ seitenverhaeltnisBreite: b, seitenverhaeltnisHoehe: h });

describe('monitorVerhaeltnisse', () => {
  it('falls back to 16:9 without monitors', () => {
    expect(monitorVerhaeltnisse([])).toEqual([{ breite: 16, hoehe: 9 }]);
  });
  it('dedupes after reducing and puts the most frequent first', () => {
    const liste = monitorVerhaeltnisse([
      m(4, 3),
      m(1920, 1080),
      m(16, 9),
      m(4, 3),
      m(9, 16),
      m(16, 9),
    ]);
    expect(liste).toEqual([
      { breite: 16, hoehe: 9 },
      { breite: 4, hoehe: 3 },
      { breite: 9, hoehe: 16 },
    ]);
  });
  it('waehleVerhaeltnis falls back to the first', () => {
    const liste = monitorVerhaeltnisse([m(16, 9), m(4, 3)]);
    expect(waehleVerhaeltnis(liste, '4:3')).toEqual({ breite: 4, hoehe: 3 });
    expect(waehleVerhaeltnis(liste, '1:1')).toEqual({ breite: 16, hoehe: 9 });
    expect(waehleVerhaeltnis(liste, null)).toEqual({ breite: 16, hoehe: 9 });
  });
});

describe('slider and format', () => {
  const v169 = { breite: 16, hoehe: 9 };
  it('50 % on 16:9 is 8:9', () => {
    const f = formatAusSlider(50, v169);
    expect(f).toBeCloseTo(8 / 9);
    expect(felderAusFormat(f)).toEqual({ breite: 8, hoehe: 9 });
    expect(sliderAusFormat(f, v169)).toBe(50);
  });
  it('snaps to steps of 5 and clamps to 20..80', () => {
    expect(sliderAusFormat(4 / 3, v169)).toBe(75);
    expect(sliderAusFormat(5, v169)).toBe(80);
    expect(sliderAusFormat(0.2, v169)).toBe(20);
  });
  it('works for portrait monitors', () => {
    const v = { breite: 9, hoehe: 16 };
    const f = formatAusSlider(50, v);
    expect(f).toBeCloseTo(9 / 8);
    expect(sliderAusFormat(f, v)).toBe(50);
  });
  it('formatAusFeldern needs two positive whole numbers', () => {
    expect(formatAusFeldern(4, 3)).toBeCloseTo(4 / 3);
    expect(formatAusFeldern('', 3)).toBeNull();
    expect(formatAusFeldern(0, 3)).toBeNull();
    expect(formatAusFeldern(1.5, 3)).toBeNull();
  });
  it('formatGleich tolerates rounding', () => {
    expect(formatGleich(0.8889, 8 / 9)).toBe(true);
    expect(formatGleich(1, 1.2)).toBe(false);
  });
});

describe('filtereRessourcen', () => {
  const r = (id: string, typId: string, status: MonitorRessourceDto['status']) =>
    ({ id, typId, status }) as MonitorRessourceDto;
  const liste = [r('a', 't1', 'aktiv'), r('b', 't1', 'abgelaufen'), r('c', 't2', 'geplant')];
  it('hides expired by default', () => {
    expect(filtereRessourcen(liste, null, 'offen').map((x) => x.id)).toEqual(['a', 'c']);
  });
  it('filters by type and status', () => {
    expect(filtereRessourcen(liste, 't1', 'alle').map((x) => x.id)).toEqual(['a', 'b']);
    expect(filtereRessourcen(liste, null, 'abgelaufen').map((x) => x.id)).toEqual(['b']);
  });
});
