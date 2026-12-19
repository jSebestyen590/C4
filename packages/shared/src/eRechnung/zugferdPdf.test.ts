import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { zugferdAnhangLesen, zugferdEinbetten, zugferdXmlAuslesen } from './zugferdPdf';

const XML =
  '<?xml version="1.0" encoding="UTF-8"?>\n<rsm:CrossIndustryInvoice>Käse & Größe €</rsm:CrossIndustryInvoice>';

async function basisPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  return doc.save();
}

describe('zugferdPdf', () => {
  it('embeds the XML and reads it back byte-exact', async () => {
    const aus = await zugferdEinbetten(await basisPdf(), XML, { titel: 'Rechnung 1' });
    expect(await zugferdXmlAuslesen(aus)).toBe(XML);
    expect(await zugferdAnhangLesen(aus)).toEqual(new TextEncoder().encode(XML));
  });

  it('writes AF, Metadata, OutputIntents and the trailer ID', async () => {
    const aus = await zugferdEinbetten(await basisPdf(), XML);
    const doc = await PDFDocument.load(aus);
    const katalog = doc.catalog;
    expect(katalog.lookup(PDFName.of('AF'), PDFArray).size()).toBe(1);
    expect(katalog.has(PDFName.of('Metadata'))).toBe(true);
    const intents = katalog.lookup(PDFName.of('OutputIntents'), PDFArray);
    expect(intents.lookup(0, PDFDict).get(PDFName.of('S'))?.toString()).toBe('/GTS_PDFA1');
    expect((doc.context.trailerInfo.ID as PDFArray).size()).toBe(2);
    expect(new TextDecoder('latin1').decode(aus)).toContain('<pdfaid:part>3</pdfaid:part>');
  });

  it('returns null without an invoice attachment', async () => {
    expect(await zugferdXmlAuslesen(await basisPdf())).toBeNull();
    expect(await zugferdAnhangLesen(await basisPdf())).toBeNull();
  });
});
