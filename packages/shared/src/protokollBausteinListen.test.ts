import { describe, expect, it } from 'vitest';
import { bausteinErzeugen, bausteinLeer, protokollLeer, type ProtokollKnoten } from './protokolle';
import { beschluesseAus, wahlenAus } from './protokollBausteinListen';

const absatz = { type: 'paragraph' } as const;
const mitInhalt = (...inhalt: ProtokollKnoten[]) => {
  const d = protokollLeer();
  d.content![0]!.content = [absatz, ...inhalt];
  return d;
};
const kand = (id: string, sub: string | null, stimmen: number) => ({ id, sub, name: id, stimmen });

describe('beschluesseAus', () => {
  it('finds votes at top level and in the notes of a Thema, in document order', () => {
    const b1 = bausteinErzeugen('bausteinBeschluss', {
      ...bausteinLeer('bausteinBeschluss'),
      antrag: 'A',
      ergebnis: 'angenommen',
    });
    const b2 = bausteinErzeugen('bausteinBeschluss', {
      ...bausteinLeer('bausteinBeschluss'),
      antrag: 'B',
      ergebnis: 'abgelehnt',
    });
    const thema = bausteinErzeugen('bausteinThema', { titel: 'T' }, [absatz, b2, absatz]);
    const liste = beschluesseAus(mitInhalt(b1, thema));
    expect(liste.map((e) => [e.art, e.titel, e.entscheidung])).toEqual([
      ['abstimmung', 'A', 'angenommen'],
      ['abstimmung', 'B', 'abgelehnt'],
    ]);
    expect(liste[1]!.bausteinId).toBe(b2.attrs.id);
  });

  it('ignores an Austritt without vote, lists one with a vote and an Aufnahme', () => {
    const emOhne = bausteinErzeugen('bausteinEm', {
      ...bausteinLeer('bausteinEm'),
      sub: 's1',
      abstimmung: null,
    });
    const emMit = bausteinErzeugen('bausteinEm', {
      ...bausteinLeer('bausteinEm'),
      sub: 's2',
      abstimmung: { ja: 3, nein: 0, enthaltung: 0, ergebnis: 'angenommen' },
    });
    const aufnahme = bausteinErzeugen('bausteinAufnahme', {
      ...bausteinLeer('bausteinAufnahme'),
      sub: null,
      name: 'Frei',
    });
    const liste = beschluesseAus(mitInhalt(emOhne, emMit, aufnahme));
    expect(liste.map((e) => [e.art, e.sub, e.name])).toEqual([
      ['austritt', 's2', null],
      ['aufnahme', null, 'Frei'],
    ]);
  });

  it('lists the chosen options of an Auswahl', () => {
    const a = bausteinErzeugen('bausteinAuswahl', {
      ...bausteinLeer('bausteinAuswahl'),
      frage: 'Wohin?',
      anzahl: 1,
      optionen: [
        { id: 'a', text: 'Berlin', stimmen: 2 },
        { id: 'b', text: 'Rom', stimmen: 5 },
      ],
    });
    const [e] = beschluesseAus(mitInhalt(a));
    expect(e).toMatchObject({
      art: 'auswahl',
      titel: 'Wohin?',
      optionen: ['Rom'],
      entscheidung: null,
    });
  });
});

describe('wahlenAus', () => {
  const wahl = (daten: object) =>
    bausteinErzeugen('bausteinWahl', {
      ...bausteinLeer('bausteinWahl'),
      posten: 'Kasse',
      ...daten,
    });

  it('skips a candidate that declined', () => {
    const w = wahl({
      anzahl: 1,
      kandidaten: [kand('a', 's1', 5), kand('b', 's2', 3)],
      annahme: { a: false },
    });
    expect(wahlenAus(mitInhalt(w))).toEqual([
      { bausteinId: w.attrs.id, posten: 'Kasse', gewaehlt: [{ sub: 's2', name: 'b' }] },
    ]);
  });

  it('has no elected persons on an open tie', () => {
    const w = wahl({ anzahl: 1, kandidaten: [kand('a', 's1', 4), kand('b', 's2', 4)] });
    expect(wahlenAus(mitInhalt(w))[0]!.gewaehlt).toEqual([]);
  });
});
