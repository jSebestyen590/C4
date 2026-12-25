import { describe, expect, it } from 'vitest';
import { saldenlisteBauen } from './salden';
import { leereAccessDaten, leereAppDaten } from './testdaten';
import { vorschlagBauen } from './vorschlag';

describe('vorschlagBauen', () => {
  it('schlägt zusammen, nicht und uebernehmen vor', () => {
    const access = leereAccessDaten();
    access.rechnungssteller = [
      { Rechnungssteller_ID: '1', Bezeichnung: ' Alt  GmbH ' },
      { Rechnungssteller_ID: '2', Bezeichnung: 'Lange her' },
      { Rechnungssteller_ID: '3', Bezeichnung: 'Aktiv' },
    ];
    access.belege = [
      { Beleg_ID: '1', Buchungsdatum: '2026-03-01', Rechnungssteller_ID: '3' },
      { Beleg_ID: '2', Buchungsdatum: '2022-03-01', Rechnungssteller_ID: '2' },
    ];
    const app = leereAppDaten();
    app.rechnungssteller = [{ id: 'app-1', name: 'alt gmbh' }];
    const r = vorschlagBauen(access, app).rechnungssteller;
    expect(r.map((z) => z.entscheidung)).toEqual(['zusammen:app-1', 'nicht', 'uebernehmen']);
    expect(r[2]).toMatchObject({ nutzung_anzahl: '1', letzte_verwendung: '2026-03-01' });
  });

  it('schlägt Buchseiten per E-Mail vor und lässt Salden ≠ 0 nie auf nicht', () => {
    const access = leereAccessDaten();
    access.mitglieder = [
      {
        Mitglied_ID: '1',
        Vorname: 'Erika',
        Nachname: 'Muster',
        Mail: 'E#mailto:Erika@Example.org#',
      },
      { Mitglied_ID: '2', Vorname: 'Gast', Nachname: 'Beispiel', Mail: '' },
    ];
    access.buch = [
      { Buch_ID: '7', Mitglied_ID: '1', Anfangsbestand: '0' },
      { Buch_ID: '8', Mitglied_ID: '2', Anfangsbestand: '5' },
    ];
    access.abrechnungen = [
      { Mitglied_ID: '1', Datum: '2020-01-01', Striche: '1', Cash: '0', Abzahlung: '0' },
    ];
    const app = leereAppDaten();
    app.konten = [{ sub: 'sub-e', username: 'erika', email: 'erika@example.org' }];
    const b = vorschlagBauen(access, app).buch;
    expect(b[0]).toMatchObject({
      mitglied_sub: 'sub-e',
      username: 'erika',
      extern_name: '',
      saldo_cent: '-110',
      entscheidung: 'uebernehmen',
    });
    expect(b[1]).toMatchObject({
      mitglied_sub: '',
      extern_name: 'Gast Beispiel',
      saldo_cent: '500',
      entscheidung: 'uebernehmen',
    });
  });

  it('führt gleiche Gebinde und Seiten bestehender Mitglieder zusammen', () => {
    const access = leereAccessDaten();
    access.gebinde = [
      {
        Gebinde_ID: '1',
        Kolli: '1',
        Volumen: '0.5',
        Einheit: 'l',
        Pfand: '0.08',
        Untereinheit: '',
      },
    ];
    access.belegPosten = [{ Beleg_ID: '1', Gebinde_ID: '1' }];
    access.belege = [{ Beleg_ID: '1', Buchungsdatum: '2026-01-01' }];
    access.mitglieder = [{ Mitglied_ID: '1', Vorname: 'A', Nachname: 'B', Mail: 'a@x.de' }];
    access.buch = [{ Buch_ID: '3', Mitglied_ID: '1', Anfangsbestand: '0' }];
    const app = leereAppDaten();
    app.gebinde = [
      {
        id: 'g9',
        menge: 0.5,
        einheit: 'l',
        verpackungseinheit: 'flasche',
        pfandCent: 8,
        unterGebindeId: null,
        unterAnzahl: null,
      },
    ];
    app.konten = [{ sub: 's', username: null, email: 'a@x.de' }];
    app.seiten = [{ id: 'seite-1', nummer: 99, mitgliedSub: 's', externName: null }];
    const csv = vorschlagBauen(access, app);
    expect(csv.gebinde[0]!.entscheidung).toBe('zusammen:g9');
    expect(csv.buch[0]!.entscheidung).toBe('zusammen:seite-1');
  });
});

describe('Vorschlag: Hinweise und Namen', () => {
  it('ergänzt doppelte Artikelnamen und setzt Hinweise', () => {
    const access = leereAccessDaten();
    access.warengruppen = [
      { Warengruppen_ID: '1', Bezeichnung: 'Bar' },
      { Warengruppen_ID: '2', Bezeichnung: 'Küche' },
    ];
    access.gebinde = [
      { Gebinde_ID: '1', Kolli: '1', Volumen: '0.5', Einheit: 'l', Pfand: '', Untereinheit: '' },
      { Gebinde_ID: '2', Kolli: '1', Volumen: '', Einheit: 'kg', Pfand: '', Untereinheit: '' },
    ];
    access.artikel = [
      {
        Artikel_ID: '1',
        Warengruppen_ID: '1',
        Bezeichnung: 'Sonstiges',
        Steuersatz: '0.19',
        Gebinde_ID: '1',
      },
      {
        Artikel_ID: '2',
        Warengruppen_ID: '2',
        Bezeichnung: 'Sonstiges',
        Steuersatz: '0.19',
        Gebinde_ID: '1',
      },
      {
        Artikel_ID: '3',
        Warengruppen_ID: '2',
        Bezeichnung: 'Eis',
        Steuersatz: '0.19',
        Gebinde_ID: '1',
      },
      {
        Artikel_ID: '4',
        Warengruppen_ID: '2',
        Bezeichnung: 'Eis',
        Steuersatz: '0.19',
        Gebinde_ID: '2',
      },
    ];
    access.belege = [{ Beleg_ID: '1', Buchungsdatum: '2026-01-01' }];
    access.belegPosten = [1, 2, 3, 4].map((i) => ({ Beleg_ID: '1', Artikel_ID: String(i) }));
    access.empfaenger = [{ RE_Empfaenger_ID: '1', Vorname: 'A', Nachname: 'B' }];
    const csv = vorschlagBauen(access, leereAppDaten());
    expect(csv.artikel.map((a) => a.name)).toEqual([
      'Sonstiges (Bar)',
      'Sonstiges (Küche)',
      'Eis (Küche, 0.5 l flasche)',
      'Eis (Küche, kg packung)',
    ]);
    expect(csv.artikel[0]!.hinweis).toContain('Name ergänzt, weil mehrfach');
    expect(csv.gebinde[1]!.hinweis).toContain('Menge fehlt: ergänzen');
    expect(csv.rechnungsempfaenger[0]!.hinweis).toContain('Anschrift fehlt: ergänzen oder nicht');
  });

  it('schlägt echte Dubletten (gleiche Warengruppe und Gebinde) außer der meistgenutzten mit nicht vor', () => {
    const access = leereAccessDaten();
    access.warengruppen = [{ Warengruppen_ID: '1', Bezeichnung: 'Bar' }];
    access.gebinde = [{ Gebinde_ID: '1', Kolli: '1', Volumen: '0.5', Einheit: 'l', Pfand: '0' }];
    access.artikel = ['1', '2'].map((id) => ({
      Artikel_ID: id,
      Warengruppen_ID: '1',
      Bezeichnung: 'Eis',
      Steuersatz: '0.19',
      Gebinde_ID: '1',
    }));
    access.belege = [{ Beleg_ID: '1', Buchungsdatum: '2026-01-01' }];
    access.belegPosten = ['1', '2', '2'].map((a) => ({ Beleg_ID: '1', Artikel_ID: a }));
    const csv = vorschlagBauen(access, leereAppDaten());
    expect(csv.artikel.map((a) => a.entscheidung)).toEqual(['nicht', 'uebernehmen']);
    expect(csv.artikel[0]!.hinweis).toContain('Dublette von access_id 2');
  });
});

describe('saldenlisteBauen', () => {
  it('rechnet bis zum Stichtag und setzt Saldo 0 auf nicht', () => {
    const access = leereAccessDaten();
    access.mitglieder = [{ Mitglied_ID: '1', Vorname: 'A', Nachname: 'B' }];
    access.buch = [
      { Buch_ID: '3', Mitglied_ID: '1', Anfangsbestand: '1' },
      { Buch_ID: '4', Mitglied_ID: '9', Anfangsbestand: '0' },
    ];
    access.abrechnungen = [
      { Mitglied_ID: '1', Datum: '2026-12-31', Striche: '1', Cash: '0', Abzahlung: '0' },
      { Mitglied_ID: '1', Datum: '2027-01-05', Striche: '5', Cash: '0', Abzahlung: '0' },
    ];
    const z = saldenlisteBauen(access, { buch: { '3': 'seite-3' } });
    expect(z[0]).toMatchObject({
      nummer: '3',
      seite_id: 'seite-3',
      saldo_cent: '-10',
      anzahl_abrechnungen: '1',
      entscheidung: 'uebernehmen',
      letzte_abrechnung: '2026-12-31',
    });
    expect(z[1]).toMatchObject({ nummer: '4', entscheidung: 'nicht' });
  });
});
