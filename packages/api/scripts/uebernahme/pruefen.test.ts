import { describe, expect, it } from 'vitest';
import { beispielCsv } from './beispiel';
import { pruefen, saldenlisteVerifizieren } from './pruefen';
import { leereAppDaten } from './testdaten';
import type { AppDaten, CsvDaten } from './typen';

const app = (): AppDaten => ({
  ...leereAppDaten(),
  aufwandKonten: [{ id: 'k1', name: 'SumUp-Gebühren' }],
  konten: [{ sub: 'sub-erika', username: 'erika', email: null }],
});

/** Errors of the example set after `aendern` modified it. */
function fehlerNach(aendern: (c: CsvDaten) => void, appDaten = app()): string[] {
  const c = beispielCsv();
  aendern(c);
  return pruefen(c, appDaten).fehler;
}

describe('pruefen', () => {
  it('akzeptiert die gültigen Beispieldaten und zählt', () => {
    const r = pruefen(beispielCsv(), app());
    expect(r.fehler).toEqual([]);
    expect(r.zusammenfassung.gebinde).toEqual({ neu: 2, zusammen: 0, nicht: 0 });
  });

  it('meldet unbekannte entscheidung', () => {
    expect(fehlerNach((c) => (c.rechnungssteller[0]!.entscheidung = 'vielleicht'))[0]).toContain(
      'unbekannte entscheidung',
    );
  });

  it('meldet ein zusammen-Ziel, das es nicht gibt', () => {
    expect(fehlerNach((c) => (c.rechnungssteller[0]!.entscheidung = 'zusammen:x'))[0]).toContain(
      'existiert in der App nicht',
    );
    const a = app();
    a.rechnungssteller = [{ id: 'x', name: 'Y' }];
    expect(fehlerNach((c) => (c.rechnungssteller[0]!.entscheidung = 'zusammen:x'), a)).toEqual([]);
  });

  it('listet Warengruppen ohne Kategorie als Warnung, nicht als Fehler', () => {
    const c = beispielCsv();
    c.warengruppen[0]!.kategorie = '';
    const r = pruefen(c, app());
    expect(r.fehler).toEqual([]);
    expect(r.warnungen[0]).toContain('keine kategorie');
  });

  it('meldet unbekannte Kategorie', () => {
    expect(fehlerNach((c) => (c.warengruppen[0]!.kategorie = 'Gibt es nicht'))[0]).toContain(
      'kein aktives Aufwand-Konto',
    );
    expect(fehlerNach((c) => (c.warengruppen[0]!.kategorie = 'k1'))).toEqual([]);
  });

  it('meldet Artikel mit nicht übernommener Warengruppe oder Gebinde', () => {
    expect(fehlerNach((c) => (c.warengruppen[0]!.entscheidung = 'nicht')).join()).toContain(
      'Warengruppe 1',
    );
    expect(fehlerNach((c) => (c.gebinde[1]!.entscheidung = 'nicht')).join()).toContain('Gebinde 2');
  });

  it('meldet ein Obergebinde mit nicht übernommenem Untergebinde', () => {
    expect(fehlerNach((c) => (c.gebinde[0]!.entscheidung = 'nicht')).join()).toContain(
      'Untergebinde 1',
    );
  });

  it('meldet ungültige Gebinde-Daten über gebindeFehler', () => {
    // Basisgebinde ohne Menge
    expect(fehlerNach((c) => (c.gebinde[0]!.menge = ''))[0]).toContain('Menge');
    // Obergebinde ohne Anzahl
    expect(fehlerNach((c) => (c.gebinde[1]!.unter_anzahl = ''))[0]).toContain(
      'wie viele Untergebinde',
    );
    expect(fehlerNach((c) => (c.gebinde[0]!.verpackungseinheit = 'eimer'))[0]).toContain(
      'verpackungseinheit',
    );
  });

  it('meldet doppelte Buchnummern untereinander und gegen die App', () => {
    expect(fehlerNach((c) => (c.buch[1]!.nummer = '7')).join()).toContain(
      'Buchnummer 7 kommt auch',
    );
    const a = app();
    a.seiten = [{ id: 's', nummer: 7, mitgliedSub: null, externName: 'Anderer' }];
    expect(fehlerNach(() => {}, a).join()).toContain('schon vergeben');
  });

  it('ist bei einer schon angelegten Seite desselben Besitzers nicht streng', () => {
    const a = app();
    a.seiten = [{ id: 's', nummer: 7, mitgliedSub: 'sub-erika', externName: null }];
    expect(fehlerNach(() => {}, a)).toEqual([]);
  });

  it('meldet Seiten ohne sub und extern_name, mit beidem und mit unbekanntem sub', () => {
    expect(fehlerNach((c) => (c.buch[1]!.extern_name = ''))[0]).toContain(
      'weder mitglied_sub noch extern_name',
    );
    expect(fehlerNach((c) => (c.buch[1]!.mitglied_sub = 'sub-erika')).join()).toContain(
      'beide gesetzt',
    );
    expect(fehlerNach((c) => (c.buch[0]!.mitglied_sub = 'sub-unbekannt'))[0]).toContain(
      'unbekannt',
    );
  });

  it('meldet Empfänger ohne Anschrift und zu lange Namen', () => {
    expect(fehlerNach((c) => (c.rechnungsempfaenger[0]!.strasse = ''))[0]).toContain(
      'Bitte gib die Straße an',
    );
    expect(fehlerNach((c) => (c.rechnungssteller[0]!.name = 'x'.repeat(121)))[0]).toContain(
      'länger als 120',
    );
  });

  it('meldet doppelte Artikelnamen und ungültige Steuersatz-Art', () => {
    expect(
      fehlerNach((c) =>
        c.artikel.push({ ...c.artikel[0]!, access_id: '2', name: ' testbier ' }),
      ).join(),
    ).toContain('mehrfach');
    expect(fehlerNach((c) => (c.artikel[0]!.steuersatz_art = ''))[0]).toContain('steuersatz_art');
  });
});

describe('saldenlisteVerifizieren', () => {
  it('prüft Entscheidung, Saldo und Seite', () => {
    const ok = { nummer: '7', seite_id: 's1', saldo_cent: '-550', entscheidung: 'uebernehmen' };
    const seiten = new Set(['s1']);
    expect(saldenlisteVerifizieren([ok], seiten).fehler).toEqual([]);
    expect(saldenlisteVerifizieren([{ ...ok, entscheidung: 'x' }], seiten).fehler).toHaveLength(1);
    expect(saldenlisteVerifizieren([{ ...ok, seite_id: '' }], seiten).fehler[0]).toContain(
      'seite_id fehlt',
    );
    expect(saldenlisteVerifizieren([{ ...ok, seite_id: 'zz' }], seiten).fehler[0]).toContain(
      'keine aktive Seite',
    );
    expect(saldenlisteVerifizieren([{ ...ok, saldo_cent: '1,5' }], seiten).fehler[0]).toContain(
      'saldo_cent',
    );
  });
});
