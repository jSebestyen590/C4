/**
 * Checks the ZUGFeRD path of the app (not production code): renders the real RechnungPdf in Node,
 * embeds eRechnungSchreiben(test invoice) via zugferdEinbetten (as the web app does) and writes the PDF.
 *   cd packages/web && tsx scripts/zugferd-pruefen.tsx <out.pdf> [zeitraum]
 * With `zeitraum` the invoice has a service period (BG-14 plus BT-72 = end) instead of a single service date.
 *   java -jar Mustang-CLI-<version>.jar --action validate --source <out.pdf> --no-notices
 * Mustang: https://github.com/ZUGFeRD/mustangproject (Releases, Mustang-CLI-*.jar).
 */
import React from 'react';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pdf } from '@react-pdf/renderer';
import type { RechnungDetailDto } from '@c4/shared';
import { eRechnungSchreiben, zugferdEinbetten } from '../../shared/src/eRechnung';
import { schriftenRegistrieren } from '../src/protokoll/pdf/schriften';
import { RechnungPdf } from '../src/rechnung/pdf/RechnungPdf';

const rechnung: RechnungDetailDto = {
  id: 'r1',
  nummer: '001-2027',
  jahr: 2027,
  istStorno: false,
  status: 'gestellt',
  ueberfaellig: false,
  rechnungsdatum: '2027-01-15',
  leistungVon: '2027-01-10',
  leistungBis: process.argv[3] === 'zeitraum' ? '2027-01-12' : null,
  faelligAm: '2027-01-29',
  mitglied: null,
  empfaengerId: 'e1',
  empfaengerName: 'Müller Getränke GmbH',
  empfaengerAnschrift: 'Hauptstraße 1\n04109 Leipzig',
  empfaengerStrasse: 'Hauptstraße 1',
  empfaengerPlz: '04109',
  empfaengerOrt: 'Leipzig',
  empfaengerLand: 'DE',
  empfaengerUstId: null,
  empfaengerKaeuferreferenz: null,
  verein: {
    vereinsname: 'C4 e. V.',
    anschrift: 'Beispielweg 3\n04109 Leipzig',
    strasse: 'Beispielweg 3',
    plz: '04109',
    ort: 'Leipzig',
    land: 'DE',
    kontaktName: null,
    kontaktTelefon: null,
    kontaktEmail: null,
    rechnungEmail: null,
    steuernummer: '232/123/45678',
    ustId: null,
    bankName: 'Sparkasse Leipzig',
    iban: 'DE02 8605 5592 0000 0000 00',
    bic: 'WELADE8LXXX',
    vorstand: 'Vorstandsvorsitz: Erika Mustermann',
    register: 'VR 1234, Amtsgericht Leipzig',
    kontakt: null,
    fusstext: null,
  },
  modus: 'brutto',
  betreff: 'Getränke für die Feier',
  einleitung: 'Vielen Dank für Ihren Auftrag. Wir berechnen Ihnen:',
  hinweis: null,
  bruttoCent: 11910,
  posten: [
    {
      pos: 1,
      art: 'ware',
      wareId: 'w1',
      gebindeId: 'g1',
      einheit: 'Kasten à 20 × 0,5 l',
      einheitCode: 'C62',
      text: 'Ur-Krostitzer',
      anzahlMilli: 1000,
      einzelpreisCent: 2100,
      pfandCent: 310,
      pfandBetragCent: 310,
      steuersatz: 700,
      erloesKontoId: 'erloese_getraenke',
      erloesKontoName: 'Getränke',
      betragCent: 2100,
    },
    {
      pos: 2,
      art: 'frei',
      wareId: null,
      gebindeId: null,
      einheit: null,
      einheitCode: 'C62',
      text: 'Raummiete Größe Halle (Übernachtung)',
      anzahlMilli: 1000,
      einzelpreisCent: 9500,
      pfandCent: null,
      pfandBetragCent: null,
      steuersatz: 1900,
      erloesKontoId: 'erloese_raum',
      erloesKontoName: 'Raummiete',
      betragCent: 9500,
    },
  ],
  summen: [
    { satz: 1900, netto: 7983, steuer: 1517, brutto: 9500 },
    { satz: 700, netto: 2252, steuer: 158, brutto: 2410 },
  ],
  stornoVon: null,
  stornoBegruendung: null,
  stornorechnung: null,
  buchungId: 'b1',
  buchungSeq: 12,
  zahlung: null,
  datei: null,
  erstelltVon: null,
  erstelltAm: '2027-01-15T10:00:00Z',
};

void React; // tsx transpiles JSX to React.createElement here
const require = createRequire(import.meta.url);
const datei = (n: string) =>
  require.resolve(`@fontsource/noto-sans/files/noto-sans-latin-${n}.woff`);
schriftenRegistrieren({
  normal: datei('400-normal'),
  fett: datei('700-normal'),
  kursiv: datei('400-italic'),
  fettKursiv: datei('700-italic'),
});
const logo = fileURLToPath(new URL('../src/assets/logo-rechnung.png', import.meta.url));

const strom = await pdf(<RechnungPdf rechnung={rechnung} logo={logo} />).toBuffer();
const teile: Uint8Array[] = [];
for await (const t of strom) teile.push(t as Uint8Array);
const roh = new Uint8Array(Buffer.concat(teile));
const aus = await zugferdEinbetten(roh, eRechnungSchreiben(rechnung), {
  titel: 'Rechnung 001-2027',
});
const ziel = process.argv[2] ?? 'zugferd-pruefen.pdf';
writeFileSync(ziel, aus);
console.log(`geschrieben: ${ziel} (${aus.length} Bytes)`);
