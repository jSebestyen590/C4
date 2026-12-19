import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import {
  eRechnungSchreiben,
  rechnungDateiSchluessel,
  zugferdAnhangLesen,
  type ERechnungQuelle,
} from '@c4/shared';
import type { Finanzarchiv } from '../finanzarchiv';

export type ZugferdPruefung =
  { ok: true; xml: Uint8Array; xmlSha256: string } | { ok: false; status: 422; meldung: string };

const fehler = (meldung: string): ZugferdPruefung => ({ ok: false, status: 422, meldung });

/**
 * Checks the uploaded Rechnung PDF: it must exist in the archive and carry the e-invoice XML that is
 * written from the stored Rechnung, byte for byte. Returns the XML to be archived.
 */
export async function rechnungZugferdPruefen(
  archiv: Pick<Finanzarchiv, 'lesenStream'>,
  sha256: string,
  quelle: ERechnungQuelle,
): Promise<ZugferdPruefung> {
  let pdf: Uint8Array;
  try {
    const teile: Buffer[] = [];
    for await (const teil of await archiv.lesenStream(rechnungDateiSchluessel(sha256)))
      teile.push(Buffer.from(teil as Uint8Array));
    pdf = new Uint8Array(Buffer.concat(teile));
  } catch {
    return fehler('Die Datei wurde nicht hochgeladen.');
  }
  let anhang: Uint8Array | null;
  try {
    anhang = await zugferdAnhangLesen(pdf);
  } catch {
    return fehler('Das PDF konnte nicht gelesen werden.');
  }
  if (!anhang) return fehler('Das PDF enthält keine E-Rechnung (factur-x.xml).');
  const erwartet = new TextEncoder().encode(eRechnungSchreiben(quelle));
  if (!Buffer.from(anhang).equals(Buffer.from(erwartet)))
    return fehler('Die E-Rechnung im PDF passt nicht zur gespeicherten Rechnung.');
  return {
    ok: true,
    xml: erwartet,
    xmlSha256: createHash('sha256').update(erwartet).digest('hex'),
  };
}
