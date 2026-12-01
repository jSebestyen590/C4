import { describe, expect, it } from 'vitest';
import {
  auslagenAuswertung,
  meineAuslagen,
  verzoegerungKennzahlen,
  type AuslageAuswertungRoh,
} from './finanzenAuslagenAuswertung';

const roh = (o: Partial<AuslageAuswertungRoh> & { belegId: string }): AuslageAuswertungRoh => ({
  nummer: o.belegId,
  mitgliedId: 'm1',
  belegdatum: '2027-03-10',
  eingereichtAm: null,
  summeCent: 1_000,
  erstattung: null,
  ...o,
});
const HEUTE = '2027-06-01';
const auswerten = (liste: AuslageAuswertungRoh[], von = '2027-03-01', bis = '2027-05-31') =>
  auslagenAuswertung(liste, von, bis, 'monat', HEUTE);

describe('verzoegerungKennzahlen', () => {
  it('is null without values', () => expect(verzoegerungKennzahlen([])).toBeNull());
  it('uses the middle value for an odd count', () =>
    expect(verzoegerungKennzahlen([10, 2, 4])).toEqual({
      anzahl: 3,
      durchschnitt: 5.3,
      median: 4,
      maximum: 10,
    }));
  it('averages the two middle values for an even count', () =>
    expect(verzoegerungKennzahlen([1, 2, 3, 10])).toEqual({
      anzahl: 4,
      durchschnitt: 4,
      median: 2.5,
      maximum: 10,
    }));
});

describe('auslagenAuswertung', () => {
  it('counts a Beleg whose Erstattung was cancelled as open (store leaves it out)', () => {
    const e = auswerten([roh({ belegId: 'a', erstattung: null })]);
    expect(e.gesamt).toMatchObject({ erstattetCent: 0, offenCent: 1_000, offenAnzahl: 1 });
  });

  it('sums reimbursed by Zahlweg and measures both delays', () => {
    const e = auswerten([
      roh({
        belegId: 'a',
        belegdatum: '2027-03-10',
        eingereichtAm: '2027-03-12T10:00:00.000Z',
        erstattung: { id: 'e1', datum: '2027-03-20', zahlweg: 'bank' },
      }),
      roh({
        belegId: 'b',
        summeCent: 500,
        belegdatum: '2027-03-15',
        erstattung: { id: 'e2', datum: '2027-03-17', zahlweg: 'bar' },
      }),
    ]);
    expect(e.gesamt).toMatchObject({
      anzahl: 2,
      summeCent: 1_500,
      erstattetCent: 1_500,
      erstattetBankCent: 1_000,
      erstattetBarCent: 500,
      offenCent: 0,
      aeltesteOffen: null,
    });
    expect(e.gesamt.verzoegerungBeleg).toEqual({
      anzahl: 2,
      durchschnitt: 6,
      median: 6,
      maximum: 10,
    });
    // Beleg b has no Einreichung and does not count in the second measure
    expect(e.gesamt.verzoegerungEinreichung).toEqual({
      anzahl: 1,
      durchschnitt: 8,
      median: 8,
      maximum: 8,
    });
    const a = e.belege.find((b) => b.belegId === 'a')!;
    expect(a).toMatchObject({ eingereichtAm: '2027-03-12', tageBeleg: 10, tageEinreichung: 8 });
    expect(e.belege.find((b) => b.belegId === 'b')).toMatchObject({ tageEinreichung: null });
  });

  it('counts a negative Beleg with its sign and ignores sum 0', () => {
    const e = auswerten([
      roh({ belegId: 'a', summeCent: 1_000 }),
      roh({ belegId: 'n', summeCent: -300 }),
      roh({ belegId: 'z', summeCent: 0 }),
    ]);
    expect(e.gesamt).toMatchObject({ anzahl: 2, summeCent: 700, offenCent: 700 });
    expect(e.belege.map((b) => b.belegId)).not.toContain('z');
  });

  it('includes the range bounds by Belegdatum and excludes the day around', () => {
    const e = auswerten([
      roh({ belegId: 'vor', belegdatum: '2027-02-28' }),
      roh({ belegId: 'von', belegdatum: '2027-03-01' }),
      roh({ belegId: 'bis', belegdatum: '2027-05-31' }),
      roh({ belegId: 'nach', belegdatum: '2027-06-01' }),
    ]);
    expect(e.belege.map((b) => b.belegId)).toEqual(['von', 'bis']);
  });

  it('lists empty periods in the Verlauf', () => {
    const e = auswerten([
      roh({ belegId: 'a', belegdatum: '2027-03-10' }),
      roh({ belegId: 'b', belegdatum: '2027-05-02' }),
    ]);
    expect(e.verlauf.map((v) => [v.schluessel, v.anzahl, v.offenCent])).toEqual([
      ['2027-03', 1, 1_000],
      ['2027-04', 0, 0],
      ['2027-05', 1, 1_000],
    ]);
    expect(e.verlauf[1]!.verzoegerungBelegDurchschnitt).toBeNull();
  });

  it('finds the oldest open Auslage per member', () => {
    const e = auswerten([
      roh({ belegId: 'a', belegdatum: '2027-04-01' }),
      roh({ belegId: 'b', belegdatum: '2027-03-20' }),
      roh({
        belegId: 'c',
        belegdatum: '2027-03-01',
        erstattung: { id: 'e', datum: '2027-03-05', zahlweg: 'bank' },
      }),
      roh({ belegId: 'd', mitgliedId: 'm2', belegdatum: '2027-05-01' }),
    ]);
    const m1 = e.mitglieder.find((m) => m.mitgliedId === 'm1')!;
    expect(m1.aeltesteOffen).toEqual({ belegdatum: '2027-03-20', tage: 73 });
    expect(m1.offenAnzahl).toBe(2);
    expect(e.gesamt.aeltesteOffen?.belegdatum).toBe('2027-03-20');
    expect(e.belege.find((b) => b.belegId === 'a')!.offenSeitTagen).toBe(61);
  });
});

describe('meineAuslagen', () => {
  it('is null without any Auslage', () => expect(meineAuslagen([], HEUTE)).toBeNull());

  it('reports open Belege of all years and the current year', () => {
    const r = meineAuslagen(
      [
        roh({ belegId: 'alt', belegdatum: '2026-12-01' }),
        roh({
          belegId: 'a',
          belegdatum: '2027-03-10',
          eingereichtAm: '2027-03-12T10:00:00.000Z',
          summeCent: 2_000,
          erstattung: { id: 'e', datum: '2027-03-20', zahlweg: 'bank' },
        }),
        roh({ belegId: 'b', belegdatum: '2027-05-01', summeCent: 500 }),
      ],
      HEUTE,
    )!;
    expect(r).toMatchObject({ offenCent: 1_500, offenAnzahl: 2 });
    expect(r.aeltesteOffen).toEqual({ belegdatum: '2026-12-01', tage: 182 });
    expect(r.jahr).toEqual({
      jahr: 2027,
      summeCent: 2_500,
      erstattetCent: 2_000,
      verzoegerungEinreichung: 8,
      verzoegerungBeleg: 10,
    });
  });

  it('has no Einreichung delay without a submitted Beleg', () => {
    const r = meineAuslagen(
      [roh({ belegId: 'a', erstattung: { id: 'e', datum: '2027-03-20', zahlweg: 'bar' } })],
      HEUTE,
    )!;
    expect(r.jahr).toMatchObject({ verzoegerungEinreichung: null, verzoegerungBeleg: 10 });
  });
});
