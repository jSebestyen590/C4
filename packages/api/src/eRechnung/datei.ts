import type { Readable } from 'node:stream';
import { getDocument } from '../pdfjs';
import {
  eRechnungLesen,
  eRechnungPruefen,
  istERechnungAnhangsname,
  pruefungZusammenfuehren,
  type ERechnung,
  type ERechnungPruefung,
} from '@c4/shared';
import { schematronPruefen } from './schematron';

/**
 * What the API found in a Beleg file that is an e-invoice: the model (null when the embedded XML cannot be
 * read, then `pruefung` holds the reason as a formatfehler) and the check result (own checks plus Schematron).
 */
export interface ERechnungGelesen {
  modell: ERechnung | null;
  pruefung: ERechnungPruefung;
}

const formatfehler = (code: string, text: string): ERechnungGelesen => ({
  modell: null,
  pruefung: {
    stufe: 'formatfehler',
    meldungen: [{ code, text, stufe: 'formatfehler', quelle: 'c4' }],
  },
});

/** The XML of a PDF attachment named like an e-invoice (ZUGFeRD, Factur-X, XRechnung); null without one. */
async function xmlAusPdf(bytes: Uint8Array): Promise<Uint8Array | null> {
  // pdf.js takes over the buffer, the caller keeps its own.
  const aufgabe = getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: true });
  try {
    const doc = await aufgabe.promise;
    // pdf.js 6: a Map of attachment id -> { filename, ... }; the bytes come from `getAttachmentContent`.
    const anhaenge = (await doc.getAttachments()) as Map<string, { filename?: string }> | null;
    for (const [id, a] of anhaenge ?? []) {
      if (!istERechnungAnhangsname(a.filename ?? id) && !istERechnungAnhangsname(id)) continue;
      const inhalt = (await doc.getAttachmentContent(id)) as Uint8Array | undefined;
      if (inhalt) return inhalt;
    }
    return null;
  } catch (fehler) {
    // Not a readable PDF: no e-invoice. Logged, so a broken pdf.js setup does not pass as "no e-invoice".
    console.warn('PDF-Anhang der E-Rechnung nicht lesbar', fehler);
    return null;
  } finally {
    await aufgabe.destroy().catch(() => undefined);
  }
}

/**
 * Reads and checks e-invoice XML (UTF-8, a BOM is dropped). A DTD (`<!DOCTYPE`, `<!ENTITY`) is refused without
 * parsing (entity expansion). Schematron runs when the own checks found a complete profile; its findings are
 * merged into the result.
 */
export async function eRechnungAusXml(xmlBytes: Uint8Array): Promise<ERechnungGelesen> {
  const dekodiert = new TextDecoder('utf-8').decode(xmlBytes);
  const xml = dekodiert.charCodeAt(0) === 0xfeff ? dekodiert.slice(1) : dekodiert;
  if (/<!(?:DOCTYPE|ENTITY)/i.test(xml))
    return formatfehler(
      'C4-XML-DTD',
      'Die XML-Datei enthält eine DTD (DOCTYPE oder ENTITY) und wird aus Sicherheitsgründen nicht gelesen.',
    );
  const gelesen = eRechnungLesen(xml);
  if (!gelesen.ok) return formatfehler('C4-LESEN', gelesen.fehler);
  const eigene = eRechnungPruefen(gelesen.modell);
  const vollstaendig = gelesen.profil !== 'MINIMUM' && gelesen.profil !== 'BASIC-WL';
  const pruefung = vollstaendig
    ? pruefungZusammenfuehren(eigene, await schematronPruefen(xml, gelesen.syntax))
    : eigene;
  return { modell: gelesen.modell, pruefung };
}

/**
 * The e-invoice of a Beleg file: `application/xml` is read directly, a PDF through its embedded e-invoice XML.
 * Null: the file is no e-invoice (image, PDF without such an attachment).
 */
export async function eRechnungAusBytes(
  bytes: Uint8Array,
  typ: string,
): Promise<ERechnungGelesen | null> {
  if (typ === 'application/xml') return eRechnungAusXml(bytes);
  if (typ !== 'application/pdf') return null;
  const xml = await xmlAusPdf(bytes);
  return xml ? eRechnungAusXml(xml) : null;
}

async function streamBytes(stream: Readable): Promise<Uint8Array> {
  const teile: Buffer[] = [];
  for await (const teil of stream) teile.push(Buffer.from(teil as Uint8Array));
  return new Uint8Array(Buffer.concat(teile));
}

/** `eRechnungAusBytes` for a file of the Finanzarchiv (`belege/<sha256>.<ext>`). */
export async function eRechnungAusArchiv(
  archiv: { lesenStream(schluessel: string): Promise<Readable> },
  datei: { schluessel: string; typ: string },
): Promise<ERechnungGelesen | null> {
  if (datei.typ !== 'application/xml' && datei.typ !== 'application/pdf') return null;
  return eRechnungAusBytes(
    await streamBytes(await archiv.lesenStream(datei.schluessel)),
    datei.typ,
  );
}
