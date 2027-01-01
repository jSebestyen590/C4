import { PDFDocument } from 'pdf-lib';
import type { Page } from '@playwright/test';
import ciiGrosshandel from '../../shared/src/eRechnung/fixtures/cii-en16931-grosshandel';
import ciiFalscheSumme from '../../shared/src/eRechnung/fixtures/cii-falsche-summe';
import ciiPfandLeergut from '../../shared/src/eRechnung/fixtures/cii-pfand-leergut';
import ublRechnung from '../../shared/src/eRechnung/fixtures/ubl-xrechnung-rechnung';
import type { Api } from './api';

/** Datei für `setInputFiles`. */
export interface TestDatei {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Eindeutige Kennungen je Lauf: Name, USt-IdNr. und Rechnungsnummer des Rechnungsstellers aus den Fixtures werden
 * ersetzt, damit Dubletten- und „Rechnungssteller nicht gefunden“-Erwartungen unabhängig vom dev-Bestand stabil sind.
 */
export interface Kennung {
  /** Rechnungssteller der „Großhandel“-Fixtures (Prefix `E2E`). */
  name: string;
  ustId: string;
  nummer: string;
  /** Rechnungssteller der UBL-Fixture. */
  druckerei: string;
  druckereiUstId: string;
}

const ziffern = (n: number): string =>
  Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');

export function neueKennung(suffix: string): Kennung {
  return {
    name: `E2E Großhandel ${suffix}`,
    ustId: `DE${ziffern(9)}`,
    nummer: `E2E-RE-${suffix}`,
    druckerei: `E2E Druckerei ${suffix}`,
    druckereiUstId: `DE${ziffern(9)}`,
  };
}

const alle = (text: string, von: string, nach: string): string => text.split(von).join(nach);

function grosshandel(xml: string, k: Kennung): string {
  return alle(
    alle(alle(xml, 'Großhandel Muster GmbH', k.name), 'DE123456789', k.ustId),
    'RE-2026-04711',
    k.nummer,
  );
}

const xmlDatei = (name: string, xml: string): TestDatei => ({
  name,
  mimeType: 'text/xml',
  buffer: Buffer.from(xml, 'utf8'),
});

/** CII mit vier Positionen und Treuerabatt, Gesamtsumme 199,46 €. */
export const grosshandelXml = (k: Kennung): TestDatei =>
  xmlDatei('cii-en16931-grosshandel.xml', grosshandel(ciiGrosshandel, k));

/** Wie `grosshandelXml`, aber Gesamtsumme 205,46 € statt 199,46 €. */
export const falscheSummeXml = (k: Kennung): TestDatei =>
  xmlDatei('cii-falsche-summe.xml', grosshandel(ciiFalscheSumme, k));

/** Wie `grosshandelXml`, aber der Verkäufer hat weder USt-IdNr. noch Steuernummer. */
export const ohneUstIdXml = (k: Kennung): TestDatei => {
  const xml = grosshandel(ciiGrosshandel, k).replace(
    /<ram:SpecifiedTaxRegistration>.*?<\/ram:SpecifiedTaxRegistration>/g,
    '',
  );
  return xmlDatei('11-fehler-ohne-ustid.xml', xml);
};

/** XRechnung (UBL) einer Druckerei mit eigener Kennung (Rechnungsnummer 2026-1188). */
export const xrechnungXml = (k: Kennung): TestDatei =>
  xmlDatei(
    'ubl-xrechnung-rechnung.xml',
    alle(alle(ublRechnung, 'Druckerei Muster GmbH', k.druckerei), 'DE987654321', k.druckereiUstId),
  );

/** CII mit Pfand und Leergut (vier Pfand-Positionen). */
export const pfandLeergutXml = (): TestDatei =>
  xmlDatei('15-grosshandel-pfand-leergut.xml', ciiPfandLeergut);

/** ZUGFeRD-PDF: Seite mit dem `factur-x.xml` der Großhandel-Rechnung als Anhang. */
export async function zugferdPdf(k: Kennung): Promise<TestDatei> {
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 300]);
  await pdf.attach(Buffer.from(grosshandel(ciiGrosshandel, k), 'utf8'), 'factur-x.xml', {
    mimeType: 'text/xml',
  });
  return {
    name: 'zugferd-grosshandel.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  };
}

/** Entwürfe aus `ladeHoch` in diesem Worker. */
const hochgeladen = new Set<string>();

/** Öffnet /finanzen/belege/neu, lädt die Datei in „Datei wählen“ und wartet auf den Entwurf. */
export async function ladeHoch(page: Page, datei: TestDatei): Promise<void> {
  await page.goto('finanzen/belege/neu');
  await page.getByLabel('Datei wählen', { exact: true }).setInputFiles(datei);
  await page.waitForURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);
  hochgeladen.add(new URL(page.url()).pathname.split('/').at(-1)!);
}

/**
 * Löscht übrig gebliebene Entwürfe aus `ladeHoch` (schon verworfene oder gebuchte lehnt die API ab). Nie alle
 * Entwürfe löschen: Parallel laufende Specs und echte Nutzer:innen auf dev haben eigene.
 */
export async function raeumeHochgeladeneAuf(a: Api): Promise<void> {
  for (const id of hochgeladen) await a.loesche(`/api/finanzen/beleg-entwuerfe/${id}`);
  hochgeladen.clear();
}
