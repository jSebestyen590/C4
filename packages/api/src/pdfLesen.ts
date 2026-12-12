import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  gliederungAusSeiten,
  type PdfLesezeichen,
  type PdfTextItem,
  type Ueberschrift,
} from './pdfGliederung';

type PdfDoc = Awaited<ReturnType<typeof getDocument>['promise']>;
interface RohLesezeichen {
  title: string;
  dest: string | unknown[] | null;
  items: RohLesezeichen[];
}

/** Bookmarks with their target page (1-based); unresolvable targets stay without `seite`. */
async function lesezeichenLesen(doc: PdfDoc): Promise<PdfLesezeichen[]> {
  const roh = (await doc.getOutline().catch(() => null)) as RohLesezeichen[] | null;
  if (!roh) return [];
  const aufloesen = async (l: RohLesezeichen): Promise<PdfLesezeichen> => {
    let seite: number | undefined;
    try {
      const ziel = typeof l.dest === 'string' ? await doc.getDestination(l.dest) : l.dest;
      const ref = ziel?.[0];
      if (ref && typeof ref === 'object') seite = (await doc.getPageIndex(ref as never)) + 1;
      else if (typeof ref === 'number') seite = ref + 1;
    } catch {
      // unresolvable target
    }
    return { titel: l.title, seite, items: await Promise.all((l.items ?? []).map(aufloesen)) };
  };
  return Promise.all(roh.map(aufloesen));
}

/** The text of every page (`[0]` = page 1) and its headings (see `pdfGliederung.ts`). */
export async function pdfSeitenLesen(
  bytes: Uint8Array,
): Promise<{ texte: string[]; ueberschriften: Ueberschrift[][] }> {
  const aufgabe = getDocument({ data: bytes, verbosity: 0, useSystemFonts: true });
  const doc = await aufgabe.promise;
  try {
    const seiten: PdfTextItem[][] = [];
    for (let nr = 1; nr <= doc.numPages; nr++) {
      const seite = await doc.getPage(nr);
      const inhalt = await seite.getTextContent();
      seiten.push(
        inhalt.items.filter((t): t is PdfTextItem & typeof t => 'str' in t) as PdfTextItem[],
      );
      seite.cleanup();
    }
    return gliederungAusSeiten(seiten, await lesezeichenLesen(doc));
  } finally {
    await aufgabe.destroy();
  }
}
