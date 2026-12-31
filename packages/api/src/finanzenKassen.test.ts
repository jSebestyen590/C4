import { describe, expect, it } from 'vitest';
import { abgerechneteBetraege } from './finanzenKassen';

describe('abgerechneteBetraege', () => {
  const z = (kontoId: string, buchungId: string | null, betragCent: number, min: number) => ({
    kontoId,
    buchungId,
    betragCent,
    erstelltAm: new Date(2027, 0, 1, 0, min),
  });

  it('sums all active Abrechnungen of a Kasse for the event', () => {
    const r = abgerechneteBetraege([z('k1', 'b1', 1000, 1), z('k1', 'b2', 500, 2)], new Set());
    expect(r.get('k1')).toBe(1500);
  });

  it('ignores a reversed Abrechnung', () => {
    const r = abgerechneteBetraege(
      [z('k1', 'b1', 1000, 1), z('k1', 'b2', 500, 2), z('k2', 'b3', 70, 3)],
      new Set(['b2']),
    );
    expect(r.get('k1')).toBe(1000);
    expect(r.get('k2')).toBe(70);
  });

  it('has no entry for a Kasse whose Abrechnungen are all reversed', () => {
    expect(abgerechneteBetraege([z('k1', 'b1', 1000, 1)], new Set(['b1'])).has('k1')).toBe(false);
  });
});
