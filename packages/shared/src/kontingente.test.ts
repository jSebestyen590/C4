import { describe, expect, it } from 'vitest';
import {
  formelAusAuswahl,
  kontingentAbschlussBetragCent,
  kontingentAbschlussEingabeSchema,
  kontingentBetraegeSchema,
  kontingentEingabeSchema,
  kontingentEintragEingabeSchema,
  kontingentStand,
  kontingentStornoSchema,
} from './kontingente';

const key = '11111111-1111-4111-8111-111111111111';

describe('kontingentStand', () => {
  it('sums Einzahlungen and Verbrauch including Storno rows', () => {
    const s = kontingentStand(
      [
        { typ: 'einzahlung', betragCent: 20000 },
        { typ: 'verbrauch', betragCent: 150 },
        { typ: 'verbrauch', betragCent: -150 },
        { typ: 'verbrauch', betragCent: 300 },
      ],
      [],
    );
    expect(s).toEqual({
      eingezahltCent: 20000,
      verbrauchtCent: 300,
      restCent: 19700,
      abschluss: null,
    });
  });

  it('takes the newest Abschluss without a Storno row', () => {
    const a1 = { id: 'a1', art: 'bar_bezahlt' as const, betragCent: 500, stornoVon: null };
    const st = { id: 's1', art: 'bar_bezahlt' as const, betragCent: -500, stornoVon: 'a1' };
    const a2 = { id: 'a2', art: 'rechnung' as const, betragCent: 500, stornoVon: null };
    expect(kontingentStand([], [a1]).abschluss).toBe(a1);
    expect(kontingentStand([], [a1, st]).abschluss).toBeNull();
    expect(kontingentStand([], [a1, st, a2]).abschluss).toBe(a2);
  });
});

describe('kontingentAbschlussBetragCent', () => {
  const stand = { restCent: 700, verbrauchtCent: 1300 };
  it('maps the Art to the amount', () => {
    expect(kontingentAbschlussBetragCent('vorauszahlung', 'rest_ausgezahlt', stand)).toBe(700);
    expect(kontingentAbschlussBetragCent('nachtraeglich', 'bar_bezahlt', stand)).toBe(1300);
    expect(kontingentAbschlussBetragCent('nachtraeglich', 'rechnung', stand)).toBe(1300);
  });
  it('rejects a mismatching Art', () => {
    expect(kontingentAbschlussBetragCent('vorauszahlung', 'rechnung', stand)).toBeNull();
    expect(kontingentAbschlussBetragCent('nachtraeglich', 'rest_ausgezahlt', stand)).toBeNull();
  });
});

describe('formelAusAuswahl', () => {
  it('builds amount and text from buttons and a free expression', () => {
    const r = formelAusAuswahl(
      [
        { bezeichnung: 'Bier', betragCent: 150, anzahl: 2 },
        { bezeichnung: null, betragCent: 300, anzahl: 1 },
        { bezeichnung: 'Wasser', betragCent: 100, anzahl: 0 },
      ],
      { ausdruck: '2*1,25', betragCent: 250 },
    );
    expect(r).toEqual({ betragCent: 850, formel: '2 × Bier 1,50 + 3,00 + 2*1,25' });
  });
  it('works with a single tap and without free part', () => {
    expect(formelAusAuswahl([{ bezeichnung: 'Bier', betragCent: 150, anzahl: 1 }])).toEqual({
      betragCent: 150,
      formel: 'Bier 1,50',
    });
    expect(formelAusAuswahl([], { ausdruck: '  ', betragCent: 0 })).toEqual({
      betragCent: 0,
      formel: '',
    });
  });
  it('cuts overlong text', () => {
    const r = formelAusAuswahl([], { ausdruck: 'x'.repeat(600), betragCent: 1 });
    expect(r.formel).toHaveLength(500);
    expect(r.formel.endsWith('…')).toBe(true);
  });
});

describe('schemas', () => {
  const basis = { idempotenzSchluessel: key, eventId: 'e1' };

  it('requires exactly one recipient', () => {
    const ok = { ...basis, art: 'nachtraeglich', externName: 'Gast' };
    expect(kontingentEingabeSchema.safeParse(ok).success).toBe(true);
    expect(kontingentEingabeSchema.safeParse({ ...ok, externName: undefined }).success).toBe(false);
    expect(kontingentEingabeSchema.safeParse({ ...ok, mitgliedSub: 'm1' }).success).toBe(false);
  });

  it('requires the Einzahlung for a Vorauszahlung only', () => {
    const v = { ...basis, art: 'vorauszahlung', mitgliedSub: 'm1' };
    expect(kontingentEingabeSchema.safeParse(v).success).toBe(false);
    expect(kontingentEingabeSchema.safeParse({ ...v, einzahlungCent: 20000 }).success).toBe(true);
    expect(
      kontingentEingabeSchema.safeParse({ ...v, art: 'nachtraeglich', einzahlungCent: 5 }).success,
    ).toBe(false);
  });

  it('validates entries, Storno, Abschluss and the Betragsliste', () => {
    const e = { idempotenzSchluessel: key, typ: 'verbrauch', betragCent: 150 };
    expect(kontingentEintragEingabeSchema.safeParse(e).success).toBe(true);
    expect(kontingentEintragEingabeSchema.safeParse({ ...e, betragCent: 0 }).success).toBe(false);
    expect(
      kontingentEintragEingabeSchema.safeParse({ ...e, formel: 'x'.repeat(501) }).success,
    ).toBe(false);
    expect(
      kontingentStornoSchema.safeParse({ idempotenzSchluessel: key, begruendung: ' ' }).success,
    ).toBe(false);
    expect(
      kontingentStornoSchema.safeParse({ idempotenzSchluessel: key, begruendung: 'Vertippt' })
        .success,
    ).toBe(true);
    expect(
      kontingentAbschlussEingabeSchema.safeParse({
        idempotenzSchluessel: key,
        art: 'rechnung',
        erwartetCent: 0,
      }).success,
    ).toBe(true);
    expect(
      kontingentAbschlussEingabeSchema.safeParse({
        idempotenzSchluessel: key,
        art: 'x',
        erwartetCent: 0,
      }).success,
    ).toBe(false);
    expect(
      kontingentBetraegeSchema.safeParse({ betraege: [{ betragCent: 150, bezeichnung: 'Bier' }] })
        .success,
    ).toBe(true);
    expect(kontingentBetraegeSchema.safeParse({ betraege: [{ betragCent: 0 }] }).success).toBe(
      false,
    );
    expect(
      kontingentBetraegeSchema.safeParse({
        betraege: Array.from({ length: 31 }, () => ({ betragCent: 1 })),
      }).success,
    ).toBe(false);
    expect(
      kontingentBetraegeSchema.safeParse({
        betraege: [{ betragCent: 5, bezeichnung: 'x'.repeat(41) }],
      }).success,
    ).toBe(false);
  });
});
