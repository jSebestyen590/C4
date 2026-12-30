import { describe, expect, it } from 'vitest';
import { kontingentStand, type KontingentEintragDto } from '@c4/shared';
import { achsenZeiten, kontingentVerlauf } from './kontingentVerlauf';

const eintrag = (minute: number, typ: 'einzahlung' | 'verbrauch', betragCent: number) =>
  ({
    typ,
    betragCent,
    erstelltAm: `2026-12-30T18:${String(minute).padStart(2, '0')}:00Z`,
  }) as KontingentEintragDto;

describe('kontingentVerlauf', () => {
  it('sums up the consumption without deposits, Storno rows at their own time', () => {
    const eintraege = [
      eintrag(0, 'einzahlung', 1000),
      eintrag(1, 'verbrauch', 150),
      eintrag(2, 'verbrauch', 250),
      eintrag(3, 'einzahlung', 500),
      eintrag(4, 'verbrauch', -150),
    ];
    // The API returns the newest first.
    const punkte = kontingentVerlauf([...eintraege].reverse());
    expect(punkte.map((p) => p.cent)).toEqual([150, 400, 250]);
    expect(punkte.map((p) => p.aenderungCent)).toEqual([150, 250, -150]);
    expect(punkte[0]?.x).toBe(Date.parse('2026-12-30T18:01:00Z'));
    expect(punkte.at(-1)?.cent).toBe(kontingentStand(eintraege, []).verbrauchtCent);
  });

  it('is empty without consumption', () => {
    expect(kontingentVerlauf([eintrag(0, 'einzahlung', 1000)])).toEqual([]);
  });
});

describe('achsenZeiten', () => {
  const minute = (ms: number) => String(Math.floor(ms / 60_000));

  it('spreads five times evenly', () => {
    expect(achsenZeiten(0, 240_000, minute)).toEqual([0, 60_000, 120_000, 180_000, 240_000]);
  });

  it('leaves out repeated labels', () => {
    expect(achsenZeiten(0, 80_000, minute)).toEqual([0, 60_000]);
    expect(achsenZeiten(5, 5, minute)).toEqual([5]);
  });
});
