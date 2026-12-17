import { describe, expect, it } from 'vitest';
import {
  MAERKTE,
  angebotInhalte,
  formatInhalt,
  inhaltUnbekannt,
  merklisteSetzenSchema,
  mitTitelNorm,
  parseGrundpreis,
  parsePreisCent,
  titelNorm,
  treffer,
  trifft,
  angebotGiltAm,
  tagesUebersicht,
  vergleich,
  type AngebotDto,
  type MerklisteEintragDto,
} from './angebote';

const HEUTE = '2026-12-17';

const angebot = (p: Partial<AngebotDto>): AngebotDto => ({
  id: 'a',
  markt: 'selgros',
  marktArtikelId: '1',
  titel: 'Vollmilch 3,5 %',
  marke: null,
  mengeText: null,
  preisCent: 100,
  stattPreisCent: null,
  grundpreisCent: null,
  grundpreisEinheit: null,
  gebindePreise: [],
  gueltigVon: null,
  gueltigBis: null,
  ean: null,
  ...p,
});

const eintrag = (p: Partial<MerklisteEintragDto> = {}): MerklisteEintragDto => ({
  ware: { id: 'w1', name: 'Milch', aliase: [], archiviert: false, inhalte: [] },
  suchbegriffe: [],
  zuordnungen: [],
  ...p,
});

describe('MAERKTE', () => {
  it('lists the four markets with their source ids', () => {
    expect(MAERKTE.map((m) => m.id)).toEqual(['selgros', 'globus', 'kaufland', 'hit']);
    expect(MAERKTE.find((m) => m.id === 'selgros')?.marktId).toBe(130);
    expect(MAERKTE.find((m) => m.id === 'globus')?.filialKuerzel).toBe('wac');
    expect(MAERKTE.find((m) => m.id === 'kaufland')?.filialId).toBe('DE3140');
    expect(MAERKTE.find((m) => m.id === 'hit')?.marktId).toBe(1752);
  });
});

describe('titelNorm', () => {
  it('normalises case, umlauts, punctuation and whitespace', () => {
    expect(titelNorm('  Müller-Milch,  Größe 3,5 %!  ')).toBe('mueller milch groesse 3 5');
  });
});

describe('trifft', () => {
  const a = mitTitelNorm(angebot({ titel: 'Bio Vollmilch 1 l', marke: 'Müller' }));
  it('needs all words', () => {
    expect(trifft('milch', a)).toBe(true);
    expect(trifft('Vollmilch bio', a)).toBe(true);
    expect(trifft('milch butter', a)).toBe(false);
  });
  it('includes the brand', () => {
    expect(trifft('mueller milch', a)).toBe(true);
  });
  it('an empty term never matches', () => {
    expect(trifft('  ', a)).toBe(false);
  });
});

describe('treffer', () => {
  const a1 = mitTitelNorm(angebot({ marktArtikelId: '1', titel: 'Vollmilch' }));
  const a2 = mitTitelNorm(angebot({ marktArtikelId: '2', titel: 'Haferdrink' }));
  const a3 = mitTitelNorm(angebot({ marktArtikelId: '3', titel: 'Milch Fettarm' }));
  const ware = { id: 'w1', name: 'Milch', aliase: ['Haferdrink'], inhalte: [] };
  it('uses name and aliases without search terms', () => {
    expect(treffer(ware, [], [], [a1, a2, a3])).toEqual([a1, a2, a3]);
  });
  it('uses the search terms when set', () => {
    expect(treffer(ware, ['fettarm'], [], [a1, a2, a3])).toEqual([a3]);
  });
  it('fest always matches, ausgeschlossen never, other Waren are ignored', () => {
    const z = (wareId: string, id: string, art: 'fest' | 'ausgeschlossen') => ({
      wareId,
      markt: 'selgros' as const,
      marktArtikelId: id,
      art,
    });
    const r = treffer(
      ware,
      ['fettarm'],
      [z('w1', '2', 'fest'), z('w1', '3', 'ausgeschlossen'), z('w2', '1', 'fest')],
      [a1, a2, a3],
    );
    expect(r).toEqual([a2]);
  });
});

describe('angebotInhalte', () => {
  const l = (menge: number) => ({ menge, einheit: 'l' as const });
  const kg = (menge: number) => ({ menge, einheit: 'kg' as const });
  const aus = (mengeText: string | null, titel = 'Artikel') => angebotInhalte({ titel, mengeText });
  it('reads single quantities', () => {
    expect(aus('1L')).toEqual([l(1)]);
    expect(aus('0,25l')).toEqual([l(0.25)]);
    expect(aus(null, 'Cola Drink Mix 440ml')).toEqual([l(0.44)]);
    expect(aus('je 1,25-l-PET-Fl.')).toEqual([l(1.25)]);
    expect(aus('je Ka. 12 x 1-l-PET-Fl.')).toEqual([l(1)]);
    expect(aus('je 10 St. = 280-g-Packg.')).toEqual([kg(0.28)]);
    expect(aus('je 500-g-Becher oder -Fl.')).toEqual([kg(0.5)]);
    expect(aus('versch. Sorten Kasten: 12 x 1 l PET Flaschen *koffeinhaltig')).toEqual([l(1)]);
    expect(aus('1 l Packung')).toEqual([l(1)]);
    expect(aus('je 1 l')).toEqual([l(1)]);
    expect(aus('je 6 x 0,33 l')).toEqual([l(0.33)]);
    expect(aus('6 x 1,5 l')).toEqual([l(1.5)]);
    expect(aus('2 kg')).toEqual([kg(2)]);
    expect(aus('33 cl')).toEqual([l(0.33)]);
  });
  it('counts both values of alternatives', () => {
    expect(aus('nur für kurze Zeit 0,7/0,5 l Flasche')).toEqual([l(0.7), l(0.5)]);
    expect(aus('versch. Sorten 200-180 g Becher')).toEqual([kg(0.2), kg(0.18)]);
  });
  it('ignores things that are no quantity', () => {
    expect(aus('je Kiste')).toEqual([]);
    expect(aus('1,5 oder 3,5 % Fett')).toEqual([]);
    expect(aus('3,8/1,8 % Fett')).toEqual([]);
    expect(aus('1.350 W')).toEqual([]);
    expect(aus('10 bar')).toEqual([]);
  });
  it('takes the title only when mengeText has none; removes duplicates', () => {
    expect(aus('je Kiste', 'Cola 1,5 l')).toEqual([l(1.5)]);
    expect(aus('1 l', 'Cola 2 l')).toEqual([l(1)]);
    expect(aus('1 l / 1 l')).toEqual([l(1)]);
  });
  it('formats and flags unknown content', () => {
    expect(formatInhalt(l(0.33))).toBe('0,33 l');
    expect(formatInhalt(kg(1))).toBe('1 kg');
    expect(inhaltUnbekannt({ inhalte: [l(1)] }, { titel: 'Cola', mengeText: null })).toBe(true);
    expect(inhaltUnbekannt({ inhalte: [] }, { titel: 'Cola', mengeText: null })).toBe(false);
    expect(inhaltUnbekannt({ inhalte: [l(1)] }, { titel: 'Cola', mengeText: '1 l' })).toBe(false);
  });
});

describe('treffer mit Inhalt-Filter', () => {
  const cola = {
    id: 'w1',
    name: 'Cola',
    aliase: [],
    inhalte: [{ menge: 1, einheit: 'l' as const }],
  };
  const a = (id: string, mengeText: string | null, titel = 'Cola') =>
    mitTitelNorm(angebot({ marktArtikelId: id, titel, mengeText }));
  const ids = (r: { marktArtikelId: string }[]) => r.map((x) => x.marktArtikelId);
  const alle = [
    a('1', '1 l'),
    a('2', 'je 1,25-l-PET-Fl.'),
    a('3', 'je Ka. 12 x 1-l-PET-Fl.'),
    a('4', null),
    a('5', '0,5 kg'),
  ];
  it('keeps matching and unknown content, drops other quantities', () => {
    expect(ids(treffer(cola, [], [], alle))).toEqual(['1', '3', '4']);
  });
  it('fest stays despite a wrong quantity, ausgeschlossen still drops', () => {
    const z = (id: string, art: 'fest' | 'ausgeschlossen') => ({
      wareId: 'w1',
      markt: 'selgros' as const,
      marktArtikelId: id,
      art,
    });
    expect(ids(treffer(cola, [], [z('2', 'fest'), z('1', 'ausgeschlossen')], alle))).toEqual([
      '2',
      '3',
      '4',
    ]);
  });
  it('does not filter a Ware without content', () => {
    expect(ids(treffer({ ...cola, inhalte: [] }, [], [], alle))).toEqual(['1', '2', '3', '4', '5']);
  });
});

describe('vergleich', () => {
  it('picks the cheapest offer per market and sorts markets by price', () => {
    const r = vergleich(
      [eintrag()],
      [
        angebot({ id: 'a', markt: 'selgros', marktArtikelId: '1', preisCent: 120 }),
        angebot({ id: 'b', markt: 'selgros', marktArtikelId: '2', preisCent: 90 }),
        angebot({ id: 'c', markt: 'hit', marktArtikelId: '3', preisCent: 80 }),
        angebot({ id: 'd', markt: 'globus', marktArtikelId: '4', titel: 'Butter', preisCent: 10 }),
      ],
      HEUTE,
    );
    expect(r).toHaveLength(1);
    expect(r[0]!.treffer.map((t) => [t.markt, t.angebot.id, t.anzahl])).toEqual([
      ['hit', 'c', 1],
      ['selgros', 'b', 2],
    ]);
  });
  it('compares by Grundpreis when the unit is the same', () => {
    const r = vergleich(
      [eintrag()],
      [
        angebot({
          id: 'a',
          markt: 'selgros',
          preisCent: 100,
          grundpreisCent: 200,
          grundpreisEinheit: 'l',
        }),
        angebot({
          id: 'b',
          markt: 'hit',
          marktArtikelId: '2',
          preisCent: 300,
          grundpreisCent: 100,
          grundpreisEinheit: 'l',
        }),
      ],
      HEUTE,
    );
    expect(r[0]!.treffer.map((t) => t.angebot.id)).toEqual(['b', 'a']);
  });
  it('falls back to the price when units differ', () => {
    const r = vergleich(
      [eintrag()],
      [
        angebot({
          id: 'a',
          markt: 'selgros',
          preisCent: 100,
          grundpreisCent: 500,
          grundpreisEinheit: 'l',
        }),
        angebot({
          id: 'b',
          markt: 'hit',
          marktArtikelId: '2',
          preisCent: 300,
          grundpreisCent: 100,
          grundpreisEinheit: 'kg',
        }),
      ],
      HEUTE,
    );
    expect(r[0]!.treffer.map((t) => t.angebot.id)).toEqual(['a', 'b']);
  });
  it('skips archived Waren and keeps Waren without a match', () => {
    const r = vergleich(
      [
        eintrag({ ware: { id: 'w1', name: 'Milch', aliase: [], archiviert: true, inhalte: [] } }),
        eintrag({ ware: { id: 'w2', name: 'Quark', aliase: [], archiviert: false, inhalte: [] } }),
      ],
      [angebot({})],
      HEUTE,
    );
    expect(r).toEqual([{ wareId: 'w2', name: 'Quark', treffer: [], angebote: [] }]);
  });
  it('drops expired offers and prefers offers valid today', () => {
    const r = vergleich(
      [eintrag()],
      [
        angebot({ id: 'alt', preisCent: 10, gueltigBis: '2026-12-16' }),
        angebot({ id: 'bald', marktArtikelId: '2', preisCent: 50, gueltigVon: '2026-12-21' }),
        angebot({ id: 'heute', marktArtikelId: '3', preisCent: 90, gueltigBis: '2026-12-19' }),
      ],
      HEUTE,
    );
    expect(r[0]!.treffer.map((t) => [t.angebot.id, t.anzahl])).toEqual([['heute', 2]]);
    expect(r[0]!.angebote.map((t) => t.angebot.id)).toEqual(['bald', 'heute']);
  });
  it('falls back to the cheapest of the earliest upcoming offers', () => {
    const r = vergleich(
      [eintrag()],
      [
        angebot({ id: 'a', preisCent: 10, gueltigVon: '2026-12-29' }),
        angebot({ id: 'b', marktArtikelId: '2', preisCent: 90, gueltigVon: '2026-12-21' }),
        angebot({ id: 'c', marktArtikelId: '3', preisCent: 70, gueltigVon: '2026-12-21' }),
      ],
      HEUTE,
    );
    expect(r[0]!.treffer.map((t) => [t.angebot.id, t.anzahl])).toEqual([['c', 3]]);
  });
});

describe('angebotGiltAm', () => {
  it.each([
    [null, null, true],
    ['2026-12-17', '2026-12-17', true],
    ['2026-12-18', null, false],
    [null, '2026-12-16', false],
    ['2026-12-14', '2026-12-19', true],
  ])('%s .. %s -> %s', (von, bis, erwartet) => {
    expect(angebotGiltAm({ gueltigVon: von, gueltigBis: bis }, '2026-12-17')).toBe(erwartet);
  });
});

describe('tagesUebersicht', () => {
  const angebote = [
    angebot({
      id: 'h',
      markt: 'hit',
      preisCent: 99,
      gueltigVon: '2026-12-14',
      gueltigBis: '2026-12-19',
    }),
    angebot({
      id: 'k1',
      markt: 'kaufland',
      marktArtikelId: '2',
      preisCent: 120,
      gueltigVon: '2026-12-21',
      gueltigBis: '2026-12-24',
    }),
    angebot({
      id: 'k2',
      markt: 'kaufland',
      marktArtikelId: '3',
      preisCent: 80,
      gueltigVon: '2026-12-21',
      gueltigBis: '2026-12-24',
    }),
    angebot({ id: 'o', markt: 'globus', marktArtikelId: '4', preisCent: 70 }),
  ];
  const v = vergleich([eintrag()], angebote, HEUTE);

  it('lists days from today, skips Sundays and empty days, picks the cheapest per market', () => {
    const tage = tagesUebersicht(v, HEUTE, 10);
    expect(tage.map((t) => t.tag)).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
    ]);
    expect(tage[0]!.waren[0]!.maerkte.map((m) => m.angebot.id)).toEqual(['o', 'h']);
    expect(tage[1]!.waren[0]!.maerkte.map((m) => m.angebot.id)).toEqual(['h']);
    expect(tage[3]!.waren[0]!.maerkte.map((m) => m.angebot.id)).toEqual(['k2']);
  });
  it('limits the number of days', () => {
    expect(tagesUebersicht(v, HEUTE, 2).map((t) => t.tag)).toEqual(['2026-12-17', '2026-12-18']);
  });
});

describe('parsePreisCent', () => {
  it.each([
    ['0,45 €', 45],
    ['1.79', 179],
    ['1.99*', 199],
    ['2 €', 200],
    ['1.234,50 €', 123450],
    ['statt 0,99 € nur', 99],
  ])('%s -> %s', (text, cent) => {
    expect(parsePreisCent(text)).toBe(cent);
  });
  it('returns undefined without a number', () => {
    expect(parsePreisCent('nur heute')).toBeUndefined();
  });
});

describe('parseGrundpreis', () => {
  it.each([
    ['1 kg = 3.00', { cent: 300, einheit: 'kg' }],
    ['(1 kg = 2.22)', { cent: 222, einheit: 'kg' }],
    ['(1 l = 0.83)', { cent: 83, einheit: 'l' }],
    ['1 l = 2,38 €', { cent: 238, einheit: 'l' }],
    ['(1 kg = 7.90 - 9.30)', { cent: 790, einheit: 'kg' }],
    ['100 g = 1.20', { cent: 1200, einheit: 'kg' }],
    ['100 ml = 0,50 €', { cent: 500, einheit: 'l' }],
    ['1 St = 0.50', { cent: 50, einheit: 'stk' }],
  ])('%s', (text, erwartet) => {
    expect(parseGrundpreis(text)).toEqual(erwartet);
  });
  it('returns undefined for other texts', () => {
    expect(parseGrundpreis('Beutel 500 g')).toBeUndefined();
  });
});

describe('merklisteSetzenSchema', () => {
  it('trims and rejects empty terms', () => {
    expect(merklisteSetzenSchema.parse({ suchbegriffe: [' Milch '] }).suchbegriffe).toEqual([
      'Milch',
    ]);
    expect(merklisteSetzenSchema.safeParse({ suchbegriffe: [' '] }).success).toBe(false);
  });
});
