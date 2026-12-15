import { describe, expect, it } from 'vitest';
import { belegEntwurfDatenSchema, eRechnungLesen } from '@c4/shared';
import ublCreditnote from '../../shared/src/eRechnung/fixtures/ubl-creditnote';
import { belegTeilung, einreichungWarePosten, type EinreichungWare } from './finanzenBelege';

const warePosten = (wareId: string, gebindeId: string) => ({
  art: 'ware' as const,
  wareId,
  gebindeId,
  anzahlMilli: 2000,
  einzelpreisCent: 500,
  steuersatz: 1900,
});
const daten = (...posten: ReturnType<typeof warePosten>[]) =>
  belegEntwurfDatenSchema.parse({ posten });
const waren: Record<string, EinreichungWare> = {
  w1: { archiviert: false, gebindeIds: ['g1'], kategorieId: 'k1' },
  w2: { archiviert: false, gebindeIds: ['g2'], kategorieId: null },
  w3: { archiviert: true, gebindeIds: ['g3'], kategorieId: 'k1' },
};
const suche = (id: string) => waren[id];

describe('einreichungWarePosten', () => {
  it('fills the Kategorie from the Warengruppe, or leaves it empty', () => {
    const r = einreichungWarePosten(daten(warePosten('w1', 'g1'), warePosten('w2', 'g2')), suche);
    expect(r.fehler).toEqual([]);
    expect(r.daten.posten.map((p) => ('kategorieId' in p ? p.kategorieId : undefined))).toEqual([
      'k1',
      null,
    ]);
  });

  it('rejects unknown and archived Waren and foreign Gebinde', () => {
    const r = einreichungWarePosten(
      daten(warePosten('x', 'g1'), warePosten('w3', 'g3'), warePosten('w1', 'g2')),
      suche,
    );
    expect(r.fehler).toEqual([
      'Waren, Zeile 1: Die Ware gibt es nicht.',
      'Waren, Zeile 2: Die Ware ist archiviert.',
      'Waren, Zeile 3: Dieses Gebinde gehört nicht zur Ware.',
    ]);
  });
});

describe('belegTeilung', () => {
  const gutschrift = (() => {
    const r = eRechnungLesen(ublCreditnote);
    if (!r.ok) throw new Error(r.fehler);
    return r.modell;
  })();
  const kategorie = (betrag: number, position: number) => ({
    art: 'kategorie' as const,
    kategorieId: 'k1',
    text: 'Flyer',
    anzahlMilli: 1000,
    einzelpreisCent: betrag,
    gesamtCent: betrag,
    steuersatz: 1900,
    eRechnungPosition: position,
  });

  it('teilt nichts ohne private Positionen', () => {
    const d = belegEntwurfDatenSchema.parse({ posten: [kategorie(-2500, 0)] });
    expect(belegTeilung(d, null)).toMatchObject({ fehler: [], privatCent: 0, privat: null });
  });

  it('verlangt eine E-Rechnung und bekannte Positionen', () => {
    const d = belegEntwurfDatenSchema.parse({
      posten: [kategorie(-2500, 0)],
      privat: { positionen: [0] },
    });
    expect(belegTeilung(d, null).fehler).toEqual(['Teilübernahme geht nur mit E-Rechnung.']);
    const weit = belegEntwurfDatenSchema.parse({ posten: [], privat: { positionen: [5] } });
    expect(belegTeilung(weit, gutschrift).fehler).toHaveLength(1);
  });

  it('gibt bei einer Gutschrift einen negativen Privatanteil und lässt die Posten weg', () => {
    const d = belegEntwurfDatenSchema.parse({
      posten: [kategorie(-2500, 0)],
      privat: { positionen: [0, 0] },
    });
    const t = belegTeilung(d, gutschrift);
    expect(t.fehler).toEqual([]);
    expect(t.privatCent).toBe(-2975);
    expect(t.vereins.posten).toEqual([]);
    expect(t.privat).toEqual({ positionen: [0], mitgliedId: null, privatCent: -2975 });
  });
});
