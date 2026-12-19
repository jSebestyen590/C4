import {
  AFRelationship,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFString,
  decodePDFRawStream,
} from 'pdf-lib';
import { istERechnungAnhangsname } from './eRechnungTypen';
import { SRGB_ICC_BASE64 } from './srgbIcc';

/** Name of the embedded invoice XML (Factur-X / ZUGFeRD 2.x). */
export const ZUGFERD_ANHANGSNAME = 'factur-x.xml';

const PRODUCER = 'C4 (pdf-lib)';

const xmlEscape = (s: string): string =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const base64Bytes = (b64: string): Uint8Array => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/** XMP packet for PDF/A-3b with the Factur-X extension schema (EN 16931 profile). */
function xmpErzeugen(titel: string, erstellt: Date, geaendert: Date): string {
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const t = xmlEscape(titel);
  const text = (name: string, wert: string) =>
    `<pdfaProperty:${name}>${wert}</pdfaProperty:${name}>`;
  const eigenschaft = (name: string, beschreibung: string) =>
    `<rdf:li rdf:parseType="Resource">` +
    text('name', name) +
    text('valueType', 'Text') +
    text('category', 'external') +
    text('description', beschreibung) +
    `</rdf:li>`;
  return (
    `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n` +
    `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">` +
    `<pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">` +
    `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${t}</rdf:li></rdf:Alt></dc:title></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">` +
    `<pdf:Producer>${PRODUCER}</pdf:Producer></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">` +
    `<xmp:CreateDate>${iso(erstellt)}</xmp:CreateDate><xmp:ModifyDate>${iso(geaendert)}</xmp:ModifyDate>` +
    `<xmp:MetadataDate>${iso(geaendert)}</xmp:MetadataDate></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" ` +
    `xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">` +
    `<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource">` +
    `<pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>` +
    `<pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>` +
    `<pdfaSchema:prefix>fx</pdfaSchema:prefix>` +
    `<pdfaSchema:property><rdf:Seq>` +
    eigenschaft('DocumentFileName', 'Name of the embedded XML invoice file') +
    eigenschaft('DocumentType', 'INVOICE') +
    eigenschaft('Version', 'The actual version of the Factur-X XML schema') +
    eigenschaft('ConformanceLevel', 'The conformance level of the embedded Factur-X data') +
    `</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>` +
    `<rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">` +
    `<fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>${ZUGFERD_ANHANGSNAME}</fx:DocumentFileName>` +
    `<fx:Version>1.0</fx:Version><fx:ConformanceLevel>EN 16931</fx:ConformanceLevel></rdf:Description>` +
    `</rdf:RDF></x:xmpmeta>\n<?xpacket end="w"?>`
  );
}

/**
 * Turns a PDF (as produced by react-pdf) into a ZUGFeRD / Factur-X PDF/A-3b: embeds `xml` as
 * `factur-x.xml` (AFRelationship Alternative) and adds XMP metadata incl. the Factur-X extension
 * schema, an sRGB OutputIntent and a trailer /ID. Runs in browser and Node.
 */
export async function zugferdEinbetten(
  pdf: Uint8Array,
  xml: string,
  optionen: { titel?: string; erstelltAm?: Date } = {},
): Promise<Uint8Array> {
  const titel = optionen.titel ?? 'Rechnung';
  const erstellt = optionen.erstelltAm ?? new Date();
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  const ctx = doc.context;

  // Info dictionary: must match the XMP values (PDF/A: 6.6.2.3.1). No Creator/Keywords/Subject.
  const info = ctx.lookup(ctx.trailerInfo.Info, PDFDict);
  for (const k of ['Creator', 'Keywords', 'Subject', 'Author']) info.delete(PDFName.of(k));
  doc.setTitle(titel);
  doc.setProducer(PRODUCER);
  doc.setCreationDate(erstellt);
  doc.setModificationDate(erstellt);

  // Attachment. pdf-lib writes Params (Size, ModDate, CheckSum), /UF, /Desc and the name tree entry.
  await doc.attach(new TextEncoder().encode(xml), ZUGFERD_ANHANGSNAME, {
    mimeType: 'text/xml',
    description: 'Factur-X invoice (EN 16931)',
    creationDate: erstellt,
    modificationDate: erstellt,
    afRelationship: AFRelationship.Alternative,
  });
  // `attach` is deferred until save; flush it so the file spec exists and can go into /AF.
  await doc.flush();

  const katalog = doc.catalog;
  const dateiSpecs = dateiSpezifikationen(doc);
  if (dateiSpecs.length > 0) {
    katalog.set(PDFName.of('AF'), ctx.obj(dateiSpecs));
  }

  // XMP metadata (uncompressed, as PDF/A requires).
  const xmp = new TextEncoder().encode(xmpErzeugen(titel, erstellt, erstellt));
  const metadata = ctx.stream(xmp, { Type: 'Metadata', Subtype: 'XML', Length: xmp.length });
  katalog.set(PDFName.of('Metadata'), ctx.register(metadata));

  // OutputIntent with embedded sRGB profile (all react-pdf output is DeviceRGB/DeviceGray).
  const icc = base64Bytes(SRGB_ICC_BASE64);
  const profil = ctx.flateStream(icc, { N: 3 });
  const intent = ctx.obj({
    Type: 'OutputIntent',
    S: 'GTS_PDFA1',
    OutputConditionIdentifier: PDFString.of('sRGB IEC61966-2.1'),
    Info: PDFString.of('sRGB IEC61966-2.1'),
    DestOutputProfile: ctx.register(profil),
  });
  katalog.set(PDFName.of('OutputIntents'), ctx.obj([ctx.register(intent)]));

  // Trailer /ID: two identical strings derived from the content.
  const id = await idErzeugen(pdf, xml, erstellt);
  ctx.trailerInfo.ID = ctx.obj([PDFHexString.of(id), PDFHexString.of(id)]);

  return doc.save({ useObjectStreams: false });
}

/** All file specifications of the EmbeddedFiles name tree, as references. */
function dateiSpezifikationen(doc: PDFDocument): PDFRef[] {
  const ctx = doc.context;
  const namen = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const baum = namen?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  const liste = baum?.lookupMaybe(PDFName.of('Names'), PDFArray);
  const refs: PDFRef[] = [];
  if (!liste) return refs;
  for (let i = 1; i < liste.size(); i += 2) {
    const r = liste.get(i);
    if (r instanceof PDFRef && ctx.lookup(r)) refs.push(r);
  }
  return refs;
}

async function idErzeugen(pdf: Uint8Array, xml: string, d: Date): Promise<string> {
  const daten = new TextEncoder().encode(`${d.toISOString()}|${xml.length}|${pdf.length}|`);
  const eingabe = new Uint8Array(daten.length + Math.min(pdf.length, 4096));
  eingabe.set(daten);
  eingabe.set(pdf.subarray(0, 4096), daten.length);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', eingabe)).subarray(0, 16);
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Reads the embedded invoice XML (`factur-x.xml`, `zugferd-invoice.xml`, `xrechnung.xml`) of a PDF
 * as UTF-8 string, or null when there is none.
 */
export async function zugferdXmlAuslesen(pdf: Uint8Array): Promise<string | null> {
  const bytes = await zugferdAnhangLesen(pdf);
  return bytes && new TextDecoder('utf-8').decode(bytes);
}

/** Raw bytes of the embedded invoice XML of a PDF (see `zugferdXmlAuslesen`), or null when there is none. */
export async function zugferdAnhangLesen(pdf: Uint8Array): Promise<Uint8Array | null> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  const ctx = doc.context;
  const namen = doc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
  const baum = namen?.lookupMaybe(PDFName.of('EmbeddedFiles'), PDFDict);
  if (!baum) return null;
  const eintraege: [string, PDFDict][] = [];
  const sammeln = (knoten: PDFDict): void => {
    const liste = knoten.lookupMaybe(PDFName.of('Names'), PDFArray);
    if (liste) {
      for (let i = 0; i + 1 < liste.size(); i += 2) {
        const name = liste.lookup(i);
        const spec = liste.lookupMaybe(i + 1, PDFDict);
        if (spec && (name instanceof PDFString || name instanceof PDFHexString)) {
          eintraege.push([name.decodeText(), spec]);
        }
      }
    }
    const kinder = knoten.lookupMaybe(PDFName.of('Kids'), PDFArray);
    if (kinder) for (let i = 0; i < kinder.size(); i++) sammeln(kinder.lookup(i, PDFDict));
  };
  sammeln(baum);
  for (const [name, spec] of eintraege) {
    const dateiname = dateiName(spec) ?? name;
    if (!istERechnungAnhangsname(dateiname)) continue;
    const ef = spec.lookupMaybe(PDFName.of('EF'), PDFDict);
    const strom = ef ? ctx.lookup(ef.get(PDFName.of('UF')) ?? ef.get(PDFName.of('F'))) : undefined;
    if (strom instanceof PDFRawStream) {
      return decodePDFRawStream(strom).decode();
    }
  }
  return null;
}

function dateiName(spec: PDFDict): string | null {
  const v = spec.lookup(PDFName.of('UF')) ?? spec.lookup(PDFName.of('F'));
  return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : null;
}
