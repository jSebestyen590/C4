import { describe, expect, it } from 'vitest';
import {
  anschrift,
  centAus,
  emailAusHyperlink,
  empfaengerName,
  gebindeVorschlag,
  saldoBerechnen,
  steuersatzArtAus,
} from './mapping';

describe('Steuersatz', () => {
  it('ordnet die Access-Werte den Arten zu', () => {
    expect(steuersatzArtAus('0.19')).toBe('regel');
    expect(steuersatzArtAus('0.16')).toBe('regel');
    expect(steuersatzArtAus('0.07000000000001')).toBe('ermaessigt');
    expect(steuersatzArtAus('0.05')).toBe('ermaessigt');
    expect(steuersatzArtAus('0')).toBe('keine');
    expect(steuersatzArtAus('0.12')).toBeNull();
    expect(steuersatzArtAus('')).toBeNull();
  });
});

describe('Geld', () => {
  it('rundet auf Cent', () => {
    expect(centAus('1.5000')).toBe(150);
    expect(centAus('0.1')).toBe(10);
    expect(centAus('')).toBe(0);
    expect(centAus('-2.2500')).toBe(-225);
  });
});

describe('Gebinde-Mapping', () => {
  const g = (o: Record<string, string>) => gebindeVorschlag({ Gebinde_ID: '1', Pfand: '', ...o });

  it('Obergebinde wird Kasten mit Untergebinde und Anzahl', () => {
    expect(g({ Kolli: '20', Untereinheit: '5', Pfand: '1.5' })).toMatchObject({
      menge: null,
      einheit: null,
      verpackungseinheit: 'kasten',
      unterAccessId: '5',
      unterAnzahl: 20,
      pfandCent: 150,
    });
  });
  it('Liter: Flasche, ab 10 l Fass', () => {
    expect(g({ Einheit: 'l', Volumen: '0.5', Pfand: '0.08' })).toMatchObject({
      menge: 0.5,
      einheit: 'l',
      verpackungseinheit: 'flasche',
      pfandCent: 8,
    });
    expect(g({ Einheit: 'l', Volumen: '30' })).toMatchObject({
      verpackungseinheit: 'fass',
      pfandCent: null,
    });
  });
  it('kg wird Packung', () => {
    expect(g({ Einheit: 'kg', Volumen: '2' })).toMatchObject({
      menge: 2,
      einheit: 'kg',
      verpackungseinheit: 'packung',
    });
  });
  it('Stück, Rahmen und Flasche werden 1 stk', () => {
    expect(g({ Einheit: 'Stück' })).toMatchObject({
      menge: 1,
      einheit: 'stk',
      verpackungseinheit: 'packung',
    });
    expect(g({ Einheit: 'Rahmen' })).toMatchObject({
      menge: 1,
      einheit: 'stk',
      verpackungseinheit: 'packung',
    });
    expect(g({ Einheit: 'Flasche' })).toMatchObject({
      menge: 1,
      einheit: 'stk',
      verpackungseinheit: 'flasche',
    });
  });
  it('unbekannte Einheit bleibt leer mit Hinweis', () => {
    const v = g({ Einheit: 'Eimer' });
    expect(v.einheit).toBeNull();
    expect(v.hinweis).toContain('unbekannt');
  });
});

describe('Empfänger', () => {
  const e = {
    Vorname: 'Erika',
    Nachname: 'Muster',
    Abteilung: 'Einkauf',
    c_o: 'Firma X',
    Strasse: 'Teststr.',
    Hausnummer: '5a',
    PLZ: '04109',
    Ort: 'Leipzig',
  };
  it('baut Namen und mehrzeilige Anschrift', () => {
    expect(empfaengerName(e)).toBe('Erika Muster');
    expect(anschrift(e)).toBe('Einkauf\nc/o Firma X\nTeststr. 5a\n04109 Leipzig');
  });
  it('lässt leere Teile weg und nutzt die Abteilung als Namen', () => {
    const nur = { Abteilung: 'Verein', Strasse: 'Weg', Hausnummer: '', PLZ: '', Ort: 'Leipzig' };
    expect(empfaengerName(nur)).toBe('Verein');
    expect(anschrift(nur)).toBe('Weg\nLeipzig');
  });
});

describe('E-Mail aus Hyperlink', () => {
  it('zieht die Adresse aus verschiedenen Formen', () => {
    expect(emailAusHyperlink('Max#mailto:max@example.org#')).toBe('max@example.org');
    expect(emailAusHyperlink('max@example.org')).toBe('max@example.org');
    expect(emailAusHyperlink('mailto:max@example.org')).toBe('max@example.org');
    expect(emailAusHyperlink('')).toBe('');
  });
});

describe('Saldo', () => {
  const abrechnungen = [
    { Datum: '2026-05-01', Striche: '10', Cash: '5', Abzahlung: '0' },
    { Datum: '2026-12-31', Striche: '2', Cash: '0', Abzahlung: '20.5' },
    { Datum: '2027-01-02', Striche: '100', Cash: '0', Abzahlung: '0' },
  ];
  it('rechnet Anfangsbestand + Abzahlung - 1,10 € × Striche - Cash in Cent', () => {
    // 100 + (0 - 1100 - 500) + (2050 - 220 - 0) = 330
    expect(saldoBerechnen('1.00', abrechnungen, '2026-12-31')).toBe(330);
  });
  it('ohne Stichtag zählt alles', () => {
    expect(saldoBerechnen('1.00', abrechnungen)).toBe(330 - 11000);
  });
});
