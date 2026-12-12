import { describe, expect, it } from 'vitest';
import {
  gliederungAusSeiten,
  gliederungsPfad,
  seitenTextAufbau,
  type PdfTextItem,
  type Ueberschrift,
} from './pdfGliederung';

const KOERPER = 'f1';
const UEBERSCHRIFT = 'f2';

/** A line as pdf.js delivers it: one item with a trailing line break. */
const zeile = (str: string, fontName = KOERPER, groesse = 10): PdfTextItem => ({
  str,
  hasEOL: true,
  fontName,
  transform: [groesse, 0, 0, groesse, 0, 0],
});
const fliess = (n = 6): PdfTextItem[] =>
  Array.from({ length: n }, (_, i) =>
    zeile(`Das ist ein längerer Satz aus dem Fließtext Nummer ${i}`),
  );
const ueb = (str: string, groesse = 10): PdfTextItem => zeile(str, UEBERSCHRIFT, groesse);

const texteAb = (text: string, u: Ueberschrift): string =>
  text.slice(u.offset, u.offset + u.text.length);

describe('seitenTextAufbau', () => {
  it('builds the text like the import and positions the lines', () => {
    const { text, zeilen } = seitenTextAufbau([
      { str: '  Hallo', hasEOL: false },
      { str: 'Welt', hasEOL: true },
      zeile('Zweite Zeile'),
      { str: '\u0000x   y', hasEOL: true },
    ]);
    expect(text).toBe('Hallo Welt\nZweite Zeile\nx y');
    expect(zeilen.map((z) => [z.text, text.slice(z.offset, z.offset + z.text.length)])).toEqual([
      ['Hallo Welt', 'Hallo Welt'],
      ['Zweite Zeile', 'Zweite Zeile'],
      ['x y', 'x y'],
    ]);
  });
});

describe('gliederungAusSeiten (heuristic)', () => {
  it('finds level 1 words (also numbered) and level 2 candidates in another font', () => {
    const { texte, ueberschriften } = gliederungAusSeiten([
      [
        zeile('Sitzung 12.03.2019', UEBERSCHRIFT, 16),
        ...fliess(),
        ueb('1. Vergangenes'),
        ...fliess(2),
        ueb('Karaoke'),
        ...fliess(2),
        ueb('Zukünftiges:'),
        ueb('09.10. Ersti-Clubtour'),
        ...fliess(2),
      ],
    ]);
    const u = ueberschriften[0]!;
    expect(u.map((x) => [x.ebene, x.text])).toEqual([
      [1, '1. Vergangenes'],
      [2, 'Karaoke'],
      [1, 'Zukünftiges'],
      [2, '09.10. Ersti-Clubtour'],
    ]);
    for (const x of u) expect(texteAb(texte[0]!, x)).toBe(x.text.replace(/:$/, ''));
  });

  it('ignores the title of the first page and long lines, bullets and sentences', () => {
    const { ueberschriften } = gliederungAusSeiten([
      [
        ueb('Clubsitzung 12.03.2019', 16),
        ...fliess(),
        ueb(
          'Dies ist eine viel zu lange Zeile, die garantiert nicht mehr als Überschrift durchgeht ok',
        ),
        ueb('• ein Aufzählungspunkt'),
        ...[
          '◦ Umsatz 500€',
          '▪ Punkt',
          '■ Punkt',
          '– Punkt',
          '→ 15 von 16 Mitgliedern anwesend',
          '➔ Pfeil',
        ].map((t) => ueb(t)),
        ueb('Ein Satz mit Punkt am Ende.'),
        ueb('„Ein Zitat“ – Name'),
        ueb('Gegenwart'),
      ],
    ]);
    expect(ueberschriften[0]!.map((x) => x.text)).toEqual(['Gegenwart']);
  });

  it('keeps numbered points as level 2 and drops level 2 on noisy pages', () => {
    const rauschen = Array.from({ length: 15 }, (_, i) => ueb(`0${i % 9}.10. Termin ${i}`));
    const { ueberschriften } = gliederungAusSeiten([
      [...fliess(), ueb('1. BFR'), ...fliess(1), ueb('2. WH-Sprecher')],
      [...fliess(), ueb('Vergangenes'), ...rauschen],
    ]);
    expect(ueberschriften[0]!.map((x) => [x.ebene, x.text])).toEqual([
      [2, '1. BFR'],
      [2, '2. WH-Sprecher'],
    ]);
    expect(ueberschriften[1]!.map((x) => [x.ebene, x.text])).toEqual([[1, 'Vergangenes']]);
  });

  it('returns no headings for a text in a single font', () => {
    expect(gliederungAusSeiten([fliess()]).ueberschriften).toEqual([[]]);
  });
});

describe('gliederungAusSeiten (bookmarks)', () => {
  it('uses the bookmarks for level 1 (known words) and 2 and finds their position', () => {
    const { texte, ueberschriften } = gliederungAusSeiten(
      [
        [...fliess(2), zeile('Vergangenes'), zeile('15.01. Karaoke'), ...fliess(1)],
        [...fliess(1), zeile('Sonstiges'), zeile('Buttons')],
      ],
      [
        {
          titel: 'Vergangenes',
          seite: 1,
          items: [
            { titel: '15.01. Karaoke', seite: 1, items: [{ titel: 'tief', seite: 1, items: [] }] },
          ],
        },
        { titel: 'Sonstiges', seite: 2, items: [{ titel: 'Buttons', seite: 2, items: [] }] },
        { titel: 'Nicht im Text', seite: 2, items: [] },
      ],
    );
    expect(ueberschriften[0]!.map((x) => [x.ebene, x.text])).toEqual([
      [1, 'Vergangenes'],
      [2, '15.01. Karaoke'],
    ]);
    expect(ueberschriften[1]!.map((x) => [x.ebene, x.text])).toEqual([
      [1, 'Sonstiges'],
      [2, 'Buttons'],
    ]);
    expect(texteAb(texte[0]!, ueberschriften[0]![1]!)).toBe('15.01. Karaoke');
  });

  it('ignores a lone title bookmark and falls back to the heuristic', () => {
    const { ueberschriften } = gliederungAusSeiten(
      [[...fliess(), ueb('Vergangenes')]],
      [{ titel: 'Sitzung 03.05.2011', seite: 1, items: [] }],
    );
    expect(ueberschriften[0]!.map((x) => x.text)).toEqual(['Vergangenes']);
  });
});

describe('gliederungsPfad', () => {
  const u: Ueberschrift[][] = [
    [
      { text: 'Vergangenes', ebene: 1, offset: 10 },
      { text: '2. Finanzen', ebene: 2, offset: 50 },
    ],
    [],
    [
      { text: 'Karaoke', ebene: 2, offset: 5 },
      { text: 'Zukünftiges', ebene: 1, offset: 100 },
    ],
  ];

  it('takes the last level 1 before the hit, also from earlier pages, and the last level 2 after it', () => {
    expect(gliederungsPfad(u, 1, 60)).toEqual(['Vergangenes', '2. Finanzen']);
    expect(gliederungsPfad(u, 2, 3)).toEqual(['Vergangenes', '2. Finanzen']);
    expect(gliederungsPfad(u, 3, 20)).toEqual(['Vergangenes', 'Karaoke']);
  });

  it('resets level 2 on a new level 1 and ignores headings after the hit', () => {
    expect(gliederungsPfad(u, 3, 150)).toEqual(['Zukünftiges']);
    expect(gliederungsPfad(u, 1, 5)).toEqual([]);
    expect(gliederungsPfad(u, 1, 30)).toEqual(['Vergangenes']);
  });

  it('tolerates missing pages', () => {
    expect(gliederungsPfad([undefined, [{ text: 'A', ebene: 1, offset: 0 }]], 5, 0)).toEqual(['A']);
    expect(gliederungsPfad([], 2, 0)).toEqual([]);
  });
});
