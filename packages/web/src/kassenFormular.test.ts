import { describe, expect, it } from 'vitest';
import {
  abrechnungsMatrix,
  erwarteterBestand,
  eventBetraegeMit,
  fehlbestandJe,
  grundbestandMengen,
  transfersBody,
  zielBestandMitNachschub,
  zaehlungVorbelegung,
  zaehlVorauswahl,
} from './kassenFormular';

const st = (...p: [number, number][]) =>
  p.map(([nennwertCent, anzahl]) => ({ nennwertCent, anzahl }));

describe('fehlbestandJe', () => {
  it('meldet, was nach dem Transfer zum Grundbestand fehlt', () => {
    // Grundbestand 30, Ist 10, aus dem Ziel-Fach nur 10 -> 10 fehlen.
    expect([...fehlbestandJe({ 100: 10 }, st([100, 30]), { 100: -10 })]).toEqual([[100, 10]]);
    expect([...fehlbestandJe({ 100: 10 }, st([100, 30]), { 100: -20 })]).toEqual([]);
    expect([...fehlbestandJe({ 100: 30 }, st([100, 30]), {})]).toEqual([]);
    expect([...fehlbestandJe({ 100: 40 }, st([100, 30]), { 100: 10 })]).toEqual([]);
  });
});

describe('transfersBody', () => {
  it('nimmt den Transfer mit Vorzeichen und den Nachschub negativ', () => {
    const t = transfersBody(
      'zb',
      { 100: -20, 5000: 1, 200: 0, 500: null },
      {
        100: { fachId: 'tresor', stueck: 25 },
        200: { fachId: null, stueck: 5 },
      },
    );
    expect(t).toEqual([
      { fachId: 'zb', nennwertCent: 100, anzahl: -20 },
      { fachId: 'zb', nennwertCent: 5000, anzahl: 1 },
      { fachId: 'tresor', nennwertCent: 100, anzahl: -25 },
    ]);
  });
});

describe('zielBestandMitNachschub', () => {
  it('addiert den Nachschub zum Bestand des Ziel-Fachs', () => {
    const b = zielBestandMitNachschub(st([100, 10]), { 100: { fachId: 'tresor', stueck: 25 } });
    expect(b.find((x) => x.nennwertCent === 100)!.anzahl).toBe(35);
    expect(b).toHaveLength(13);
  });
});

describe('eventBetraegeMit', () => {
  it('legt Eingaben über den Vorschlag', () => {
    const v = [
      { eventId: 'a', zaehlungId: 'z1', betragCent: 5000 },
      { eventId: 'b', zaehlungId: 'z2', betragCent: 4000 },
    ];
    expect(eventBetraegeMit(v, { b: 3500 }).map((x) => x.betragCent)).toEqual([5000, 3500]);
    expect(eventBetraegeMit(v, { a: null }).map((x) => x.betragCent)).toEqual([0, 4000]);
  });
});

describe('grundbestandMengen', () => {
  it('übernimmt nur Nennwerte mit Anzahl', () => {
    expect(grundbestandMengen(st([100, 30], [200, 0]))).toEqual({ 100: 30 });
  });
});

describe('abrechnungsMatrix', () => {
  it('zeigt Kasse, Ziel-Fach und Nachschub-Fach vorher und nachher (25-Rollen-Beispiel)', () => {
    const m = abrechnungsMatrix({
      ist: st([100, 10]),
      transfers: [
        { fachId: 'zb', nennwertCent: 100, anzahl: -20 },
        { fachId: 'tresor', nennwertCent: 100, anzahl: -25 },
      ],
      zielFach: { id: 'zb', name: 'Zählbrett', bestand: st([100, 10]) },
      quellen: [{ id: 'tresor', name: 'Tresor', bestand: st([100, 100]) }],
    });
    const w = (key: string) => m.find((z) => z.key === key)!;
    expect(w('ist').werte).toEqual({ 100: 10 });
    expect(w('delta').werte).toEqual({ 100: 20 });
    expect(w('ziel-vorher').werte).toEqual({ 100: 10 });
    expect(w('ziel-nachher').werte).toEqual({ 100: 15 });
    expect(w('tresor-vorher').werte).toEqual({ 100: 100 });
    expect(w('tresor-nachher').werte).toEqual({ 100: 75 });
    expect([...w('tresor-vorher').geaendert!.nennwerte]).toEqual([100]);
    expect(w('ziel-nachher').geaendert!.summe).toBe(true);
    expect(w('ist').geaendert).toBeUndefined();
    expect(w('delta').geaendert).toBeUndefined();
    expect(w('delta').summeCent).toBe(2000);
  });
  it('Überschuss geht als negatives Delta aus der Kasse', () => {
    const m = abrechnungsMatrix({
      ist: st([5000, 1]),
      transfers: [{ fachId: 'zb', nennwertCent: 5000, anzahl: 1 }],
      zielFach: { id: 'zb', name: 'Zählbrett', bestand: [] },
      quellen: [],
    });
    expect(m.find((z) => z.key === 'delta')!.werte).toEqual({ 5000: -1 });
    expect(m).toHaveLength(4);
  });
});

describe('abrechnungsMatrix: Änderungen', () => {
  it('markiert auch auf 0 geänderte Werte und lässt unveränderte aus', () => {
    const m = abrechnungsMatrix({
      ist: [],
      transfers: [
        { fachId: 'zb', nennwertCent: 100, anzahl: -2 },
        { fachId: 'zb', nennwertCent: 200, anzahl: 1 },
      ],
      zielFach: { id: 'zb', name: 'Zählbrett', bestand: st([100, 2], [500, 3]) },
      quellen: [],
    });
    const nachher = m.find((z) => z.key === 'ziel-nachher')!;
    expect(nachher.werte).toEqual({ 200: 1, 500: 3 });
    expect([...nachher.geaendert!.nennwerte].sort((a, b) => a - b)).toEqual([100, 200]);
    // 2 x 1 EUR out, 1 x 2 EUR in: same value, different denominations.
    expect(nachher.geaendert!.summe).toBe(false);
  });
});

describe('zaehlVorauswahl', () => {
  const k = (kontoId: string, zugewiesen: boolean, gezaehlt: boolean) => ({
    kontoId,
    zugewiesen,
    gezaehlt,
  });
  const aktive = [{ kontoId: 'a' }, { kontoId: 'b' }];

  it('nimmt die erste zugeordnete Kasse ohne Zählung', () => {
    expect(zaehlVorauswahl([k('a', true, true), k('b', true, false)], aktive)).toBe('b');
  });

  it('wählt sonst nur die einzige aktive Kasse', () => {
    expect(zaehlVorauswahl([k('a', true, true), k('b', false, false)], aktive)).toBeNull();
    expect(zaehlVorauswahl([k('a', true, true)], [{ kontoId: 'a' }])).toBe('a');
    expect(zaehlVorauswahl([], [])).toBeNull();
  });

  it('überspringt gesperrte Kassen', () => {
    const liste = [k('a', true, false), k('b', true, false)];
    expect(zaehlVorauswahl(liste, aktive, ['a'])).toBe('b');
    expect(zaehlVorauswahl(liste, aktive, ['a', 'b'])).toBeNull();
    expect(zaehlVorauswahl([k('a', true, false)], [{ kontoId: 'a' }], ['a'])).toBeNull();
    expect(zaehlVorauswahl([k('a', true, true)], [{ kontoId: 'a' }], ['a'])).toBeNull();
  });
});

describe('zaehlungVorbelegung', () => {
  const z = (kontoId: string, ersetzt: boolean, anzahl: number) => ({
    kontoId,
    ersetzt,
    posten: st([100, anzahl], [200, 0]),
  });

  it('füllt mit der geltenden Zählung der Kasse, ohne Nullen', () => {
    const liste = [z('a', false, 3), z('a', true, 9)];
    expect(zaehlungVorbelegung(liste, 'a').ist).toEqual({ 100: 3 });
    expect(zaehlungVorbelegung(liste, 'b')).toEqual({ zaehlung: null, ist: {} });
    expect(zaehlungVorbelegung(liste, null)).toEqual({ zaehlung: null, ist: {} });
  });
});

describe('erwarteterBestand', () => {
  const z = (eventId: string, beginn: number, gezaehlt: number, anzahl: number) => ({
    eventId,
    eventBeginn: `2027-01-0${beginn}T18:00:00.000Z`,
    gezaehltAm: `2027-01-0${gezaehlt}T20:00:00.000Z`,
    posten: st([100, anzahl]),
  });

  it('nimmt die Zählung des spätesten Events, nicht die zuletzt gezählte', () => {
    const zaehlungen = [z('spaet', 5, 5, 110), z('frueh', 4, 6, 90)];
    expect(erwarteterBestand(zaehlungen, st([100, 1])).get(100)).toBe(110);
  });

  it('nimmt bei gleichem Beginn die größere eventId, je Event die neueste Zählung', () => {
    const zaehlungen = [z('b', 5, 6, 7), z('b', 5, 7, 8), z('a', 5, 8, 9)];
    expect(erwarteterBestand(zaehlungen, st([100, 1])).get(100)).toBe(8);
  });

  it('nimmt ohne Zählung den Bestand', () => {
    expect(erwarteterBestand([], st([100, 1])).get(100)).toBe(1);
  });
});
