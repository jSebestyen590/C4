import { describe, expect, it } from 'vitest';
import {
  bausteinErzeugen,
  protokollDokumentPruefen,
  protokollLeer,
  protokollThemaIds,
  protokollVorschlag,
  sitzungsthemaBaustein,
  type ProtokollDokument,
  type ProtokollKnoten,
} from './protokolle';
import { protokollAktionen, type ProtokollAktionenKontext } from './protokollAktionen';
import {
  themaEingabeSchema,
  themaKommentarEingabeSchema,
  themaVerlauf,
  type ThemaKurz,
  type VerlaufProtokoll,
} from './themen';

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

const thema = (id: string, extra: Partial<ThemaKurz> = {}): ThemaKurz => ({
  id,
  titel: `Thema ${id.slice(0, 1)}`,
  beschreibung: 'Text',
  erstelltVon: 'sub-a',
  erstelltAm: '2026-11-01T10:00:00.000Z',
  ...extra,
});

describe('themaEingabeSchema', () => {
  it('trims, defaults and checks the limits', () => {
    expect(themaEingabeSchema.parse({ titel: '  Kasse  ' })).toEqual({
      titel: 'Kasse',
      beschreibung: '',
    });
    expect(themaEingabeSchema.safeParse({ titel: '   ' }).success).toBe(false);
    expect(themaEingabeSchema.safeParse({ titel: 'a'.repeat(201) }).success).toBe(false);
    expect(
      themaEingabeSchema.safeParse({ titel: 'a', beschreibung: 'b'.repeat(5001) }).success,
    ).toBe(false);
    expect(themaKommentarEingabeSchema.safeParse({ text: ' ' }).success).toBe(false);
  });
});

describe('Baustein Eingereichtes Thema', () => {
  const mitThemen = (...inhalt: ProtokollKnoten[]): ProtokollDokument => {
    const d = protokollLeer();
    d.content[1]!.content = [...inhalt, { type: 'paragraph' }];
    return d;
  };
  const baustein = (id: string) =>
    bausteinErzeugen('bausteinSitzungsthema', {
      themaId: id,
      titel: 'T',
      beschreibung: '',
      eingereichtVon: 'sub-a',
      erledigt: false,
    });

  it('is valid directly in a section', () => {
    expect(protokollDokumentPruefen(mitThemen(baustein(ID1), baustein(ID2)))).toBeNull();
  });

  it('rejects a duplicate themaId', () => {
    expect(protokollDokumentPruefen(mitThemen(baustein(ID1), baustein(ID1)))).toBe(
      'Ein Thema steht mehrfach im Protokoll.',
    );
  });

  it('may be nested in a Thema (notes or list), but not directly in another one', () => {
    const aussen = bausteinErzeugen('bausteinThema', { titel: 'x' }, [baustein(ID1)]);
    expect(protokollDokumentPruefen(mitThemen(aussen))).toBeNull();
    const liste: ProtokollKnoten = {
      type: 'bulletList',
      content: [{ type: 'listItem', content: [{ type: 'paragraph' }, baustein(ID1)] }],
    };
    expect(protokollDokumentPruefen(mitThemen(liste))).toBeNull();
    const eingereicht = bausteinErzeugen(
      'bausteinSitzungsthema',
      baustein(ID2).attrs.daten as never,
      [baustein(ID1)],
    );
    expect(protokollDokumentPruefen(mitThemen(eingereicht))).toMatch(/nicht in einem anderen/);
  });

  it('rejects unknown fields and a bad themaId', () => {
    const k = baustein(ID1);
    (k.attrs.daten as Record<string, unknown>).extra = 1;
    expect(protokollDokumentPruefen(mitThemen(k))).not.toBeNull();
    const k2 = baustein('kein-guid');
    expect(protokollDokumentPruefen(mitThemen(k2))).not.toBeNull();
  });

  it('holds a Thema and a vote in its notes', () => {
    const k = bausteinErzeugen(
      'bausteinSitzungsthema',
      { themaId: ID1, titel: 'T', beschreibung: '', eingereichtVon: 'a', erledigt: true },
      [
        { type: 'paragraph' },
        bausteinErzeugen('bausteinThema', { titel: 'Unter' }),
        bausteinErzeugen('bausteinMeinungsbild'),
      ],
    );
    expect(protokollDokumentPruefen(mitThemen(k))).toBeNull();
  });
});

describe('protokollVorschlag', () => {
  it('has no Thema blocks', () => {
    const doc = protokollVorschlag({ sitzungDatum: '2026-12-01', letztes: null });
    expect(protokollThemaIds(doc)).toEqual([]);
  });
});

describe('sitzungsthemaBaustein', () => {
  it('builds a block from a Thema, which may stand nested but not in another one', () => {
    const k = sitzungsthemaBaustein(thema(ID1));
    expect(k.attrs.daten).toEqual({
      themaId: ID1,
      titel: 'Thema 1',
      beschreibung: 'Text',
      eingereichtVon: 'sub-a',
      erledigt: false,
    });
    const d = protokollLeer();
    d.content[1]!.content = [bausteinErzeugen('bausteinThema', { titel: 'Oben' }, [k])];
    expect(protokollDokumentPruefen(d)).toBeNull();
    d.content[1]!.content = [
      bausteinErzeugen('bausteinSitzungsthema', k.attrs.daten as never, [
        sitzungsthemaBaustein(thema(ID2)),
      ]),
    ];
    expect(protokollDokumentPruefen(d)).not.toBeNull();
    d.content[1]!.content = [
      bausteinErzeugen('bausteinThema', { titel: 'A' }, [sitzungsthemaBaustein(thema(ID1))]),
      sitzungsthemaBaustein(thema(ID1)),
    ];
    expect(protokollDokumentPruefen(d)).toBe('Ein Thema steht mehrfach im Protokoll.');
  });

  it('is found nested by themaVerlauf', () => {
    const d = protokollLeer();
    d.content[1]!.content = [
      bausteinErzeugen('bausteinThema', { titel: 'Oben' }, [sitzungsthemaBaustein(thema(ID1))]),
    ];
    const v = themaVerlauf(
      [
        {
          protokollId: 'p1',
          status: 'abgeschlossen',
          fassung: 'normal',
          sitzungDatum: '2026-12-01',
          sitzungTitel: 'S',
          dokument: d,
        },
      ],
      ID1,
    );
    expect(v).toHaveLength(1);
  });
});

describe('themaVerlauf', () => {
  const dokument = (id: string, erledigt: boolean, notiz: string): ProtokollDokument => {
    const d = protokollLeer();
    d.content[1]!.content = [
      bausteinErzeugen(
        'bausteinSitzungsthema',
        { themaId: id, titel: 'T', beschreibung: '', eingereichtVon: 'a', erledigt },
        [{ type: 'paragraph', content: [{ type: 'text', text: notiz }] }],
      ),
    ];
    return d;
  };
  const p = (protokollId: string, datum: string, extra: Partial<VerlaufProtokoll> = {}) => ({
    protokollId,
    status: 'abgeschlossen' as const,
    fassung: 'normal' as const,
    sitzungDatum: datum,
    sitzungTitel: 'Sitzung',
    dokument: dokument(ID1, false, protokollId),
    ...extra,
  });

  it('lists closed normal protocols with the Thema, oldest first', () => {
    const verlauf = themaVerlauf(
      [
        p('b', '2026-11-20', { dokument: dokument(ID1, true, 'zweite') }),
        p('a', '2026-10-20'),
        p('entwurf', '2026-12-01', { status: 'entwurf' }),
        p('offiziell', '2026-11-21', { fassung: 'offiziell' }),
        p('anderes', '2026-11-22', { dokument: dokument(ID2, false, 'x') }),
      ],
      ID1,
    );
    expect(verlauf.map((v) => v.protokollId)).toEqual(['a', 'b']);
    expect(verlauf.map((v) => v.erledigt)).toEqual([false, true]);
    expect(verlauf[1]!.notizen).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'zweite' }] },
    ]);
  });

  it('is empty without a match', () => {
    expect(themaVerlauf([], ID1)).toEqual([]);
  });
});

describe('Aktion thema.schliessen', () => {
  const kontext = (rest: Partial<ProtokollAktionenKontext> = {}): ProtokollAktionenKontext => ({
    protokollId: 'p1',
    sitzungDatum: '2026-12-01',
    heute: '2026-12-01',
    events: {},
    kategorien: {},
    personen: {},
    posten: {},
    ...rest,
  });
  const dok = (erledigt: boolean) => {
    const d = protokollLeer();
    d.content[1]!.content = [
      bausteinErzeugen('bausteinSitzungsthema', {
        themaId: ID1,
        titel: 'Kasse',
        beschreibung: '',
        eingereichtVon: 'a',
        erledigt,
      }),
    ];
    return d;
  };

  it('has an Aktion only for a ticked block', () => {
    expect(protokollAktionen(dok(false), kontext())).toEqual([]);
    const [a] = protokollAktionen(dok(true), kontext());
    expect(a).toMatchObject({
      art: 'thema.schliessen',
      text: 'Thema abschließen: „Kasse“',
      ausfuehrbar: true,
      plan: { art: 'thema.schliessen', themaId: ID1, protokollId: 'p1' },
    });
  });

  it('is done when the Thema is closed already and not runnable when it is gone', () => {
    const [geschlossen] = protokollAktionen(
      dok(true),
      kontext({ themen: { [ID1]: { status: 'geschlossen' } } }),
    );
    expect(geschlossen).toMatchObject({
      erledigt: true,
      ausfuehrbar: false,
      grund: 'Bereits erledigt',
    });
    const [weg] = protokollAktionen(dok(true), kontext({ themen: {} }));
    expect(weg).toMatchObject({ ausfuehrbar: false, grund: 'Das Thema gibt es nicht mehr.' });
    const [offen] = protokollAktionen(
      dok(true),
      kontext({ themen: { [ID1]: { status: 'offen' } } }),
    );
    expect(offen!.ausfuehrbar).toBe(true);
  });
});
