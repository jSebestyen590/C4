import { describe, expect, it } from 'vitest';
import {
  BAUSTEIN_TYPEN,
  bausteinErzeugen,
  bausteinLeer,
  protokollKopfLeer,
  protokollLeer,
  type BausteinDatenVon,
  type BausteinTyp,
  type ProtokollDokument,
  type ProtokollKnoten,
} from './protokolle';
import {
  fundstelle,
  markierBegriffe,
  protokollKlartext,
  protokollKopfKlartext,
  protokollSucheAnfrageSchema,
  suchNormalisieren,
  trefferBereiche,
} from './protokollSuche';

const absatz = (text: string): ProtokollKnoten => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

const dokumentMit = (...knoten: ProtokollKnoten[]): ProtokollDokument => {
  const doc = protokollLeer();
  doc.content[1]!.content = knoten;
  return doc;
};

const SUB = '11111111-2222-3333-4444-555555555555';

/** One searchable text per Baustein type: a missing entry makes this file fail to compile. */
const TEXTE: { [T in BausteinTyp]: Partial<BausteinDatenVon[T]> } = {
  bausteinEvent: { name: 'Zxevent' },
  bausteinThema: { titel: 'Zxthema' },
  bausteinSitzungsthema: { titel: 'Zxsitzung', beschreibung: 'Zxbeschreibung' },
  bausteinVergangenesEvent: { name: 'Zxvergangen' },
  bausteinAnwaerter: { vorname: 'Zxvor', nachname: 'Zxnach' },
  bausteinBeschluss: { antrag: 'Zxantrag' },
  bausteinEm: { name: 'Zxem' },
  bausteinAnwesenheit: { name: 'Zxgast' },
  bausteinMeinungsbild: { frage: 'Zxfrage', optionen: [{ text: 'Zxoption', stimmen: 1 }] },
  bausteinAufnahme: { name: 'Zxaufnahme' },
  bausteinWahl: {
    posten: 'Zxposten',
    kandidaten: [{ id: 'k1', sub: null, name: 'Zxkandidat', stimmen: 1 }],
  },
  bausteinAuswahl: {
    frage: 'Zxauswahl',
    optionen: [{ id: 'o1', text: 'Zxwahloption', stimmen: 1 }],
  },
  bausteinTodo: { titel: 'Zxtodo' },
  bausteinMerker: {},
};

const GESUCHT: Record<BausteinTyp, string[]> = {
  bausteinEvent: ['Zxevent'],
  bausteinThema: ['Zxthema'],
  bausteinSitzungsthema: ['Zxsitzung', 'Zxbeschreibung'],
  bausteinVergangenesEvent: ['Zxvergangen'],
  bausteinAnwaerter: ['Zxvor', 'Zxnach'],
  bausteinBeschluss: ['Zxantrag'],
  bausteinEm: ['Zxem'],
  bausteinAnwesenheit: ['Zxgast'],
  bausteinMeinungsbild: ['Zxfrage', 'Zxoption'],
  bausteinAufnahme: ['Zxaufnahme'],
  bausteinWahl: ['Zxposten', 'Zxkandidat'],
  bausteinAuswahl: ['Zxauswahl', 'Zxwahloption'],
  bausteinTodo: ['Zxtodo'],
  bausteinMerker: [],
};

describe('protokollKlartext', () => {
  it('trennt Absätze mit Zeilenumbruch und liefert nur nicht leere Abschnitte', () => {
    const ergebnis = protokollKlartext(dokumentMit(absatz('Erste Zeile'), absatz('Zweite Zeile')));
    expect(ergebnis).toEqual([
      {
        abschnitt: 'gegenwaertiges',
        text: 'Erste Zeile\nZweite Zeile',
        teile: [{ text: 'Erste Zeile\nZweite Zeile' }],
      },
    ]);
  });

  it('nimmt Freitext und Daten jedes Bausteintyps auf', () => {
    for (const typ of BAUSTEIN_TYPEN) {
      const baustein = bausteinErzeugen(
        typ,
        { ...bausteinErzeugen(typ).attrs.daten, ...TEXTE[typ] } as never,
        [absatz(`Freitext ${typ}`)],
      );
      const text = protokollKlartext(dokumentMit(baustein))
        .map((a) => a.text)
        .join('\n');
      for (const gesucht of GESUCHT[typ]) expect(text, `${typ}: ${gesucht}`).toContain(gesucht);
      if (typ !== 'bausteinAnwesenheit') expect(text, typ).toContain(`Freitext ${typ}`);
    }
  });

  it('teilt den Text je Baustein mit Pfad, verschachtelt ohne den Text der Kinder', () => {
    const innen = bausteinErzeugen(
      'bausteinBeschluss',
      { ...bausteinLeer('bausteinBeschluss'), antrag: 'Zxantrag' },
      [absatz('Innentext')],
    );
    const aussen = bausteinErzeugen(
      'bausteinThema',
      { ...bausteinLeer('bausteinThema'), titel: 'Zxthema' },
      [absatz('Vor dem Kind'), innen, absatz('Nach dem Kind')],
    );
    const doc = dokumentMit(absatz('Freitext'), aussen);
    const [abschnitt] = protokollKlartext(doc);
    expect(abschnitt!.teile).toEqual([
      { text: 'Freitext' },
      {
        text: 'Zxthema\nVor dem Kind\nNach dem Kind',
        knotenId: aussen.attrs.id,
        pfad: ['Zxthema'],
      },
      {
        text: 'Zxantrag\nInnentext',
        knotenId: innen.attrs.id,
        pfad: ['Zxthema', 'Abstimmung: Zxantrag'],
      },
    ]);
    // The text of the section stays in document order, the same lines as the parts together.
    expect(abschnitt!.text).toBe(
      'Freitext\nZxthema\nVor dem Kind\nZxantrag\nInnentext\nNach dem Kind',
    );
  });

  it('lässt Ids, Subs, UUIDs, Daten und Uhrzeiten weg', () => {
    const baustein = bausteinErzeugen('bausteinAnwesenheit', {
      art: 'erscheint',
      sub: SUB,
      name: '',
      uhrzeit: '19:30',
    });
    const text = protokollKlartext(dokumentMit(baustein), { [SUB]: 'anna' })[0]!.text;
    expect(text).toBe('anna');
    expect(text).not.toContain(baustein.attrs.id);
    const thema = bausteinErzeugen('bausteinSitzungsthema', {
      themaId: SUB,
      titel: SUB,
      beschreibung: '2008-03-12',
      eingereichtVon: SUB,
      erledigt: false,
    });
    expect(protokollKlartext(dokumentMit(thema))).toEqual([]);
  });

  it('schreibt Erwähnungen von Personen als @username', () => {
    const doc = dokumentMit({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Danke ' },
        { type: 'erwaehnung', attrs: { art: 'person', sub: SUB } },
      ],
    });
    expect(protokollKlartext(doc, { [SUB]: 'anna' })[0]!.text).toBe('Danke @anna');
  });
});

describe('protokollKopfKlartext', () => {
  it('enthält Anwesende, EMs ohne App und Gäste', () => {
    const kopf = {
      ...protokollKopfLeer(),
      teilnahme: { a: 'anwesend', b: 'entschuldigt', c: 'verspaetet' } as const,
      emsFreitext: ['Erwin'],
      gaeste: ['Gerda', 'Gustav'],
    };
    const text = protokollKopfKlartext(kopf, { a: 'anna', b: 'bernd', c: 'carla' });
    expect(text).toBe('Anwesend: anna, carla\nEM: Erwin\nGäste: Gerda, Gustav');
  });

  it('nimmt den Schnappschuss, wenn das Protokoll abgeschlossen ist', () => {
    const kopf = {
      ...protokollKopfLeer(),
      teilnahme: { a: 'entschuldigt' } as const,
      schnappschuss: { a: 'anwesend' } as const,
    };
    expect(protokollKopfKlartext(kopf, { a: 'anna' })).toBe('Anwesend: anna');
  });
});

describe('suchNormalisieren', () => {
  it('schreibt klein, ß als ss und entfernt Umlaut-Punkte', () => {
    expect(suchNormalisieren('Straße ÄÖÜ äöü')).toBe('strasse aou aou');
    expect(suchNormalisieren('Café Résumé')).toBe('cafe resume');
  });

  it('behandelt zerlegte Zeichen (NFD) wie zusammengesetzte', () => {
    expect(suchNormalisieren('Ä')).toBe('a');
    expect(suchNormalisieren('Ä')).toBe('a');
  });
});

describe('fundstelle', () => {
  it('markiert Treffer mit Umlauten und ß im Original', () => {
    const text = 'Wir beschließen die Straße für Müller.';
    const { ausschnitt, markierungen } = fundstelle(text, ['strasse', 'muller']);
    expect(markierungen.map(([a, b]) => ausschnitt.slice(a, b))).toEqual(['Straße', 'Müller']);
  });

  it('rechnet Positionen zurück, wenn NFD die Länge ändert', () => {
    const text = 'Zürich und Ärger: Müll';
    const { ausschnitt, markierungen } = fundstelle(text, ['arger', 'mull']);
    expect(markierungen.map(([a, b]) => ausschnitt.slice(a, b))).toEqual([
      'Ärger'.slice(0, 2) + 'rger',
      'Müll'.slice(0, 3) + 'll',
    ]);
  });

  it('findet Präfixe am Wortanfang, aber nicht mitten im Wort', () => {
    const { ausschnitt, markierungen } = fundstelle('Abschluss und Schluss', ['schluss']);
    expect(markierungen.map(([a, b]) => ausschnitt.slice(a, b))).toEqual(['Schluss']);
  });

  it('findet Phrasen über Zeilenumbrüche', () => {
    const { ausschnitt, markierungen } = fundstelle('Der neue\nVorstand wurde gewählt', [
      'neue vorstand',
    ]);
    expect(markierungen.map(([a, b]) => ausschnitt.slice(a, b))).toEqual(['neue Vorstand']);
  });

  it('kürzt lange Texte um den ersten Treffer und setzt Auslassungspunkte', () => {
    const text = `${'Lorem ipsum dolor '.repeat(30)}Mitgliedsbeitrag ${'sit amet '.repeat(30)}`;
    const { ausschnitt, markierungen } = fundstelle(text, ['mitgliedsbeitrag'], 100);
    expect(ausschnitt.length).toBeLessThan(130);
    expect(ausschnitt.startsWith('…')).toBe(true);
    expect(ausschnitt.endsWith('…')).toBe(true);
    expect(markierungen).toHaveLength(1);
    expect(ausschnitt.slice(...markierungen[0]!)).toBe('Mitgliedsbeitrag');
  });

  it('liefert ohne Treffer den Textanfang ohne Markierungen', () => {
    const { ausschnitt, markierungen } = fundstelle('Nur ein kurzer Text', ['xyz']);
    expect(ausschnitt).toBe('Nur ein kurzer Text');
    expect(markierungen).toEqual([]);
  });
});

describe('trefferBereiche (Tippfehler)', () => {
  const woerter = (text: string, begriffe: string[]) =>
    trefferBereiche(text, begriffe).map(([a, b]) => text.slice(a, b));

  it('markiert Wörter mit kleinem Abstand (Fuzzy wie die Suche)', () => {
    expect(woerter('Conrad ist da', ['onrad'])).toEqual(['Conrad']);
    expect(woerter('Der Vorstand tagt', ['Vorstnad'])).toEqual(['Vorstand']);
  });
  it('markiert kurze Wörter unter der Mindestlänge nicht fuzzy', () => {
    expect(woerter('Kasse und Kaffee', ['kass'])).toEqual(['Kass']);
    expect(woerter('Bier und Beer', ['bior'])).toEqual([]);
  });
  it('markiert Phrasen nur wörtlich', () => {
    expect(woerter('neuer vorstand', ['neuer vorstnad'])).toEqual([]);
    expect(woerter('neuer vorstand', ['neuer vorst'])).toEqual(['neuer vorst']);
  });
  it('markiert eine gequotete Ein-Wort-Phrase exakt, ohne Fuzzy', () => {
    expect(woerter('Konrad und Conrad', ['"konrad"'])).toEqual(['Konrad']);
    expect(woerter('Konrads Auto', ['"konrad"'])).toEqual(['Konrad']);
    expect(woerter('Konrad und Conrad', ['konrad'])).toEqual(['Konrad', 'Conrad']);
    expect(woerter('Der neue Vorstand', ['"neuer vorstand"', '"neue vorstand"'])).toEqual([
      'neue Vorstand',
    ]);
  });
  it('markiert markierBegriffe: Wörter ungequotet, Phrasen gequotet', () => {
    expect(markierBegriffe('Konrad "Neuer Vorstand"')).toEqual(['Konrad', '"Neuer Vorstand"']);
    expect(markierBegriffe('„Konrad“ “Neuer Vorstand” »Kasse«')).toEqual([
      '"Konrad"',
      '"Neuer Vorstand"',
      '"Kasse"',
    ]);
  });
  it('markiert Präfixe weiter wörtlich', () => {
    expect(woerter('Haushaltsplan', ['haushalt'])).toEqual(['Haushalt']);
  });
});

describe('protokollSucheAnfrageSchema', () => {
  it('liest Jahre aus Query-Strings und setzt quelle auf alle', () => {
    expect(protokollSucheAnfrageSchema.parse({ q: ' Beitrag ', von: '2008' })).toEqual({
      q: 'Beitrag',
      von: 2008,
      quelle: 'alle',
      sortierung: 'neu',
      ab: 0,
    });
    expect(protokollSucheAnfrageSchema.parse({ q: 'Beitrag', ab: '40' }).ab).toBe(40);
  });

  it('verlangt ab >= 0 als ganze Zahl', () => {
    expect(protokollSucheAnfrageSchema.safeParse({ q: 'Beitrag', ab: '-1' }).success).toBe(false);
    expect(protokollSucheAnfrageSchema.safeParse({ q: 'Beitrag', ab: '1.5' }).success).toBe(false);
  });

  it('verlangt mindestens 3 Zeichen', () => {
    expect(protokollSucheAnfrageSchema.safeParse({ q: 'a' }).success).toBe(false);
  });
});
