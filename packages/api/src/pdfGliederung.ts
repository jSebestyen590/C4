// Outline (headings) of an archived PDF, derived at import from the pdf.js text items
// (see docs/protokolle.md). Pure: no pdf.js import, so it is testable with synthetic items.
// The outline is an approximation: documents without headings simply get none.

/** The part of a pdf.js `TextItem` we need. */
export interface PdfTextItem {
  str: string;
  hasEOL?: boolean;
  /** pdf.js transform matrix; `[3]` is the font size in text space. */
  transform?: number[];
  height?: number;
  fontName?: string;
}

/** A heading with its character position in the page text (as built by `seitenTextAufbau`). */
export interface Ueberschrift {
  text: string;
  ebene: 1 | 2;
  offset: number;
}

/** A bookmark of the PDF with its target page (1-based); `seite` is undefined when unresolved. */
export interface PdfLesezeichen {
  titel: string;
  seite?: number;
  items: PdfLesezeichen[];
}

/** Thresholds of the line heuristic. */
export const GLIEDERUNG = {
  /** A line is a heading candidate when its font size is at least this factor of the body. */
  groesseFaktor: 1.15,
  /** Maximum length of a heading line. */
  maxZeichen: 60,
  /** Maximum number of words of a level-2 heading. */
  maxWoerter: 8,
  /** More level-2 candidates than this on a page are noise (e.g. dated lines) and are dropped. */
  maxEbene2JeSeite: 12,
};

const normalisiereOhneTrim = (roh: string): string =>
  roh
    .replaceAll('\u0000', '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n');

interface Zeile {
  text: string;
  offset: number;
  fontName: string;
  groesse: number;
  zeichen: number;
}

const groesseVon = (item: PdfTextItem): number => {
  const t = item.transform;
  const g = t ? Math.hypot(t[2] ?? 0, t[3] ?? 0) : (item.height ?? 0);
  return Math.round((g || item.height || 0) * 2) / 2;
};

/**
 * Page text exactly as the import stores it (items joined, line breaks from `hasEOL`) plus its
 * lines with position, dominant font and size.
 */
export function seitenTextAufbau(items: readonly PdfTextItem[]): { text: string; zeilen: Zeile[] } {
  const roh = items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('');
  const voll = normalisiereOhneTrim(roh);
  const fuehrend = voll.length - voll.trimStart().length;
  const text = voll.trim();

  const zeilen: Zeile[] = [];
  let rohPraefix = '';
  let zeilenStart = '';
  let aktuell: PdfTextItem[] = [];
  const schliessen = (): void => {
    if (aktuell.length === 0) return;
    const zeilenText = normalisiereOhneTrim(aktuell.map((i) => i.str).join(' ')).trim();
    const start = normalisiereOhneTrim(zeilenStart).length - fuehrend;
    // The text of the line sits at `start` (+ leading blanks of the line, which are not in the text).
    let offset = Math.max(0, start);
    if (!text.startsWith(zeilenText, offset)) {
      const gefunden = text.indexOf(zeilenText, Math.max(0, offset - 5));
      offset = gefunden >= 0 ? gefunden : -1;
    }
    if (zeilenText && offset >= 0) {
      const schrift = new Map<string, { zeichen: number; groesse: number }>();
      for (const i of aktuell) {
        const z = i.str.replace(/\s/g, '').length;
        if (z === 0) continue;
        const k = `${i.fontName ?? ''}|${groesseVon(i)}`;
        const alt = schrift.get(k);
        schrift.set(k, { zeichen: (alt?.zeichen ?? 0) + z, groesse: groesseVon(i) });
      }
      const [bestKey, best] = [...schrift.entries()].sort(
        (a, b) => b[1].zeichen - a[1].zeichen,
      )[0] ?? ['|0', { zeichen: 0, groesse: 0 }];
      zeilen.push({
        text: zeilenText,
        offset,
        fontName: bestKey.split('|')[0]!,
        groesse: best.groesse,
        zeichen: best.zeichen,
      });
    }
    aktuell = [];
  };
  for (const item of items) {
    if (aktuell.length === 0) zeilenStart = rohPraefix;
    aktuell.push(item);
    rohPraefix += item.str + (item.hasEOL ? '\n' : ' ');
    if (item.hasEOL) schliessen();
  }
  schliessen();
  return { text, zeilen };
}

// Level 1: the recurring top headings of the minutes (optionally numbered, optional colon).
const EBENE1 =
  /^(\d+\.?\s*)?(Vergangene[sn]?|Gegenwart|Gegenwärtige[sn]?|Aktuelle[sn]?|Zukünftige[sn]?|Rückblick(\s+Veranstaltungen)?|Kommende\s+Veranstaltungen|Veranstaltungen|Vergangenheit|Zukunft|Sonstiges|Hausaufgaben)\s*:?$/i;
// Level-2 lines that look like running text (bullets, continuation, sentence end, too many words).
const FLIESSTEXT = /^[\p{Pd}\p{So}\p{Sm}•·‣⁃*>„“"]|[„“]|^\p{Ll}|[.,;]$/u;
const TITEL = /sitzung|protokoll|versammlung|\d{1,2}\.\d{1,2}\.\d{2,4}/i;

/** Drops the level-2 headings of a page when there are too many (noise). */
const ebene2Begrenzen = (liste: Ueberschrift[]): Ueberschrift[] =>
  liste.filter((u) => u.ebene === 2).length > GLIEDERUNG.maxEbene2JeSeite
    ? liste.filter((u) => u.ebene === 1)
    : liste;

/** Heading candidates of the whole document: other font than the body or clearly larger. */
function ueberschriftenAusZeilen(
  seiten: readonly { text: string; zeilen: Zeile[] }[],
): Ueberschrift[][] {
  const haeufigkeit = new Map<string, { zeichen: number; fontName: string; groesse: number }>();
  for (const s of seiten)
    for (const z of s.zeilen) {
      const k = `${z.fontName}|${z.groesse}`;
      const alt = haeufigkeit.get(k);
      haeufigkeit.set(k, {
        zeichen: (alt?.zeichen ?? 0) + z.zeichen,
        fontName: z.fontName,
        groesse: z.groesse,
      });
    }
  const fliess = [...haeufigkeit.values()].sort((a, b) => b.zeichen - a.zeichen)[0];
  if (!fliess) return seiten.map(() => []);

  const ergebnis = seiten.map((s, seitenIndex): Ueberschrift[] => {
    const kandidaten: Ueberschrift[] = [];
    let ersteEbene1Gesehen = false;
    for (const z of s.zeilen) {
      const anders =
        z.fontName !== fliess.fontName || z.groesse >= fliess.groesse * GLIEDERUNG.groesseFaktor;
      const gross = z.groesse >= fliess.groesse * GLIEDERUNG.groesseFaktor;
      if (!anders) continue;
      if (z.text.length < 3 || z.text.length > GLIEDERUNG.maxZeichen) continue;
      if ((z.text.match(/\p{L}/gu) ?? []).length < 3) continue;
      const text = z.text.replace(/^[\uE000-\uF8FF\s]+/u, '');
      if (text.length < 3) continue;
      if (EBENE1.test(text)) {
        ersteEbene1Gesehen = true;
        kandidaten.push({ text: text.replace(/\s*:$/, ''), ebene: 1, offset: z.offset });
        continue;
      }
      if (FLIESSTEXT.test(text) && !/^\d+\.\s/.test(text)) continue;
      if (text.split(/\s+/).length > GLIEDERUNG.maxWoerter) continue;
      // The title of the first page ("Sitzung 12.03.2019") is no heading.
      if (seitenIndex === 0 && !ersteEbene1Gesehen && (gross || TITEL.test(text))) continue;
      kandidaten.push({ text, ebene: 2, offset: z.offset });
    }
    return ebene2Begrenzen(kandidaten);
  });
  return ergebnis;
}

const leerzeichenEinheitlich = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** Headings from the bookmarks (top and second level), placed by searching the title on the page. */
function ueberschriftenAusLesezeichen(
  seiten: readonly { text: string }[],
  lesezeichen: readonly PdfLesezeichen[],
): Ueberschrift[][] {
  const ergebnis: Ueberschrift[][] = seiten.map(() => []);
  const eintragen = (l: PdfLesezeichen, tiefe: 1 | 2): void => {
    if (!l.seite || l.seite < 1 || l.seite > seiten.length || !l.titel.trim()) return;
    const text = seiten[l.seite - 1]!.text;
    const titel = l.titel.replace(/\s+/g, ' ').trim();
    let offset = text.indexOf(titel);
    if (offset < 0) {
      // Whitespace in the page text differs (line breaks): compare normalised.
      const pos = leerzeichenEinheitlich(text).indexOf(leerzeichenEinheitlich(titel));
      if (pos < 0) return;
      offset = Math.min(pos, text.length);
    }
    // Word documents often bookmark every dated line: only the known top headings are level 1.
    const ebene = tiefe === 1 && EBENE1.test(titel) ? 1 : 2;
    ergebnis[l.seite - 1]!.push({ text: titel.replace(/\s*:$/, ''), ebene, offset });
  };
  for (const oben of lesezeichen) {
    // A lone bookmark with the document title ("Sitzung 03.05.2011") is no outline.
    if (oben.items.length === 0 && TITEL.test(oben.titel) && !EBENE1.test(oben.titel)) continue;
    eintragen(oben, 1);
    for (const unten of oben.items) eintragen(unten, 2);
  }
  for (const liste of ergebnis) liste.sort((a, b) => a.offset - b.offset);
  return ergebnis.map(ebene2Begrenzen);
}

/**
 * Headings per page (`[0]` = page 1) with their positions in the page text. Bookmarks win when the
 * PDF has any that point to a page; otherwise the line heuristic is used.
 */
export function gliederungAusSeiten(
  seiten: readonly (readonly PdfTextItem[])[],
  lesezeichen: readonly PdfLesezeichen[] = [],
): { texte: string[]; ueberschriften: Ueberschrift[][] } {
  const aufgebaut = seiten.map((items) => seitenTextAufbau(items));
  const texte = aufgebaut.map((s) => s.text);
  const ausLesezeichen = ueberschriftenAusLesezeichen(aufgebaut, lesezeichen);
  if (ausLesezeichen.some((l) => l.length > 0)) return { texte, ueberschriften: ausLesezeichen };
  return { texte, ueberschriften: ueberschriftenAusZeilen(aufgebaut) };
}

/**
 * The outline path of a hit: the last level-1 heading before the position (also on earlier pages)
 * plus the last level-2 heading after it and before the position.
 * `ueberschriften` are the headings of the pages `1..seite` of the document (`[0]` = page 1);
 * `offset` is the position of the hit in the text of page `seite`.
 */
export function gliederungsPfad(
  ueberschriften: readonly (readonly Ueberschrift[] | null | undefined)[],
  seite: number,
  offset: number,
): string[] {
  let ebene1: string | undefined;
  let ebene2: string | undefined;
  for (let s = 1; s <= Math.min(seite, ueberschriften.length); s++) {
    for (const u of ueberschriften[s - 1] ?? []) {
      if (s === seite && u.offset > offset) break;
      if (u.ebene === 1) {
        ebene1 = u.text;
        ebene2 = undefined;
      } else ebene2 = u.text;
    }
  }
  return [ebene1, ebene2].filter((t): t is string => t !== undefined);
}
