import { htmlToText } from 'html-to-text';
import { simpleParser, type AddressObject } from 'mailparser';
import {
  BELEG_DATEI_MAX_BYTES,
  BELEG_DATEI_TYPEN,
  belegDateiTypNormalisieren,
  type BelegDateiTyp,
} from '@c4/shared';
import type { RechnungsMailAnhang, RechnungsMailEingang } from './rechnungsmailTypen';

// Raw RFC 822 message -> `RechnungsMailEingang`, and the choice of the attachments that become Beleg files.

const erste = (a: AddressObject | AddressObject[] | undefined) =>
  (Array.isArray(a) ? a[0] : a)?.value[0];

export async function rechnungsmailParsen(roh: Buffer, uid: number): Promise<RechnungsMailEingang> {
  const m = await simpleParser(roh);
  const von = erste(m.from);
  const text =
    m.text?.trim() ||
    (typeof m.html === 'string'
      ? htmlToText(m.html, {
          wordwrap: false,
          selectors: [{ selector: 'img', format: 'skip' }],
        }).trim()
      : '');
  return {
    uid,
    roh,
    // Without a Message-ID a stable fallback keeps the header unique.
    messageId: m.messageId ?? `<uid-${uid}@fehlt.invalid>`,
    vonAdresse: von?.address ?? null,
    vonName: von?.name || null,
    betreff: m.subject ?? null,
    text,
    zeitpunkt: m.date ?? new Date(),
    eigenerVersand: m.headers.has('x-c4-rechnungsversand'),
    anhaenge: m.attachments
      .filter((a) => a.content && a.content.length > 0)
      .map((a): RechnungsMailAnhang => ({
        // A blank name or a NUL byte would make storing the draft fail on every run.
        name: a.filename?.replace(/\p{Cc}/gu, '').trim() || 'Anhang',
        typ: (a.contentType ?? '').toLowerCase(),
        inhalt: a.content,
        disposition: a.contentDisposition?.toLowerCase() ?? null,
      })),
  };
}

const ENDUNG_TYPEN: Record<string, BelegDateiTyp> = {
  pdf: 'application/pdf',
  xml: 'application/xml',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
};

/** The Beleg file type of an attachment: its content type, else (octet-stream or unknown) its file extension. */
export function anhangTyp(a: Pick<RechnungsMailAnhang, 'name' | 'typ'>): BelegDateiTyp | null {
  const typ = belegDateiTypNormalisieren(a.typ);
  if ((BELEG_DATEI_TYPEN as readonly string[]).includes(typ)) return typ as BelegDateiTyp;
  if (typ !== '' && typ !== 'application/octet-stream' && typ !== 'binary/octet-stream') {
    // A known but unusable type (zip, docx, ...) stays out, even with a .pdf name.
    return null;
  }
  const endung = /\.([a-z0-9]+)$/i.exec(a.name)?.[1]?.toLowerCase();
  return (endung && ENDUNG_TYPEN[endung]) || null;
}

export interface VerwertbarerAnhang {
  name: string;
  typ: BelegDateiTyp;
  inhalt: Buffer;
}

/**
 * The attachments that become a Beleg file: PDF and XML, and images only as real attachments (logos in
 * signatures are inline), each between 1 byte and 20 MB.
 */
export function verwertbareAnhaenge(
  anhaenge: readonly RechnungsMailAnhang[],
): VerwertbarerAnhang[] {
  const liste: VerwertbarerAnhang[] = [];
  for (const a of anhaenge) {
    const typ = anhangTyp(a);
    if (!typ) continue;
    if (a.inhalt.length === 0 || a.inhalt.length > BELEG_DATEI_MAX_BYTES) continue;
    if (typ.startsWith('image/') && a.disposition !== 'attachment') continue;
    liste.push({ name: a.name, typ, inhalt: a.inhalt });
  }
  return liste;
}
