import { describe, expect, it } from 'vitest';
import {
  AUSLAGEN_KONTO_ID,
  FORDERUNGEN_MITGLIEDER_KONTO_ID,
  belegBerechnen,
  belegBuchungszeilen,
  belegDateiSchluessel,
  belegDateiTypNormalisieren,
  belegEntwurfDatenSchema,
  belegPruefen,
  belegVereinsPosten,
  type BelegPruefKontext,
} from '../belege';
import { pruefeBuchung } from '../finanzen';
import {
  dezimalSkaliert,
  eRechnungLesen,
  eRechnungPruefen,
  eRechnungSchema,
  eRechnungVorbelegung,
  istERechnungAnhangsname,
  privatanteilBerechnen,
  ustAbweichungen,
  pruefungZusammenfuehren,
  faktorMilliAus,
  positionsSchluessel,
  positionsSchluesselKandidaten,
  zuordnungFinden,
  type ERechnung,
  type PositionsZuordnung,
} from './index';
import ciiEn16931Grosshandel from './fixtures/cii-en16931-grosshandel';
import ciiFalscheSumme from './fixtures/cii-falsche-summe';
import ciiBasicWl from './fixtures/cii-basic-wl';
import ublXrechnungRechnung from './fixtures/ubl-xrechnung-rechnung';
import ublCreditnote from './fixtures/ubl-creditnote';
import ciiPfandLeergut from './fixtures/cii-pfand-leergut';

const FIXTURES: Record<string, string> = {
  'cii-en16931-grosshandel.xml': ciiEn16931Grosshandel,
  'cii-falsche-summe.xml': ciiFalscheSumme,
  'cii-basic-wl.xml': ciiBasicWl,
  'ubl-xrechnung-rechnung.xml': ublXrechnungRechnung,
  'ubl-creditnote.xml': ublCreditnote,
  'cii-pfand-leergut.xml': ciiPfandLeergut,
};
const lade = (name: string): string => FIXTURES[name]!;
const modellVon = (name: string): ERechnung => {
  const r = eRechnungLesen(lade(name));
  if (!r.ok) throw new Error(r.fehler);
  return r.modell;
};

const KONTEXT: BelegPruefKontext = {
  heute: '2026-12-15',
  zeitraeume: [{ ab: '2000-01-01', regel: 1900, ermaessigt: 700 }],
};

describe('dezimalSkaliert', () => {
  it('rounds by digits without float error', () => {
    expect(dezimalSkaliert('8.1225', 2)).toBe(812);
    expect(dezimalSkaliert('1.005', 2)).toBe(101);
    expect(dezimalSkaliert('-2.505', 2)).toBe(-251);
    expect(dezimalSkaliert('19', 2)).toBe(1900);
    expect(dezimalSkaliert('2.500', 3)).toBe(2500);
    expect(dezimalSkaliert('0.29', 2)).toBe(29);
    expect(dezimalSkaliert('abc', 2)).toBeNull();
    expect(dezimalSkaliert('1e3', 2)).toBeNull();
    expect(dezimalSkaliert(null, 2)).toBeNull();
  });
});

describe('eRechnungLesen', () => {
  it('reads CII EN 16931', () => {
    const r = eRechnungLesen(lade('cii-en16931-grosshandel.xml'));
    expect(r.ok && r.syntax).toBe('cii');
    expect(r.ok && r.profil).toBe('EN16931');
    const m = modellVon('cii-en16931-grosshandel.xml');
    expect(eRechnungSchema.parse(m)).toEqual(m);
    expect(m.nummer).toBe('RE-2026-04711');
    expect(m.datum).toBe('2026-12-03');
    expect(m.typ).toBe('380');
    expect(m.leistungsdatum).toBe('2026-12-02');
    expect(m.faelligkeit).toBe('2026-12-17');
    expect(m.verkaeufer.name).toBe('Großhandel Muster GmbH');
    expect(m.verkaeufer.ustIdNr).toBe('DE123456789');
    expect(m.verkaeufer.anschrift).toMatchObject({ plz: '04109', ort: 'Leipzig' });
    expect(m.verkaeufer.email).toBe('kasse@grosshandel-muster.example');
    expect(m.kaeufer.name).toBe('Beispiel-Verein e. V.');
    expect(m.kaeuferReferenz).toBe('04011000-12345-34');
    expect(m.zahlung[0]?.iban).toBe('DE02120300000000202051');
    expect(m.freitexte).toEqual(['Vielen Dank für Ihren Einkauf & bis bald.']);
    expect(m.positionen).toHaveLength(4);
    expect(m.positionen[0]).toMatchObject({
      text: 'Salatgurken',
      gtin: '4012345000011',
      artikelnummer: '1001',
      mengeMilli: 2500,
      einheit: 'KGM',
      nettopreisCent: 325,
      nettoCent: 812,
      steuersatz: 700,
      steuerKategorie: 'S',
    });
    expect(m.nachlaesse).toEqual([
      {
        art: 'nachlass',
        betragCent: 500,
        grund: 'Treuerabatt',
        steuerKategorie: 'S',
        steuersatz: 1900,
      },
    ]);
    expect(m.steuern).toHaveLength(2);
    expect(m.summen).toMatchObject({
      positionenNettoCent: 17683,
      nachlaesseCent: 500,
      nettoCent: 17183,
      steuerCent: 2763,
      bruttoCent: 19946,
      zahlbetragCent: 19946,
    });
  });

  it('reads a UBL XRechnung', () => {
    const r = eRechnungLesen(lade('ubl-xrechnung-rechnung.xml'));
    expect(r.ok && r.syntax).toBe('ubl');
    expect(r.ok && r.profil).toBe('XRECHNUNG');
    const m = modellVon('ubl-xrechnung-rechnung.xml');
    expect(m.nummer).toBe('2026-1188');
    expect(m.datum).toBe('2026-12-05');
    expect(m.faelligkeit).toBe('2026-12-19');
    expect(m.leistungVon).toBe('2026-11-01');
    expect(m.verkaeufer).toMatchObject({
      name: 'Druckerei Muster GmbH',
      ustIdNr: 'DE987654321',
      steuernummer: '232/123/45678',
    });
    expect(m.kaeufer.name).toBe('Beispiel-Verein e. V.');
    expect(m.zahlung[0]).toMatchObject({ iban: 'DE89370400440532013000', mittelCode: '58' });
    expect(m.positionen.map((p) => [p.mengeMilli, p.nettoCent, p.steuersatz])).toEqual([
      [250000, 6250, 1900],
      [5000, 4950, 1900],
    ]);
    expect(m.summen.bruttoCent).toBe(13328);
    expect(m.steuern).toEqual([
      {
        kategorie: 'S',
        steuersatz: 1900,
        grundlageCent: 11200,
        steuerCent: 2128,
        befreiungsgrund: null,
      },
    ]);
  });

  it('recognises a UBL CreditNote as Gutschrift', () => {
    const m = modellVon('ubl-creditnote.xml');
    expect(m.typ).toBe('381');
    expect(m.positionen[0]?.mengeMilli).toBe(100000);
    expect(m.summen.bruttoCent).toBe(2975);
  });

  it('reads CII BASIC-WL as profile without lines', () => {
    const r = eRechnungLesen(lade('cii-basic-wl.xml'));
    expect(r.ok && r.profil).toBe('BASIC-WL');
    expect(r.ok && r.modell.positionen).toEqual([]);
  });

  it('gives German errors', () => {
    expect(eRechnungLesen('<html><body/></html>')).toEqual({
      ok: false,
      fehler: 'Die Datei ist keine E-Rechnung (weder CII noch UBL).',
    });
    expect(eRechnungLesen('<a><b></a>')).toEqual({
      ok: false,
      fehler: 'Die Datei ist kein gültiges XML.',
    });
    expect(eRechnungLesen('')).toMatchObject({ ok: false });
  });

  it('handles other namespace prefixes', () => {
    const xml = lade('cii-en16931-grosshandel.xml')
      .replaceAll('rsm:', 'a:')
      .replaceAll('xmlns:rsm', 'xmlns:a')
      .replaceAll('ram:', 'b:')
      .replaceAll('xmlns:ram', 'xmlns:b');
    const r = eRechnungLesen(xml);
    expect(r.ok && r.modell.nummer).toBe('RE-2026-04711');
  });
});

describe('eRechnungPruefen', () => {
  it('accepts a correct invoice', () => {
    const p = eRechnungPruefen(modellVon('cii-en16931-grosshandel.xml'));
    expect(p).toEqual({ stufe: 'ok', meldungen: [] });
    expect(eRechnungPruefen(modellVon('ubl-xrechnung-rechnung.xml')).stufe).toBe('ok');
    // A Gutschrift without Leistungsdatum only gets the warning.
    expect(eRechnungPruefen(modellVon('ubl-creditnote.xml')).meldungen.map((x) => x.code)).toEqual([
      'C4-UStG-6',
    ]);
  });

  it('rejects BASIC-WL as incomplete', () => {
    const p = eRechnungPruefen(modellVon('cii-basic-wl.xml'));
    expect(p.stufe).toBe('formatfehler');
    expect(p.meldungen[0]?.text).toContain('Keine vollständige E-Rechnung (Profil BASIC-WL)');
  });

  it('finds a wrong total', () => {
    const p = eRechnungPruefen(modellVon('cii-falsche-summe.xml'));
    expect(p.stufe).toBe('warnung');
    expect(p.meldungen.map((m) => m.code)).toContain('C4-SUMME-5');
  });

  it('warns only for a missing Leistungszeitpunkt', () => {
    const m = { ...modellVon('cii-en16931-grosshandel.xml'), leistungsdatum: null };
    const p = eRechnungPruefen(m);
    expect(p.stufe).toBe('warnung');
    expect(p.meldungen).toHaveLength(1);
    expect(p.meldungen[0]?.text).toContain('Leistungszeitpunkt');
  });

  it('requires the mandatory details', () => {
    const m = modellVon('cii-en16931-grosshandel.xml');
    const p = eRechnungPruefen({
      ...m,
      nummer: null,
      verkaeufer: { ...m.verkaeufer, ustIdNr: null, steuernummer: null },
      kaeufer: { ...m.kaeufer, name: null },
    });
    expect(p.stufe).toBe('formatfehler');
    expect(p.meldungen.map((x) => x.code)).toEqual(
      expect.arrayContaining(['C4-UStG-1', 'C4-UStG-2', 'C4-UStG-4']),
    );
  });

  it('tolerates 1 ct tax difference per rate but not more', () => {
    const m = modellVon('cii-en16931-grosshandel.xml');
    const mit = (cent: number): ERechnung => ({
      ...m,
      steuern: m.steuern.map((s) =>
        s.steuersatz === 700 ? { ...s, steuerCent: s.steuerCent + cent } : s,
      ),
      summen: {
        ...m.summen,
        steuerCent: 2763 + cent,
        bruttoCent: 19946 + cent,
        zahlbetragCent: 19946 + cent,
      },
    });
    expect(eRechnungPruefen(mit(1)).stufe).toBe('ok');
    expect(eRechnungPruefen(mit(2)).meldungen.map((x) => x.code)).toContain('C4-STEUER-2');
  });

  it('warns when the payable amount does not fit', () => {
    const m = modellVon('cii-en16931-grosshandel.xml');
    const p = eRechnungPruefen({ ...m, summen: { ...m.summen, zahlbetragCent: 100 } });
    expect(p.stufe).toBe('warnung');
  });

  it('merges further findings', () => {
    const p = pruefungZusammenfuehren({ stufe: 'ok', meldungen: [] }, [
      { code: 'BR-DE-1', text: 'x', stufe: 'warnung', quelle: 'schematron' },
    ]);
    expect(p.stufe).toBe('warnung');
  });
});

describe('eRechnungVorbelegung', () => {
  const entwurf = (name: string, privat: number[] = []) => {
    const m = modellVon(name);
    const v = eRechnungVorbelegung(m, 'wareneinkauf');
    const daten = belegEntwurfDatenSchema.parse({
      rechnungsstellerId: 'r1',
      belegdatum: v.belegdatum,
      fremdNummer: v.fremdNummer,
      modus: v.modus,
      posten: v.posten,
      korrekturen: v.korrekturen,
      belegsummeCent: v.belegsummeCent,
      privat: privat.length ? { positionen: privat, mitgliedId: null } : null,
      zahlweg: 'auslage',
      mitgliedId: 'm1',
      datei: null,
      eigenbelegBegruendung: 'Testdatei',
    });
    return { m, v, daten };
  };

  it('prefills a draft that passes belegPruefen', () => {
    const { v, daten } = entwurf('cii-en16931-grosshandel.xml');
    expect(v.belegdatum).toBe('2026-12-03');
    expect(v.fremdNummer).toBe('RE-2026-04711');
    expect(v.posten).toHaveLength(5);
    expect(v.posten[0]).toMatchObject({
      text: 'Salatgurken',
      anzahlMilli: 2500,
      gesamtCent: 812,
      einzelpreisCent: 325,
      steuersatz: 700,
      eRechnungPosition: 0,
    });
    expect(v.posten[4]).toMatchObject({ text: 'Treuerabatt', gesamtCent: -500, steuersatz: 1900 });
    expect(v.posten[4]?.eRechnungPosition).toBeUndefined();
    expect(v.belegsummeCent).toBe(19946);
    expect(v.korrekturen).toEqual([]);
    expect(belegBerechnen(daten).summe).toBe(19946);
    expect(belegPruefen(daten, KONTEXT)).toEqual([]);
  });

  it('balances rounding with Korrekturen', () => {
    const m = modellVon('cii-en16931-grosshandel.xml');
    const schief: ERechnung = {
      ...m,
      steuern: m.steuern.map((s) => (s.steuersatz === 700 ? { ...s, steuerCent: 294 } : s)),
      summen: { ...m.summen, steuerCent: 2764, bruttoCent: 19947, zahlbetragCent: 19947 },
    };
    const v = eRechnungVorbelegung(schief);
    expect(v.korrekturen).toEqual([{ steuersatz: 700, nettoCent: 0, steuerCent: 1 }]);
    const daten = belegEntwurfDatenSchema.parse({
      rechnungsstellerId: 'r1',
      belegdatum: v.belegdatum,
      posten: v.posten.map((p) => ({ ...p, kategorieId: 'k' })),
      korrekturen: v.korrekturen,
      modus: 'netto',
      belegsummeCent: v.belegsummeCent,
      zahlweg: 'auslage',
      mitgliedId: 'm',
      eigenbelegBegruendung: 'x',
    });
    expect(belegPruefen(daten, KONTEXT)).toEqual([]);
  });

  it('keeps a long text within 100 characters', () => {
    const m = modellVon('cii-en16931-grosshandel.xml');
    const lang = {
      ...m,
      positionen: [{ ...m.positionen[0]!, text: 'x'.repeat(250) }],
      nachlaesse: [],
    };
    expect((eRechnungVorbelegung(lang).posten[0] as { text: string }).text).toHaveLength(100);
  });

  it('turns a Gutschrift into negative amounts that still pass', () => {
    const { v, daten } = entwurf('ubl-creditnote.xml');
    expect(v.posten[0]).toMatchObject({ art: 'kategorie', gesamtCent: -2500 });
    expect(v.belegsummeCent).toBe(-2975);
    expect(v.hinweise[0]).toContain('Gutschrift');
    expect(belegPruefen(daten, KONTEXT)).toEqual([]);
  });

  it('puts deposit and returned empties on Leergut items', () => {
    const { v, daten } = entwurf('cii-pfand-leergut.xml');
    const leergut = v.posten.filter((p) => p.art === 'leergut');
    expect(leergut).toHaveLength(4);
    expect(leergut.map((p) => [p.text.split(' ')[0], p.anzahlMilli, p.einzelpreisCent])).toEqual([
      ['Pfand', -4000, 310],
      ['Pfand', -10000, 15],
      ['Leergut', 6000, 310],
      ['Leergut', 10000, 15],
    ]);
    expect(v.posten.filter((p) => p.art === 'kategorie')).toHaveLength(3);
    expect(v.hinweise.some((h) => h.startsWith('4 Positionen als Pfand/Leergut erkannt'))).toBe(
      true,
    );
    expect(v.belegsummeCent).toBe(8146);
    expect(belegBerechnen(daten).summe).toBe(8146);
    expect(belegPruefen(daten, KONTEXT)).toEqual([]);
  });

  it('mirrors the Leergut sign for a Gutschrift and says Position in the singular', () => {
    const m = modellVon('cii-pfand-leergut.xml');
    const gutschrift = {
      ...m,
      typ: '381',
      positionen: [m.positionen.find((p) => p.text.startsWith('Pfand Kasten'))!],
      nachlaesse: [],
    };
    const v = eRechnungVorbelegung(gutschrift);
    expect(v.posten[0]).toMatchObject({ art: 'leergut', anzahlMilli: 4000, einzelpreisCent: 310 });
    expect(v.hinweise.some((h) => h.startsWith('1 Position als Pfand/Leergut erkannt'))).toBe(true);
  });

  it('balances the rounding of a Leergut price through Korrekturen', () => {
    const m = modellVon('cii-pfand-leergut.xml');
    const pfand = m.positionen.find((p) => p.text.startsWith('Pfand Milchflasche'))!;
    // 3 pieces for 1,00 EUR: the price rounds to 33 ct, the booked amount is 0,99 EUR.
    const schief: ERechnung = {
      ...m,
      positionen: [{ ...pfand, mengeMilli: 3000, nettoCent: 100 }],
      nachlaesse: [],
      steuern: [{ steuersatz: 700, grundlageCent: 100, steuerCent: 7 } as ERechnung['steuern'][0]],
    };
    const v = eRechnungVorbelegung(schief);
    expect(v.posten[0]).toMatchObject({ art: 'leergut', anzahlMilli: -3000, einzelpreisCent: 33 });
    expect(v.korrekturen).toEqual([{ steuersatz: 700, nettoCent: 1, steuerCent: 0 }]);
  });

  it('prefills the XRechnung', () => {
    const { v, daten } = entwurf('ubl-xrechnung-rechnung.xml');
    expect(v.belegsummeCent).toBe(13328);
    expect(belegPruefen(daten, KONTEXT)).toEqual([]);
  });
});

describe('Positions-Zuordnung', () => {
  const pos = (p: Partial<ERechnung['positionen'][number]>) =>
    ({
      text: 'Cola 12 x 1l',
      artikelnummer: null,
      gtin: null,
      ...p,
    }) as ERechnung['positionen'][number];

  it('builds keys: Artikelnummer, GTIN, then normalised text', () => {
    expect(positionsSchluessel(pos({ artikelnummer: ' 4711 ', gtin: '123' }))).toEqual({
      schluesselArt: 'artikelnummer',
      schluessel: '4711',
    });
    expect(positionsSchluessel(pos({ gtin: ' 4000 ' }))).toEqual({
      schluesselArt: 'gtin',
      schluessel: '4000',
    });
    expect(positionsSchluessel(pos({ text: '  Cola   12 X 1L ' }))).toEqual({
      schluesselArt: 'text',
      schluessel: 'cola 12 x 1l',
    });
    expect(positionsSchluessel(pos({ text: '   ' }))).toBeNull();
    expect(positionsSchluesselKandidaten(pos({ artikelnummer: '1', gtin: '2' }))).toHaveLength(3);
  });

  it('finds the first candidate with a mapping', () => {
    const z = [
      { schluesselArt: 'text', schluessel: 'cola 12 x 1l' },
      { schluesselArt: 'gtin', schluessel: '2' },
    ] as const;
    expect(zuordnungFinden(z, pos({ gtin: '2' }))).toBe(z[1]);
    expect(zuordnungFinden(z, pos({ gtin: '3' }))).toBe(z[0]);
    expect(zuordnungFinden(z, pos({ text: 'Anderes' }))).toBeNull();
  });

  it('derives the factor from booked count and quantity', () => {
    expect(faktorMilliAus(24000, 2000)).toBe(12000);
    expect(faktorMilliAus(-24000, 2000)).toBe(12000);
    expect(faktorMilliAus(1000, 0)).toBeNull();
    expect(faktorMilliAus(0, 1000)).toBeNull();
  });

  const modell = (): ERechnung => {
    const m = modellVon('cii-pfand-leergut.xml');
    const p = m.positionen.find((x) => !/pfand|leergut/i.test(x.text))!;
    return {
      ...m,
      positionen: [{ ...p, artikelnummer: 'A1', mengeMilli: 2000, nettoCent: 2400 }],
      nachlaesse: [],
    };
  };

  it('turns a Ware mapping into a Ware item with factor, exact amount and no deposit', () => {
    const z: PositionsZuordnung[] = [
      {
        schluesselArt: 'artikelnummer',
        schluessel: 'A1',
        ziel: 'ware',
        wareId: 'w1',
        gebindeId: 'g1',
        faktorMilli: 12000,
        kategorieId: 'k1',
      },
    ];
    const v = eRechnungVorbelegung(modell(), 'alt', z);
    expect(v.posten[0]).toEqual({
      art: 'ware',
      wareId: 'w1',
      gebindeId: 'g1',
      kategorieId: 'k1',
      anzahlMilli: 24000,
      einzelpreisCent: 100,
      gesamtCent: 2400,
      steuersatz: modell().positionen[0]!.steuersatz,
      pfandCent: null,
      eRechnungPosition: 0,
      zuordnungMerken: true,
    });
  });

  it('turns a Kategorie mapping into a Kategorie item with the mapped Artikel', () => {
    const z: PositionsZuordnung[] = [
      {
        schluesselArt: 'artikelnummer',
        schluessel: 'A1',
        ziel: 'kategorie',
        artikel: 'Kopierpapier',
        kategorieId: 'k2',
      },
    ];
    const v = eRechnungVorbelegung(modell(), 'alt', z);
    expect(v.posten[0]).toMatchObject({
      art: 'kategorie',
      text: 'Kopierpapier',
      kategorieId: 'k2',
      anzahlMilli: 2000,
      gesamtCent: 2400,
      eRechnungPosition: 0,
      zuordnungMerken: true,
    });
  });

  it('wins over the Pfand detection and keeps the sign of a Gutschrift', () => {
    const m = modellVon('cii-pfand-leergut.xml');
    const pfand = m.positionen.find((p) => p.text.startsWith('Pfand Kasten'))!;
    const z: PositionsZuordnung[] = [
      {
        schluesselArt: 'text',
        schluessel: pfand.text.toLowerCase().replace(/\s+/g, ' ').trim(),
        ziel: 'ware',
        wareId: 'w1',
        gebindeId: 'g1',
        faktorMilli: 1000,
        kategorieId: null,
      },
    ];
    const v = eRechnungVorbelegung(
      { ...m, typ: '381', positionen: [pfand], nachlaesse: [] },
      null,
      z,
    );
    expect(v.posten[0]).toMatchObject({
      art: 'ware',
      gesamtCent: -pfand.nettoCent,
      kategorieId: null,
    });
    expect(v.hinweise.some((h) => h.includes('Pfand/Leergut erkannt'))).toBe(false);
  });

  it('belegVereinsPosten drops private Ware items too', () => {
    const daten = belegEntwurfDatenSchema.parse({
      posten: [
        {
          art: 'ware',
          wareId: 'w',
          gebindeId: 'g',
          anzahlMilli: 1000,
          einzelpreisCent: 100,
          steuersatz: 700,
          eRechnungPosition: 0,
        },
        {
          art: 'ware',
          wareId: 'w',
          gebindeId: 'g',
          anzahlMilli: 1000,
          einzelpreisCent: 100,
          steuersatz: 700,
          eRechnungPosition: 1,
        },
      ],
      privat: { positionen: [0], mitgliedId: null },
    });
    expect(belegVereinsPosten(daten).posten).toHaveLength(1);
  });
});

describe('privatanteilBerechnen', () => {
  const m = modellVon('cii-en16931-grosshandel.xml');

  it('sums net per rate and rounds the tax per rate', () => {
    expect(privatanteilBerechnen(m, [0, 2])).toEqual({
      nettoCent: 4183,
      steuerCent: 293,
      bruttoCent: 4476,
      jeSteuersatz: [{ satz: 700, nettoCent: 4183, steuerCent: 293 }],
    });
    const gemischt = privatanteilBerechnen(m, [1, 3, 0]);
    expect(gemischt.jeSteuersatz.map((x) => x.satz)).toEqual([1900, 700]);
    expect(gemischt.nettoCent).toBe(1000 + 12500 + 812);
    expect(gemischt.steuerCent).toBe(2565 + 57);
  });

  it('ignores unknown and duplicate indices', () => {
    expect(privatanteilBerechnen(m, [99, 0, 0]).nettoCent).toBe(812);
    expect(privatanteilBerechnen(m, []).bruttoCent).toBe(0);
  });
});

describe('Teilübernahme in belege.ts', () => {
  const privat = [0, 2];
  const aufbau = (zahlweg: 'auslage' | 'bank') => {
    const m = modellVon('cii-en16931-grosshandel.xml');
    const v = eRechnungVorbelegung(m, 'wareneinkauf');
    const anteil = privatanteilBerechnen(m, privat);
    const daten = belegEntwurfDatenSchema.parse({
      rechnungsstellerId: 'r1',
      belegdatum: v.belegdatum,
      modus: 'netto',
      posten: v.posten,
      korrekturen: [],
      belegsummeCent: v.belegsummeCent,
      privat: { positionen: privat, mitgliedId: 'm9' },
      zahlweg,
      bezahldatum: zahlweg === 'bank' ? '2026-12-04' : null,
      mitgliedId: zahlweg === 'auslage' ? 'm1' : null,
      eigenbelegBegruendung: 'Testdatei',
    });
    return { daten, anteil };
  };

  it('removes the private items', () => {
    const { daten } = aufbau('bank');
    const verein = belegVereinsPosten(daten);
    expect(verein.posten.map((p) => (p.art === 'kategorie' ? p.text : ''))).toEqual([
      'Mineralwasser 1,5 l',
      'Einwegbecher 0,3 l (Karton à 1000 Stück)',
      'Treuerabatt',
    ]);
    expect(belegBerechnen(verein).summe).toBe(19946 - 4476);
  });

  it('checks the Belegsumme against club part plus private part', () => {
    const { daten, anteil } = aufbau('bank');
    expect(belegPruefen(daten, { ...KONTEXT, privatCent: anteil.bruttoCent })).toEqual([]);
    expect(belegPruefen(daten, KONTEXT).map((f) => f.feld)).toEqual(['belegsumme']);
  });

  it('Auslage: only the club part is owed, no extra line', () => {
    const { daten, anteil } = aufbau('auslage');
    const zeilen = belegBuchungszeilen(
      belegVereinsPosten(daten),
      { kontoId: AUSLAGEN_KONTO_ID },
      anteil.bruttoCent,
    );
    expect(zeilen.some((z) => z.kontoId === FORDERUNGEN_MITGLIEDER_KONTO_ID)).toBe(false);
    expect(zeilen.reduce((t, z) => t + z.betragCent, 0)).toBe(0);
    expect(zeilen.find((z) => z.kontoId === AUSLAGEN_KONTO_ID)?.betragCent).toBe(-(19946 - 4476));
  });

  it('Bank: private part as Forderung, counter line is the whole payment', () => {
    const { daten, anteil } = aufbau('bank');
    const zeilen = belegBuchungszeilen(
      belegVereinsPosten(daten),
      { kontoId: 'bank' },
      anteil.bruttoCent,
    );
    const forderung = zeilen.find((z) => z.kontoId === FORDERUNGEN_MITGLIEDER_KONTO_ID);
    expect(forderung).toMatchObject({ betragCent: 4476, steuerArt: 'keine', steuerCent: null });
    expect(zeilen.find((z) => z.kontoId === 'bank')?.betragCent).toBe(-19946);
    expect(zeilen.reduce((t, z) => t + z.betragCent, 0)).toBe(0);
    expect(pruefeBuchung).toBeDefined();
  });

  it('without private part nothing changes', () => {
    const m = modellVon('cii-en16931-grosshandel.xml');
    const v = eRechnungVorbelegung(m, 'k');
    const zeilen = belegBuchungszeilen(
      { modus: 'netto', posten: v.posten, korrekturen: [] },
      { kontoId: 'bank' },
    );
    expect(zeilen.some((z) => z.kontoId === FORDERUNGEN_MITGLIEDER_KONTO_ID)).toBe(false);
    expect(zeilen.reduce((t, z) => t + z.betragCent, 0)).toBe(0);
  });
});

describe('Dateitypen', () => {
  it('stores XML under one key', () => {
    expect(belegDateiTypNormalisieren('text/xml')).toBe('application/xml');
    expect(belegDateiTypNormalisieren('application/pdf')).toBe('application/pdf');
    expect(belegDateiSchluessel('a'.repeat(64), 'application/xml')).toBe(
      `belege/${'a'.repeat(64)}.xml`,
    );
  });

  it('knows the attachment names', () => {
    expect(istERechnungAnhangsname('factur-x.xml')).toBe(true);
    expect(istERechnungAnhangsname('ZUGFeRD-invoice.xml')).toBe(true);
    expect(istERechnungAnhangsname('zugferd-INVOICE.xml')).toBe(true);
    expect(istERechnungAnhangsname('foto.xml')).toBe(false);
  });
});

describe('ustAbweichungen', () => {
  const dateien = [
    'cii-en16931-grosshandel.xml',
    'cii-falsche-summe.xml',
    'ubl-xrechnung-rechnung.xml',
    'ubl-creditnote.xml',
    'cii-pfand-leergut.xml',
  ];
  const aufbau = (name: string, privat: number[] = []) => {
    const m = modellVon(name);
    const v = eRechnungVorbelegung(m, 'wareneinkauf');
    const daten = belegEntwurfDatenSchema.parse({
      rechnungsstellerId: 'r1',
      belegdatum: v.belegdatum,
      modus: v.modus,
      posten: v.posten,
      korrekturen: v.korrekturen,
      belegsummeCent: v.belegsummeCent,
      privat: privat.length ? { positionen: privat, mitgliedId: null } : null,
      zahlweg: 'auslage',
      mitgliedId: 'm1',
      datei: null,
      eigenbelegBegruendung: 'Testdatei',
    });
    return { m, daten };
  };

  it.each(dateien)('unchanged suggestion has no deviation (%s)', (name) => {
    const { m, daten } = aufbau(name);
    expect(ustAbweichungen(m, { ...daten, eigenbeleg: false })).toEqual([]);
  });

  it('Teilübernahme has no deviation', () => {
    const { m, daten } = aufbau('cii-en16931-grosshandel.xml', [0, 2]);
    expect(ustAbweichungen(m, { ...daten, eigenbeleg: false })).toEqual([]);
  });

  it('a changed Steuersatz deviates at both rates', () => {
    const { m, daten } = aufbau('cii-en16931-grosshandel.xml');
    const i = daten.posten.findIndex((p) => p.steuersatz === 700);
    const geaendert = {
      ...daten,
      eigenbeleg: false,
      posten: daten.posten.map((p, j) => (j === i ? { ...p, steuersatz: 1900 } : p)),
      korrekturen: [],
    };
    const a = ustAbweichungen(m, geaendert);
    expect(a.map((x) => x.satz)).toEqual([1900, 700]);
    expect(a[0]!.belegCent).toBeGreaterThan(a[0]!.eRechnungCent);
    expect(a[1]!.belegCent).toBeLessThan(a[1]!.eRechnungCent);
  });

  it('an Eigenbeleg is not checked', () => {
    const { m, daten } = aufbau('cii-en16931-grosshandel.xml');
    expect(
      ustAbweichungen(m, {
        ...daten,
        eigenbeleg: true,
        posten: daten.posten.map((p) => ({ ...p, steuersatz: 1900 })),
        korrekturen: [],
      }),
    ).toEqual([]);
  });
});

describe('Gutschrift, Storno und negative Rechnungen', () => {
  // Minimal CII (EN 16931) with one line, 19 % tax; `vz` = -1 writes all amounts and the quantity negative.
  const cii = (opt: { typ: string; bezug?: string; vz: 1 | -1 }): string => {
    const z = (cent: number) => ((opt.vz * cent) / 100).toFixed(2);
    return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument><ram:ID>K-1</ram:ID><ram:TypeCode>${opt.typ}</ram:TypeCode><ram:IssueDateTime><udt:DateTimeString format="102">20261210</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>1</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>Flyer</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>0.25</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="H87">${opt.vz * 100}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${z(2500)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>
    <ram:ApplicableHeaderTradeAgreement>
      <ram:SellerTradeParty><ram:Name>Druckerei Muster</ram:Name><ram:PostalTradeAddress><ram:PostcodeCode>04109</ram:PostcodeCode><ram:LineOne>Druckweg 7</ram:LineOne><ram:CityName>Leipzig</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress><ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">DE987654321</ram:ID></ram:SpecifiedTaxRegistration></ram:SellerTradeParty>
      <ram:BuyerTradeParty><ram:Name>Beispiel-Verein e. V.</ram:Name><ram:PostalTradeAddress><ram:PostcodeCode>04107</ram:PostcodeCode><ram:LineOne>Vereinsweg 2</ram:LineOne><ram:CityName>Leipzig</ram:CityName><ram:CountryID>DE</ram:CountryID></ram:PostalTradeAddress></ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery/>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      ${opt.bezug ? `<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${opt.bezug}</ram:IssuerAssignedID><ram:FormattedIssueDateTime><qdt:DateTimeString xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" format="102">20261201</qdt:DateTimeString></ram:FormattedIssueDateTime></ram:InvoiceReferencedDocument>` : ''}
      <ram:ApplicableTradeTax><ram:CalculatedAmount>${z(475)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>${z(2500)}</ram:BasisAmount><ram:CategoryCode>S</ram:CategoryCode><ram:RateApplicablePercent>19</ram:RateApplicablePercent></ram:ApplicableTradeTax>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${z(2500)}</ram:LineTotalAmount><ram:TaxBasisTotalAmount>${z(2500)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${z(475)}</ram:TaxTotalAmount><ram:GrandTotalAmount>${z(2975)}</ram:GrandTotalAmount><ram:DuePayableAmount>${z(2975)}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;
  };
  const lese = (xml: string): ERechnung => {
    const r = eRechnungLesen(xml);
    if (!r.ok) throw new Error(r.fehler);
    return r.modell;
  };
  // Everything but the missing Leistungszeitpunkt of the minimal fixtures.
  const rechenfehler = (m: ERechnung) =>
    eRechnungPruefen(m).meldungen.filter((x) => x.code !== 'C4-UStG-6');
  const pruefe = (m: ERechnung) => {
    const v = eRechnungVorbelegung(m, 'wareneinkauf');
    const daten = belegEntwurfDatenSchema.parse({
      rechnungsstellerId: 'r1',
      belegdatum: v.belegdatum,
      modus: v.modus,
      posten: v.posten,
      korrekturen: v.korrekturen,
      belegsummeCent: v.belegsummeCent,
      privat: null,
      zahlweg: 'auslage',
      mitgliedId: 'm1',
      datei: null,
      eigenbelegBegruendung: 'Testdatei',
    });
    return { v, abweichung: ustAbweichungen(m, { ...daten, eigenbeleg: false }) };
  };

  it('reads BT-25/BT-26 from a CII 381', () => {
    const m = lese(cii({ typ: '381', bezug: 'RE-1', vz: 1 }));
    expect(m.bezuege).toEqual([{ nummer: 'RE-1', datum: '2026-12-01' }]);
    const { v, abweichung } = pruefe(m);
    expect(v.belegsummeCent).toBe(-2975);
    expect((v.posten[0] as { gesamtCent: number }).gesamtCent).toBe(-2500);
    expect(abweichung).toEqual([]);
    expect(rechenfehler(m)).toEqual([]);
  });

  it('reads BillingReference from a UBL CreditNote', () => {
    const xml = lade('ubl-creditnote.xml').replace(
      '<cac:AccountingSupplierParty>',
      '<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>RE-7</cbc:ID><cbc:IssueDate>2026-11-30</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference><cac:AccountingSupplierParty>',
    );
    const m = lese(xml);
    expect(m.bezuege).toEqual([{ nummer: 'RE-7', datum: '2026-11-30' }]);
    expect(pruefe(m).abweichung).toEqual([]);
    expect(modellVon('ubl-creditnote.xml').bezuege).toEqual([]);
  });

  it('keeps negative amounts of a CII 384 as they are', () => {
    const m = lese(cii({ typ: '384', bezug: 'RE-1', vz: -1 }));
    expect(m.bezuege).toHaveLength(1);
    expect(m.summen.bruttoCent).toBe(-2975);
    const { v, abweichung } = pruefe(m);
    expect(v.belegsummeCent).toBe(-2975);
    expect((v.posten[0] as { gesamtCent: number }).gesamtCent).toBe(-2500);
    expect(abweichung).toEqual([]);
    expect(rechenfehler(m)).toEqual([]);
  });

  it('keeps a negative quantity of a 380 as it is', () => {
    const m = lese(cii({ typ: '380', vz: -1 }));
    expect(m.bezuege).toEqual([]);
    expect(m.positionen[0]?.mengeMilli).toBe(-100000);
    const { v, abweichung } = pruefe(m);
    expect(v.belegsummeCent).toBe(-2975);
    expect(abweichung).toEqual([]);
    expect(rechenfehler(m)).toEqual([]);
  });
});
