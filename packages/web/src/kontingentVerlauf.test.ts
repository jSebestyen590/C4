import { describe, expect, it } from 'vitest';
import {
  kontingentStand,
  type KontingentAbschlussDto,
  type KontingentDetailDto,
  type KontingentEintragDto,
} from '@c4/shared';
import { kontingentStandAnzeige } from './kontingentDaten';
import { achsenZeiten, kontingentVerlauf } from './kontingentVerlauf';

const zeit = (minute: number) => `2026-12-30T18:${String(minute).padStart(2, '0')}:00Z`;

const eintrag = (id: string, minute: number, typ: 'einzahlung' | 'verbrauch', betragCent: number) =>
  ({ id, typ, betragCent, erstelltAm: zeit(minute) }) as KontingentEintragDto;

const abschluss = (
  id: string,
  minute: number,
  art: KontingentAbschlussDto['art'],
  betragCent: number,
  stornoVon: string | null = null,
) => ({ id, art, betragCent, stornoVon, erstelltAm: zeit(minute) }) as KontingentAbschlussDto;

/** Takes the lists oldest first and hands them over like the API: newest first. */
function verlauf(
  art: KontingentDetailDto['art'],
  eintraege: KontingentEintragDto[],
  abschluesse: KontingentAbschlussDto[] = [],
) {
  const punkte = kontingentVerlauf(art, [...eintraege].reverse(), [...abschluesse].reverse());
  const stand = kontingentStand(eintraege, abschluesse);
  // The last point is what the page shows.
  expect(punkte.at(-1)?.cent).toBe(kontingentStandAnzeige({ art, stand }).cent);
  return punkte.map((p) => p.cent);
}

describe('kontingentVerlauf', () => {
  it('runs the Rest of a Vorauszahlung, Storno rows at their own time', () => {
    expect(
      verlauf('vorauszahlung', [
        eintrag('1', 0, 'einzahlung', 1000),
        eintrag('2', 1, 'verbrauch', 150),
        eintrag('3', 2, 'verbrauch', -150),
        eintrag('4', 3, 'einzahlung', 500),
      ]),
    ).toEqual([1000, 850, 1000, 1500]);
  });

  it('sets the Rest to 0 when paid out and restores it on Storno', () => {
    const eintraege = [eintrag('1', 0, 'einzahlung', 1000), eintrag('2', 1, 'verbrauch', 400)];
    const aus = abschluss('a', 2, 'rest_ausgezahlt', 600);
    expect(verlauf('vorauszahlung', eintraege, [aus])).toEqual([1000, 600, 0]);
    const storno = abschluss('b', 3, 'rest_ausgezahlt', -600, 'a');
    expect(verlauf('vorauszahlung', eintraege, [aus, storno])).toEqual([1000, 600, 0, 600]);
  });

  it('runs the Summe afterwards; a payment does not change it', () => {
    const eintraege = [eintrag('1', 0, 'verbrauch', 150), eintrag('2', 1, 'verbrauch', 250)];
    expect(verlauf('nachtraeglich', eintraege, [abschluss('a', 2, 'bar_bezahlt', 400)])).toEqual([
      150, 400,
    ]);
  });

  it('keeps the API order for equal times and reports the change', () => {
    const punkte = kontingentVerlauf(
      'vorauszahlung',
      [eintrag('2', 0, 'verbrauch', 300), eintrag('1', 0, 'einzahlung', 1000)],
      [],
    );
    expect(punkte.map((p) => p.aenderungCent)).toEqual([1000, -300]);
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
