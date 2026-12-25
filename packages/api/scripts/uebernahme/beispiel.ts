import type { CsvDaten } from './typen';

/** Small, valid CSV set with invented data (no personal data). */
export function beispielCsv(): CsvDaten {
  const e = { nutzung_anzahl: '1', letzte_verwendung: '2026-01-01', hinweis: '' };
  return {
    rechnungssteller: [
      { access_id: '1', name: 'Getränke Test GmbH', entscheidung: 'uebernehmen', ...e },
    ],
    rechnungsempfaenger: [
      {
        access_id: '1',
        name: 'Max Beispiel',
        strasse: 'Teststr. 1',
        plz: '04109',
        ort: 'Leipzig',
        land: 'DE',
        email: '',
        ust_id: '',
        kaeuferreferenz: '',
        entscheidung: 'uebernehmen',
        ...e,
      },
    ],
    warengruppen: [
      {
        access_id: '1',
        name: 'Bier',
        kategorie: 'SumUp-Gebühren',
        entscheidung: 'uebernehmen',
        ...e,
      },
    ],
    gebinde: [
      {
        access_id: '1',
        menge: '0.5',
        einheit: 'l',
        verpackungseinheit: 'flasche',
        pfand_cent: '8',
        unter_access_id: '',
        unter_anzahl: '',
        entscheidung: 'uebernehmen',
        ...e,
      },
      {
        access_id: '2',
        menge: '',
        einheit: '',
        verpackungseinheit: 'kasten',
        pfand_cent: '150',
        unter_access_id: '1',
        unter_anzahl: '20',
        entscheidung: 'uebernehmen',
        ...e,
      },
    ],
    artikel: [
      {
        access_id: '1',
        name: 'Testbier',
        warengruppe_access_id: '1',
        gebinde_access_id: '2',
        steuersatz_art: 'regel',
        mhd_art: 'keins',
        entscheidung: 'uebernehmen',
        ...e,
      },
    ],
    buch: [
      {
        access_id: '7',
        nummer: '7',
        access_name: 'Erika Muster',
        mail: '',
        mitglied_sub: 'sub-erika',
        username: 'erika',
        extern_name: '',
        saldo_cent: '-550',
        entscheidung: 'uebernehmen',
        ...e,
      },
      {
        access_id: '8',
        nummer: '8',
        access_name: 'Gast',
        mail: '',
        mitglied_sub: '',
        username: '',
        extern_name: 'Gast Beispiel',
        saldo_cent: '0',
        entscheidung: 'uebernehmen',
        ...e,
      },
    ],
  };
}
