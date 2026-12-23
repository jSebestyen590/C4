import { describe, expect, it } from 'vitest';
import { belegBerechnen } from './belege';
import { pruefeBuchung } from './finanzen';
import {
  ERLOESE_OFFEN_KONTO_ID,
  FORDERUNGEN_KONTO_ID,
  rechnungBerechnen,
  rechnungDateiSchluessel,
  rechnungEntwurfDatenSchema,
  rechnungNummer,
  rechnungPruefen,
  rechnungStatus,
  rechnungStellungsZeilen,
  rechnungUeberfaellig,
  rechnungWarnungen,
  rechnungZahlungPruefen,
  rechnungZahlungsZeilen,
  rechnungZahlungSchema,
  faelligAm,
  letzterPreisJeGebinde,
  warenGebindeKey,
  type RechnungEntwurfDaten,
  rechnungTextFuellen,
  rechnungVersandFuellen,
  RECHNUNG_VERSAND_TEXT_STANDARD,
  RECHNUNG_VERSAND_PLATZHALTER,
  anschriftBilden,
  kontaktBilden,
  adresseZerlegen,
  rechnungEinstellungenEingabeSchema,
  rechnungsempfaengerEingabeSchema,
  rechnungsempfaengerAendernSchema,
  RECHNUNG_EINHEIT_CODES,
} from './rechnungen';
import { STEUERSATZ_ZEITRAEUME_SEED } from './steuersaetze';

const frei = (
  einzelpreisCent: number,
  steuersatz = 1900,
  erloesKontoId = 'e1',
  anzahlMilli = 1000,
) => ({
  art: 'frei' as const,
  text: 'Leistung',
  anzahlMilli,
  einzelpreisCent,
  steuersatz,
  erloesKontoId,
  preisFormel: null,
  einheitCode: 'C62' as const,
});
const ware = (einzelpreisCent: number, pfandCent: number | null, steuersatz = 700) => ({
  art: 'ware' as const,
  wareId: 'w1',
  gebindeId: 'g1',
  text: 'Cola',
  anzahlMilli: 1000,
  einzelpreisCent,
  pfandCent,
  steuersatz,
  erloesKontoId: 'e2',
  preisFormel: null,
  einheitCode: 'C62' as const,
});

const kontext = { heute: '2026-11-23', zeitraeume: STEUERSATZ_ZEITRAEUME_SEED };
const daten = (over: Partial<RechnungEntwurfDaten> = {}): RechnungEntwurfDaten =>
  rechnungEntwurfDatenSchema.parse({
    empfaenger: { typ: 'extern', id: 'x' },
    leistungVon: '2026-11-20',
    betreff: 'Getränke',
    posten: [frei(10000)],
    ...over,
  });

describe('rechnungBerechnen', () => {
  it('uses the Beleg calculation (gross, mixed rates, deposit)', () => {
    const r = { modus: 'brutto' as const, posten: [frei(10000, 1900), ware(2100, 310)] };
    const b = rechnungBerechnen(r);
    expect(b.summe).toBe(10000 + 2410);
    expect(b.pfandBetraege).toEqual([0, 310]);
    expect(b.jeSteuersatz.map((g) => g.satz)).toEqual([1900, 700]);
    expect(b.fehler).toEqual([]);
  });

  it('calculates the tax on the sum of a rate when net', () => {
    const b = rechnungBerechnen({
      modus: 'netto',
      posten: [frei(333, 1900), frei(333, 1900), frei(333, 1900)],
    });
    // 999 net, tax round(999 * 0.19) = 190 (not 3 x 63)
    expect(b.jeSteuersatz).toEqual([{ satz: 1900, netto: 999, steuer: 190, brutto: 1189 }]);
  });

  it('matches belegBerechnen', () => {
    const p = [frei(1234, 1900), frei(99, 700)];
    expect(rechnungBerechnen({ modus: 'brutto', posten: p }).summe).toBe(
      belegBerechnen({
        modus: 'brutto',
        korrekturen: [],
        posten: p.map((x) => ({ ...x, art: 'kategorie' as const })),
      }).summe,
    );
  });
});

describe('journal lines', () => {
  const konten = ['e1', 'e2', 'bank', 'pfand', FORDERUNGEN_KONTO_ID, ERLOESE_OFFEN_KONTO_ID].map(
    (id) => ({ id, name: id, stueckelung: false, archiviert: false }),
  );

  it('books the Stellung without revenue and tax', () => {
    const z = rechnungStellungsZeilen(11900);
    expect(z.map((x) => [x.kontoId, x.betragCent, x.steuerArt])).toEqual([
      [FORDERUNGEN_KONTO_ID, 11900, 'keine'],
      [ERLOESE_OFFEN_KONTO_ID, -11900, 'keine'],
    ]);
    expect(pruefeBuchung({ zeilen: z }, konten)).toEqual([]);
  });

  it('books the payment with USt per Erlöskonto and rate, deposit against Pfand', () => {
    const r = {
      modus: 'brutto' as const,
      posten: [frei(11900, 1900, 'e1'), ware(2100, 310)],
    };
    const z = rechnungZahlungsZeilen(r, { kontoId: 'bank' });
    expect(z[0]).toMatchObject({ kontoId: 'bank', betragCent: 14310 });
    expect(z[1]).toMatchObject({ kontoId: FORDERUNGEN_KONTO_ID, betragCent: -14310 });
    expect(z[2]).toMatchObject({ kontoId: ERLOESE_OFFEN_KONTO_ID, betragCent: 14310 });
    expect(z.find((x) => x.kontoId === 'e1')).toMatchObject({
      betragCent: -11900,
      nettoCent: -10000,
      steuerCent: -1900,
      steuersatz: 1900,
      steuerArt: 'ust',
    });
    const e2 = z.find((x) => x.kontoId === 'e2')!;
    const pfand = z.find((x) => x.kontoId === 'pfand')!;
    expect(e2).toMatchObject({ betragCent: -2100, steuerArt: 'ust', steuersatz: 700 });
    expect(pfand).toMatchObject({ betragCent: -310, steuerArt: 'ust', steuersatz: 700 });
    expect(e2.nettoCent! + pfand.nettoCent!).toBe(-Math.round((2410 * 10000) / 10700));
    expect(z.reduce((s, x) => s + x.betragCent, 0)).toBe(0);
    expect(pruefeBuchung({ zeilen: z }, konten)).toEqual([]);
  });

  it('puts the money on the Fach with the Stückelung', () => {
    const z = rechnungZahlungsZeilen(
      { modus: 'brutto', posten: [frei(5000)] },
      { kontoId: 'safe', stueckelung: [{ nennwertCent: 5000, anzahl: 1 }] },
    );
    expect(z[0]).toMatchObject({
      kontoId: 'safe',
      stueckelung: [{ nennwertCent: 5000, anzahl: 1 }],
    });
  });

  it('books net invoices with tax on top', () => {
    const z = rechnungZahlungsZeilen(
      { modus: 'netto', posten: [frei(10000)] },
      { kontoId: 'bank' },
    );
    expect(z[0]!.betragCent).toBe(11900);
    expect(z[3]).toMatchObject({ betragCent: -11900, nettoCent: -10000, steuerCent: -1900 });
  });

  it('books a 0 % item without USt fields', () => {
    const z = rechnungZahlungsZeilen(
      { modus: 'brutto', posten: [frei(5000, 0)] },
      { kontoId: 'bank' },
    );
    expect(z[3]).toMatchObject({ betragCent: -5000, steuerArt: 'keine', nettoCent: null });
  });
});

describe('rechnungPruefen', () => {
  it('accepts a complete draft', () => {
    expect(rechnungPruefen(daten(), kontext)).toEqual([]);
  });

  it('reports missing fields with table and row', () => {
    const f = rechnungPruefen(
      daten({
        empfaenger: null,
        leistungVon: null,
        betreff: '',
        posten: [
          { ...frei(100), erloesKontoId: null, text: '' },
          { ...ware(100, null), wareId: null, erloesKontoId: null },
        ],
      }),
      kontext,
    ).map((x) => x.meldung);
    expect(f).toContain('Bitte wähle einen Empfänger.');
    expect(f).toContain('Bitte gib das Leistungsdatum an.');
    expect(f).toContain('Bitte gib einen Betreff an.');
    expect(f).toContain('Freitext, Zeile 1: Bitte wähle eine Erlös-Kategorie.');
    expect(f).toContain('Freitext, Zeile 1: Bitte gib den Text an.');
    expect(f).toContain('Waren, Zeile 1: Bitte wähle eine Ware.');
  });

  it('rejects an invalid tax rate and a zero total', () => {
    const f = rechnungPruefen(daten({ posten: [frei(0, 1234)] }), kontext).map((x) => x.meldung);
    expect(f.some((m) => m.startsWith('Freitext, Zeile 1: Der Steuersatz 12,34 %'))).toBe(true);
    expect(f).toContain('Die Rechnung muss einen Betrag über 0 € ergeben.');
  });
});

describe('rechnungWarnungen', () => {
  it('warns about a future service date, a high amount and zero prices', () => {
    const w = rechnungWarnungen({
      daten: daten({ leistungVon: '2026-12-01', posten: [frei(60000), frei(0)] }),
      heute: '2026-11-23',
    }).map((x) => x.code);
    expect(w).toEqual(['leistung_zukunft', 'hoher_betrag', 'preis_null']);
  });
  it('has no warnings for a normal draft', () => {
    expect(rechnungWarnungen({ daten: daten(), heute: '2026-11-23' })).toEqual([]);
  });
});

describe('rechnungZahlungPruefen', () => {
  const k = { heute: '2026-11-23', rechnungsdatum: '2026-11-20', bruttoCent: 5000 };
  it('rejects a future payment date, warns before the Rechnungsdatum', () => {
    expect(
      rechnungZahlungPruefen(
        { zahlweg: 'bank', datum: '2026-11-24', fachId: null, stueckelung: [] },
        k,
      ).fehler,
    ).toHaveLength(1);
    expect(
      rechnungZahlungPruefen(
        { zahlweg: 'bank', datum: '2026-11-19', fachId: null, stueckelung: [] },
        k,
      ).warnungen.map((w) => w.code),
    ).toEqual(['zahlung_vor_rechnung']);
  });
  it('checks Fach and Stückelung for cash', () => {
    const bar = (stueckelung: { nennwertCent: number; anzahl: number }[], fachId: string | null) =>
      rechnungZahlungPruefen({ zahlweg: 'bar', datum: '2026-11-22', fachId, stueckelung }, k)
        .fehler;
    expect(bar([{ nennwertCent: 5000, anzahl: 1 }], 'safe')).toEqual([]);
    expect(bar([{ nennwertCent: 1000, anzahl: 1 }], 'safe')[0]).toMatch(/passt nicht/);
    expect(bar([], null)).toHaveLength(2);
  });
  it('requires a Fach for cash in the schema', () => {
    const r = rechnungZahlungSchema.safeParse({
      idempotenzSchluessel: crypto.randomUUID(),
      zahlweg: 'bar',
      datum: '2026-11-22',
    });
    expect(r.success).toBe(false);
  });
});

describe('number, status, due date', () => {
  it('formats the number with three digits and the year', () => {
    expect(rechnungNummer(2027, 1)).toBe('001-2027');
    expect(rechnungNummer(2027, 1234)).toBe('1234-2027');
  });
  it('derives the status', () => {
    const s = (istStorno: boolean, stornoRechnungVorhanden: boolean, bezahlt: boolean) =>
      rechnungStatus({ istStorno, stornoRechnungVorhanden, bezahlt });
    expect(s(false, false, false)).toBe('gestellt');
    expect(s(false, false, true)).toBe('bezahlt');
    expect(s(false, true, false)).toBe('storniert');
    expect(s(true, false, false)).toBe('storniert');
  });
  it('marks overdue only for gestellt', () => {
    expect(rechnungUeberfaellig('gestellt', '2026-11-22', '2026-11-23')).toBe(true);
    expect(rechnungUeberfaellig('gestellt', '2026-11-23', '2026-11-23')).toBe(false);
    expect(rechnungUeberfaellig('bezahlt', '2026-01-01', '2026-11-23')).toBe(false);
  });
  it('adds the Zahlungsziel', () => {
    expect(faelligAm('2026-12-20', 14)).toBe('2027-01-03');
  });
  it('builds the archive key', () => {
    expect(rechnungDateiSchluessel('ab')).toBe('rechnungen/ab.pdf');
  });
});

describe('letzterPreisJeGebinde', () => {
  it('takes the newest price per Ware and Gebinde and converts net to gross', () => {
    const preise = letzterPreisJeGebinde([
      { wareId: 'w', gebindeId: 'g', modus: 'netto', einzelpreisCent: 1000, steuersatz: 1900 },
      { wareId: 'w', gebindeId: 'g', modus: 'brutto', einzelpreisCent: 500, steuersatz: 1900 },
      { wareId: 'w', gebindeId: 'h', modus: 'brutto', einzelpreisCent: 700, steuersatz: 700 },
      { wareId: null, gebindeId: null, modus: 'brutto', einzelpreisCent: 1, steuersatz: 0 },
    ]);
    expect(preise.get(warenGebindeKey('w', 'g'))).toBe(1190);
    expect(preise.get(warenGebindeKey('w', 'h'))).toBe(700);
    expect(preise.size).toBe(2);
  });
});

describe('rechnungTextFuellen', () => {
  const werte = {
    nummer: '001-2027',
    faellig: '29.01.2027',
    betrag: '119,00 €',
    bank: 'Sparkasse',
    iban: 'DE02',
    bic: 'WELA',
  };
  it('replaces all placeholders, also repeated ones', () => {
    expect(
      rechnungTextFuellen(
        '{nummer} bis {faellig}: {betrag} ({nummer}) {bank} {iban} {bic} {x}',
        werte,
      ),
    ).toBe('001-2027 bis 29.01.2027: 119,00 € (001-2027) Sparkasse DE02 WELA {x}');
  });
  it('falls back to the default text when empty', () => {
    for (const leer of [null, undefined, '  ']) {
      const t = rechnungTextFuellen(leer, werte);
      expect(t).toContain('29.01.2027');
      expect(t).toContain('001-2027');
      expect(t).not.toContain('{');
    }
  });
});

describe('rechnungVersandFuellen', () => {
  const werte = {
    nummer: '001-2027',
    datum: '01.01.2027',
    faellig: '29.01.2027',
    betrag: '119,00 €',
    empfaenger: 'Muster GmbH',
    verein: 'C4 e. V.',
  };
  it('fills subject and text, unknown placeholders stay', () => {
    expect(
      rechnungVersandFuellen(
        { versandBetreff: 'Re {nummer} {x}', versandText: '{empfaenger}' },
        werte,
      ),
    ).toEqual({ betreff: 'Re 001-2027 {x}', text: 'Muster GmbH' });
  });
  it('falls back to the defaults when empty', () => {
    for (const leer of [{}, { versandBetreff: null, versandText: '  ' }]) {
      const r = rechnungVersandFuellen(leer, werte);
      expect(r.betreff).toBe('Rechnung 001-2027');
      expect(r.text).toContain('119,00 €');
      expect(r.text).toContain('C4 e. V.');
      expect(r.text).not.toContain('{');
    }
  });
  it('documents every placeholder of the default text', () => {
    const bekannt = RECHNUNG_VERSAND_PLATZHALTER.map((p) => p.platzhalter);
    for (const m of RECHNUNG_VERSAND_TEXT_STANDARD.match(/\{\w+\}/g) ?? [])
      expect(bekannt).toContain(m);
  });
});

describe('Anschrift und Kontakt', () => {
  it('builds the address, with the country only outside Germany', () => {
    expect(anschriftBilden({ strasse: 'Weg 1', plz: '04109', ort: 'Leipzig', land: 'DE' })).toBe(
      'Weg 1\n04109 Leipzig',
    );
    expect(anschriftBilden({ strasse: 'Weg 1', plz: '1010', ort: 'Wien', land: 'AT' })).toBe(
      'Weg 1\n1010 Wien\nAT',
    );
  });
  it('builds the contact from the non-empty parts', () => {
    expect(
      kontaktBilden({ kontaktName: 'Anna', kontaktTelefon: '0341 1', kontaktEmail: 'a@b.de' }),
    ).toBe('Anna\nTel. 0341 1\na@b.de');
    expect(kontaktBilden({ kontaktName: null, kontaktTelefon: '', kontaktEmail: 'a@b.de' })).toBe(
      'a@b.de',
    );
    expect(kontaktBilden({})).toBeNull();
  });
});

describe('adresseZerlegen', () => {
  it('stays fast on long runs of whitespace (no backtracking)', () => {
    const leer = ' '.repeat(100_000);
    const start = performance.now();
    adresseZerlegen(`a,${leer}12345${leer}`);
    adresseZerlegen(`12345${leer}x${leer}\n${leer}`);
    expect(adresseZerlegen(`Weg 1,${leer}04109${leer}Leipzig`)).toEqual({
      strasse: 'Weg 1',
      plz: '04109',
      ort: 'Leipzig',
      land: 'DE',
    });
    expect(performance.now() - start).toBeLessThan(500);
  });
  it('splits street lines and PLZ Ort', () => {
    expect(adresseZerlegen('Musterstr. 5\n04109 Leipzig')).toEqual({
      strasse: 'Musterstr. 5',
      plz: '04109',
      ort: 'Leipzig',
      land: 'DE',
    });
  });
  it('keeps extra lines in the street, trims and skips empty lines', () => {
    expect(adresseZerlegen('  c/o Meier \r\n\n Weg 2 \n 10115   Berlin Mitte \n')).toEqual({
      strasse: 'c/o Meier\nWeg 2',
      plz: '10115',
      ort: 'Berlin Mitte',
      land: 'DE',
    });
  });
  it('drops a trailing line naming Germany', () => {
    expect(adresseZerlegen('Weg 1\n04109 Leipzig\nDeutschland')).toMatchObject({
      strasse: 'Weg 1',
      plz: '04109',
      ort: 'Leipzig',
    });
  });
  it('splits a single line with a comma', () => {
    expect(adresseZerlegen('Weg 1, 04109 Leipzig')).toMatchObject({
      strasse: 'Weg 1',
      plz: '04109',
      ort: 'Leipzig',
    });
  });
  it('without a PLZ the last line is the Ort', () => {
    expect(adresseZerlegen('Weg 1\nLeipzig')).toEqual({
      strasse: 'Weg 1',
      plz: null,
      ort: 'Leipzig',
      land: 'DE',
    });
  });
  it('handles a single line and only PLZ Ort', () => {
    expect(adresseZerlegen('Weg 1')).toEqual({ strasse: 'Weg 1', plz: null, ort: '', land: 'DE' });
    expect(adresseZerlegen('04109 Leipzig')).toEqual({
      strasse: '',
      plz: '04109',
      ort: 'Leipzig',
      land: 'DE',
    });
    expect(adresseZerlegen('  ')).toEqual({ strasse: '', plz: null, ort: '', land: 'DE' });
  });
});

describe('Stammdaten-Schemas', () => {
  const verein = {
    vereinsname: 'C4',
    strasse: 'Weg 1',
    plz: '04109',
    ort: 'Leipzig',
    steuernummer: '1',
    bankName: 'B',
    iban: 'DE02',
    bic: 'WELA',
    zahlungszielTage: 14,
  };
  it('defaults the country and treats empty optional fields as null', () => {
    const e = rechnungEinstellungenEingabeSchema.parse({
      ...verein,
      kontaktEmail: '',
      versandText: ' ',
    });
    expect(e).toMatchObject({
      land: 'DE',
      kontaktEmail: null,
      rechnungEmail: null,
      versandBetreff: null,
      versandText: null,
    });
    expect(e).not.toHaveProperty('anschrift');
  });
  it('requires street, PLZ and Ort and validates country and e-mails', () => {
    for (const feld of ['strasse', 'plz', 'ort'])
      expect(rechnungEinstellungenEingabeSchema.safeParse({ ...verein, [feld]: ' ' }).success).toBe(
        false,
      );
    expect(rechnungEinstellungenEingabeSchema.safeParse({ ...verein, land: 'de' }).success).toBe(
      false,
    );
    expect(
      rechnungEinstellungenEingabeSchema.safeParse({ ...verein, rechnungEmail: 'kein-mail' })
        .success,
    ).toBe(false);
    expect(
      rechnungEinstellungenEingabeSchema.safeParse({ ...verein, versandText: 'x'.repeat(2001) })
        .success,
    ).toBe(false);
  });
  it('validates external recipients', () => {
    const e = { name: 'Muster', strasse: 'Weg 1', plz: '04109', ort: 'Leipzig' };
    expect(rechnungsempfaengerEingabeSchema.parse(e)).toMatchObject({
      land: 'DE',
      kaeuferreferenz: null,
    });
    expect(
      rechnungsempfaengerEingabeSchema.safeParse({ ...e, kaeuferreferenz: 'x'.repeat(101) })
        .success,
    ).toBe(false);
    expect(rechnungsempfaengerEingabeSchema.safeParse({ ...e, ort: '' }).success).toBe(false);
  });
  it('allows a partial change but not an empty one', () => {
    expect(rechnungsempfaengerAendernSchema.parse({ ort: 'Halle' })).toEqual({ ort: 'Halle' });
    expect(rechnungsempfaengerAendernSchema.safeParse({}).success).toBe(false);
    expect(rechnungsempfaengerAendernSchema.safeParse({ land: 'x' }).success).toBe(false);
  });
});

describe('Posten: Einheit und Steuersatz', () => {
  it('defaults the unit code to C62 and rejects unknown codes', () => {
    const d = daten({ posten: [frei(100), ware(100, null)] });
    expect(d.posten.map((p) => p.einheitCode)).toEqual(['C62', 'C62']);
    expect(RECHNUNG_EINHEIT_CODES).toContain('LTR');
    expect(
      rechnungEntwurfDatenSchema.safeParse({ posten: [{ ...frei(100), einheitCode: 'ZZZ' }] })
        .success,
    ).toBe(false);
  });
  it('rejects a 0 % item', () => {
    const f = rechnungPruefen(daten({ posten: [frei(100, 0)] }), kontext).map((x) => x.meldung);
    expect(f.some((m) => m.startsWith('Freitext, Zeile 1: Der Steuersatz 0 %'))).toBe(true);
  });
});

describe('rechnungBerechnen: Netto je Position (EN 16931)', () => {
  type P = Parameters<typeof rechnungBerechnen>[0]['posten'][number];

  /** The Schematron rules the XML of A2 must meet, plus the sums. */
  const pruefe = (modus: 'brutto' | 'netto', posten: P[]) => {
    const b = rechnungBerechnen({ modus, posten });
    const positionen = posten.flatMap((p, i) => [
      { satz: p.steuersatz, netto: b.nettoCent[i]!, brutto: b.postenBetraege[i]! },
      ...(b.pfandNettoCent[i] === null
        ? []
        : [{ satz: p.steuersatz, netto: b.pfandNettoCent[i]!, brutto: b.pfandBetraege[i]! }]),
    ]);
    // BR-CO-10: sum of the position nets = BT-106 (sum of the nets per rate)
    expect(positionen.reduce((s, x) => s + x.netto, 0)).toBe(
      b.jeSteuersatz.reduce((s, g) => s + g.netto, 0),
    );
    for (const g of b.jeSteuersatz) {
      // BR-S-08: the positions of a rate add up to its net (BT-116)
      expect(positionen.filter((x) => x.satz === g.satz).reduce((s, x) => s + x.netto, 0)).toBe(
        g.netto,
      );
      // BR-CO-17: the Schematron (CII) allows +-1.00 currency unit, we keep 1 ct
      expect(Math.abs(g.steuer - Math.round((g.netto * g.satz) / 10000))).toBeLessThanOrEqual(1);
      expect(g.netto + g.steuer).toBe(g.brutto);
    }
    expect(b.jeSteuersatz.reduce((s, g) => s + g.netto + g.steuer, 0)).toBe(b.summe);
    if (modus === 'brutto')
      for (const x of positionen)
        expect(Math.abs(x.netto - (x.brutto * 10000) / (10000 + x.satz))).toBeLessThanOrEqual(1);
    return b;
  };

  it('is the typed amount in net mode, deposit as its own position', () => {
    const b = pruefe('netto', [frei(333), { ...ware(210, 31, 1900), anzahlMilli: 3000 }]);
    expect(b.nettoCent).toEqual([333, 630]);
    expect(b.pfandNettoCent).toEqual([null, 93]);
  });

  it('rounds a single crooked gross price', () => {
    const b = pruefe('brutto', [frei(16, 1900)]);
    // 0.16 gross: net 0.13 (0.1345), tax 0.03
    expect(b.nettoCent).toEqual([13]);
    expect(b.jeSteuersatz).toEqual([{ satz: 1900, netto: 13, steuer: 3, brutto: 16 }]);
  });

  it('distributes the rest over three items of 1.99', () => {
    const b = pruefe('brutto', [frei(199), frei(199), frei(199)]);
    // 5.97 gross: net 5.02 (5.0168); single rounded: 1.67 each = 5.01
    expect(b.jeSteuersatz[0]!.netto).toBe(502);
    expect(b.nettoCent.reduce((s, x) => s + x, 0)).toBe(502);
    expect(b.nettoCent).toEqual([168, 167, 167]);
  });

  it('handles seven mixed items of 0.33', () => {
    const posten = [19, 7, 19, 7, 19, 7, 19].map((s) => frei(33, s * 100));
    pruefe('brutto', posten);
  });

  it('handles deposit positions with the rate of the item', () => {
    const b = pruefe('brutto', [ware(199, 25, 1900), ware(99, 8, 700), frei(333, 1900)]);
    expect(b.pfandNettoCent[0]).not.toBeNull();
    expect(b.pfandNettoCent[2]).toBeNull();
  });

  it('handles a negative position (discount)', () => {
    pruefe('brutto', [frei(1999), frei(-250), frei(333, 700), frei(-17, 700)]);
    pruefe('netto', [frei(1999), frei(-250)]);
  });

  it('holds for many systematic and pseudo-random cases', () => {
    let seed = 12345;
    const zufall = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    // systematic: every small price, one to four items
    for (let c = 1; c <= 400; c++) {
      pruefe('brutto', [frei(c)]);
      pruefe('brutto', [frei(c), frei(c)]);
      pruefe('brutto', [frei(c, 700), frei(c), frei(c, 700), frei(c)]);
    }
    for (let n = 0; n < 3000; n++) {
      const anzahl = 1 + zufall(12);
      const posten: P[] = Array.from({ length: anzahl }, () => {
        const preis = zufall(20000) - (zufall(8) === 0 ? 5000 : 0);
        const satz = zufall(2) === 0 ? 1900 : 700;
        const menge = (1 + zufall(5000)) as number;
        const pfand = zufall(3) === 0 ? zufall(300) : null;
        return zufall(2) === 0
          ? { ...frei(preis, satz), anzahlMilli: menge }
          : { ...ware(preis, pfand, satz), anzahlMilli: menge };
      });
      pruefe('brutto', posten);
      pruefe('netto', posten);
    }
  });
});
