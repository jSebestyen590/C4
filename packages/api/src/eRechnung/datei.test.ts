import { describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { Readable } from 'node:stream';
import ciiGrosshandel from '../../../shared/src/eRechnung/fixtures/cii-en16931-grosshandel';
import ciiFalscheSumme from '../../../shared/src/eRechnung/fixtures/cii-falsche-summe';
import ciiBasicWl from '../../../shared/src/eRechnung/fixtures/cii-basic-wl';
import ublRechnung from '../../../shared/src/eRechnung/fixtures/ubl-xrechnung-rechnung';
import ublCreditnote from '../../../shared/src/eRechnung/fixtures/ubl-creditnote';
import { eRechnungAusArchiv, eRechnungAusBytes, eRechnungAusXml } from './datei';
import { schematronPruefen, svrlMeldungen } from './schematron';

const bytes = (text: string) => new TextEncoder().encode(text);

/** A PDF with `xml` embedded under `name`, as ZUGFeRD / Factur-X do (attachment of the PDF). */
async function pdfMitAnhang(name: string, xml: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]);
  await pdf.attach(bytes(xml), name, { mimeType: 'text/xml' });
  return pdf.save();
}

describe('Schematron', () => {
  it('liefert für eine gültige CII-Rechnung keinen Fehler', async () => {
    const m = await schematronPruefen(ciiGrosshandel, 'cii');
    expect(m.filter((x) => x.stufe === 'formatfehler')).toEqual([]);
  });

  it('liefert für eine gültige UBL-Rechnung und -Gutschrift keinen Fehler', async () => {
    for (const xml of [ublRechnung, ublCreditnote]) {
      const m = await schematronPruefen(xml, 'ubl');
      expect(m.filter((x) => x.stufe === 'formatfehler')).toEqual([]);
    }
  });

  it('meldet eine falsche Summe mit Regel-ID', async () => {
    const m = await schematronPruefen(ciiFalscheSumme, 'cii');
    expect(m.filter((x) => x.stufe === 'formatfehler')).toEqual([]);
    const fehler = m.filter((x) => x.stufe === 'warnung');
    expect(fehler.some((x) => x.code?.startsWith('BR-CO-'))).toBe(true);
    expect(fehler[0]).toMatchObject({ quelle: 'schematron' });
    expect(fehler[0]!.text).toMatch(/^Regelverstoß BR-/);
  });

  it('wertet SVRL aus: fatal und warning sind beide warnung', () => {
    const svrl = `<svrl:schematron-output xmlns:svrl="http://purl.oclc.org/dsdl/svrl">
      <svrl:failed-assert test="x" id="BR-01" flag="fatal" location="/a"><svrl:text>[BR-01]-An &quot;Invoice&quot; shall have a Specification identifier.</svrl:text></svrl:failed-assert>
      <svrl:failed-assert test="y" id="BR-CL-X" flag="warning" location="/a"><svrl:text>[BR-CL-X]-Hinweis</svrl:text></svrl:failed-assert>
    </svrl:schematron-output>`;
    expect(svrlMeldungen(svrl)).toEqual([
      {
        code: 'BR-01',
        stufe: 'warnung',
        quelle: 'schematron',
        text: 'Regelverstoß BR-01: An "Invoice" shall have a Specification identifier.',
      },
      {
        code: 'BR-CL-X',
        stufe: 'warnung',
        quelle: 'schematron',
        text: 'Regelverstoß BR-CL-X: Hinweis',
      },
    ]);
  });
});

describe('E-Rechnung aus Datei', () => {
  it('liest eine XML-Datei (auch mit BOM) und prüft sie', async () => {
    const e = await eRechnungAusBytes(
      bytes(`${String.fromCharCode(0xfeff)}${ciiGrosshandel}`),
      'application/xml',
    );
    expect(e?.modell?.nummer).toBe('RE-2026-04711');
    expect(e?.pruefung.stufe).not.toBe('formatfehler');
  });

  it('liest eine UBL-Gutschrift', async () => {
    const e = await eRechnungAusBytes(bytes(ublCreditnote), 'application/xml');
    expect(e?.modell?.typ).toBe('381');
  });

  it('meldet eine falsche Summe als Warnung (eigene Prüfung und Schematron)', async () => {
    const e = await eRechnungAusBytes(bytes(ciiFalscheSumme), 'application/xml');
    expect(e?.pruefung.stufe).toBe('warnung');
    const quellen = new Set(e?.pruefung.meldungen.map((m) => m.quelle));
    expect(quellen).toEqual(new Set(['c4', 'schematron']));
  });

  it('lehnt MINIMUM/BASIC-WL ohne Schematron ab', async () => {
    const e = await eRechnungAusBytes(bytes(ciiBasicWl), 'application/xml');
    expect(e?.pruefung.meldungen.map((m) => m.code)).toEqual(['C4-PROFIL']);
  });

  it('liest das eingebettete factur-x.xml einer PDF', async () => {
    const pdf = await pdfMitAnhang('factur-x.xml', ciiGrosshandel);
    const e = await eRechnungAusBytes(pdf, 'application/pdf');
    expect(e?.modell?.nummer).toBe('RE-2026-04711');
  });

  it('erkennt auch xrechnung.xml in einer PDF', async () => {
    const pdf = await pdfMitAnhang('xrechnung.xml', ublRechnung);
    expect((await eRechnungAusBytes(pdf, 'application/pdf'))?.modell?.syntax).toBe('ubl');
  });

  it('PDF ohne E-Rechnung-Anhang, Bild und kaputte PDF sind keine E-Rechnung', async () => {
    expect(
      await eRechnungAusBytes(await pdfMitAnhang('notiz.xml', '<a/>'), 'application/pdf'),
    ).toBe(null);
    expect(await eRechnungAusBytes(bytes('x'), 'image/png')).toBe(null);
    expect(await eRechnungAusBytes(bytes('kein pdf'), 'application/pdf')).toBe(null);
  });

  it('lehnt XML mit DOCTYPE/ENTITY ohne zu parsen ab', async () => {
    const boese = `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol">]><a>&lol;</a>`;
    const e = await eRechnungAusXml(bytes(boese));
    expect(e.modell).toBeNull();
    expect(e.pruefung.meldungen[0]).toMatchObject({ code: 'C4-XML-DTD', stufe: 'formatfehler' });
  });

  it('meldet XML, das keine E-Rechnung ist, als Formatfehler ohne Modell', async () => {
    const e = await eRechnungAusXml(bytes('<hallo/>'));
    expect(e.modell).toBeNull();
    expect(e.pruefung.stufe).toBe('formatfehler');
  });

  it('liest aus dem Archiv per Stream', async () => {
    const archiv = { lesenStream: vi.fn(async () => Readable.from([bytes(ciiGrosshandel)])) };
    const e = await eRechnungAusArchiv(archiv, {
      schluessel: `belege/${'a'.repeat(64)}.xml`,
      typ: 'application/xml',
    });
    expect(e?.modell?.nummer).toBe('RE-2026-04711');
    expect(await eRechnungAusArchiv(archiv, { schluessel: 'x.jpg', typ: 'image/jpeg' })).toBeNull();
  });
});
