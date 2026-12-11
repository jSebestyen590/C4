import { z } from 'zod';
import { PROTOKOLL_ARTEN, type ProtokollArt } from './kalender';
import {
  BAUSTEIN_TYPEN,
  ERWAEHNUNG_TYP,
  PROTOKOLL_ABSCHNITTE,
  erwaehnungAttrs,
  type BausteinTyp,
  type ProtokollAbschnitt,
  type ProtokollDokument,
  type ProtokollKnoten,
  type ProtokollKopf,
  type ProtokollListeEintragDto,
} from './protokolle';
import { gliederungTitel, type KategorieNamen } from './protokollTitel';
import { datumSchema } from './schemas';

// Full-text search over minutes (see docs/plans/protokoll-suche.md): plain text of a document, the
// normalization shared by index and query, excerpts with highlight ranges, and the DTOs.

// ---------------------------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------------------------

/** German section name of a search hit (`ort`). */
export const PROTOKOLL_ABSCHNITT_ORT: Record<ProtokollAbschnitt | 'kopf', string> = {
  vergangenes: 'Vergangenes',
  gegenwaertiges: 'Gegenwärtiges',
  zukuenftiges: 'Zukünftiges',
  sonstiges: 'Sonstiges',
  kopf: 'Kopf',
};

/** Display names by member sub (usernames), to resolve people referenced by sub. */
export type ProtokollNamen = Readonly<Record<string, string>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Pure dates and times of the Baustein fields (derived, not text anybody searches for). */
const DATUM_ODER_ZEIT = /^(\d{4}-\d{2}-\d{2}([T ].*)?|\d{1,2}:\d{2})$/;
/** Fields that hold enum values or settings, not text. */
const KEINE_TEXTE = new Set(['art', 'modus', 'wiederholung']);
const istIdSchluessel = (k: string): boolean =>
  k === 'id' || k === 'sub' || /Id$/.test(k) || /Sub$/.test(k);

/** The free text and the names inside the `daten` of a Baustein, one line each. */
function datenTexte(wert: unknown, namen: ProtokollNamen, out: string[]): void {
  if (Array.isArray(wert)) {
    for (const w of wert) datenTexte(w, namen, out);
    return;
  }
  if (typeof wert !== 'object' || wert === null) return;
  for (const [schluessel, w] of Object.entries(wert)) {
    if (schluessel === 'sub' || /Sub$/.test(schluessel)) {
      // A person by sub: the name is the searchable text.
      if (typeof w === 'string' && namen[w]) out.push(namen[w]);
      continue;
    }
    if (istIdSchluessel(schluessel) || KEINE_TEXTE.has(schluessel)) continue;
    if (typeof w === 'string') {
      const text = w.trim();
      if (text !== '' && !UUID.test(text) && !DATUM_ODER_ZEIT.test(text)) out.push(text);
    } else if (typeof w === 'object' && w !== null) {
      datenTexte(w, namen, out);
    }
  }
}

/** Nodes that end the current line of text. */
const istInline = (typ: string): boolean =>
  typ === 'text' || typ === ERWAEHNUNG_TYP || typ === 'hardBreak';

/** A part of the text of a section: the own text of one Baustein, or the free text (no `knotenId`). */
export interface ProtokollTextTeil {
  text: string;
  /** Id of the Baustein the text belongs to (its own text, without nested Bausteine). */
  knotenId?: string;
  /** Titles of the Bausteine from the outermost to this one (`["Event X", "Abstimmung Y"]`). */
  pfad?: string[];
}

const istBausteinKnoten = (k: ProtokollKnoten): boolean =>
  (BAUSTEIN_TYPEN as readonly string[]).includes(k.type) && typeof k.attrs?.id === 'string';

const reinerText = (k: ProtokollKnoten): string =>
  k.type === 'text' ? (k.text ?? '') : (k.content ?? []).map(reinerText).join('');
/**
 * The lines of text of one TipTap subtree in document order, each with the Baustein it stands in (its
 * innermost one; none for free text). The one walk behind `knotenText` and `knotenTeile`.
 */
function knotenZeilen(
  wurzel: ProtokollKnoten,
  namen: ProtokollNamen,
  kategorien?: KategorieNamen,
): ProtokollTextTeil[] {
  const zeilen: ProtokollTextTeil[] = [];
  let zeile = '';
  const besitzer: { id: string; pfad: string[] }[] = [];
  const ablegen = (text: string) => {
    const b = besitzer[besitzer.length - 1];
    zeilen.push(b ? { text, knotenId: b.id, pfad: b.pfad } : { text });
  };
  const umbruch = () => {
    if (zeile.trim() !== '') ablegen(zeile.trim());
    zeile = '';
  };
  const gehe = (k: ProtokollKnoten) => {
    if (k.type === 'text') {
      zeile += k.text ?? '';
      return;
    }
    if (k.type === ERWAEHNUNG_TYP) {
      const attrs = erwaehnungAttrs(k.attrs);
      if (attrs?.art === 'person' && attrs.sub && namen[attrs.sub]) zeile += `@${namen[attrs.sub]}`;
      return;
    }
    if (k.type === 'hardBreak') {
      umbruch();
      return;
    }
    umbruch();
    const eigen = istBausteinKnoten(k);
    if (eigen) {
      const titel = gliederungTitel(
        k.type as BausteinTyp,
        k.attrs?.daten,
        (sub) => namen[sub],
        kategorien,
        reinerText(k),
      );
      besitzer.push({
        id: k.attrs!.id as string,
        pfad: [...(besitzer[besitzer.length - 1]?.pfad ?? []), titel],
      });
    }
    const daten = k.attrs?.daten;
    if (daten !== undefined) {
      const texte: string[] = [];
      datenTexte(daten, namen, texte);
      for (const t of texte) ablegen(t);
    }
    for (const kind of k.content ?? []) {
      gehe(kind);
      if (!istInline(kind.type)) umbruch();
    }
    umbruch();
    if (eigen) besitzer.pop();
  };
  gehe(wurzel);
  umbruch();
  return zeilen;
}

/** Plain text of one TipTap subtree, lines separated by `\n`. */
function knotenText(wurzel: ProtokollKnoten, namen: ProtokollNamen): string {
  return knotenZeilen(wurzel, namen)
    .map((z) => z.text)
    .join('\n');
}

/**
 * The text of one TipTap subtree split into parts per Baustein: its own text without the nested
 * Bausteine (parts in order of first appearance; free text outside any Baustein has no `knotenId`).
 */
function knotenTeile(
  wurzel: ProtokollKnoten,
  namen: ProtokollNamen,
  kategorien?: KategorieNamen,
): ProtokollTextTeil[] {
  const gruppen = new Map<string | undefined, ProtokollTextTeil & { zeilen: string[] }>();
  for (const z of knotenZeilen(wurzel, namen, kategorien)) {
    const g = gruppen.get(z.knotenId);
    if (g) g.zeilen.push(z.text);
    else gruppen.set(z.knotenId, { ...z, zeilen: [z.text] });
  }
  return [...gruppen.values()].map(({ zeilen, ...teil }) => ({ ...teil, text: zeilen.join('\n') }));
}

/**
 * Plain text of a minutes document per section (empty sections are left out): all text nodes, the
 * free text and names in the `daten` of the Bausteine, and @mentions of people (`@username` when
 * `namen` knows the sub). Paragraphs are separated by `\n`. IDs, subs, dates and enum values are left out.
 * `teile` splits the text per Baustein (own text without nested ones, with its title path).
 */
export function protokollKlartext(
  dokument: ProtokollDokument,
  namen: ProtokollNamen = {},
  /** Kategorie names for the titles of Event and Vergangenes Event in `teile`. */
  kategorien?: KategorieNamen,
): { abschnitt: ProtokollAbschnitt; text: string; teile: ProtokollTextTeil[] }[] {
  const ergebnis: { abschnitt: ProtokollAbschnitt; text: string; teile: ProtokollTextTeil[] }[] =
    [];
  dokument.content.forEach((knoten, i) => {
    const art = knoten.attrs?.art;
    const abschnitt =
      PROTOKOLL_ABSCHNITTE.find((a) => a === art) ?? PROTOKOLL_ABSCHNITTE[i] ?? 'sonstiges';
    const text = knotenText(knoten, namen);
    if (text !== '')
      ergebnis.push({ abschnitt, text, teile: knotenTeile(knoten, namen, kategorien) });
  });
  return ergebnis;
}

/**
 * Plain text of the header: guests, EMs without the app, and the attendees (usernames from `namen`),
 * so searching for a person also finds the Sitzungen they attended. Attendance as frozen when closed
 * (`schnappschuss`), else the overrides.
 */
export function protokollKopfKlartext(kopf: ProtokollKopf, namen: ProtokollNamen): string {
  const teilnahme = kopf.schnappschuss ?? kopf.teilnahme;
  const anwesend = Object.entries(teilnahme)
    .filter(([, wert]) => wert === 'anwesend' || wert === 'verspaetet')
    .map(([sub]) => namen[sub])
    .filter((n): n is string => !!n)
    .sort((a, b) => a.localeCompare(b, 'de'));
  const zeilen: string[] = [];
  if (anwesend.length > 0) zeilen.push(`Anwesend: ${anwesend.join(', ')}`);
  if (kopf.emsFreitext.length > 0) zeilen.push(`EM: ${kopf.emsFreitext.join(', ')}`);
  if (kopf.gaeste.length > 0) zeilen.push(`Gäste: ${kopf.gaeste.join(', ')}`);
  return zeilen.join('\n');
}

// ---------------------------------------------------------------------------------------------
// Normalization and excerpts
// ---------------------------------------------------------------------------------------------

/** Normalized text of one character: lower case, `ß` to `ss`, diacritics removed, whitespace as a space. */
function zeichenNormalisieren(z: string): string {
  if (/^\s$/u.test(z)) return ' ';
  return z.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
}

interface Normalisiert {
  text: string;
  /** For each index of `text`: the range `[von, bis)` of the original character it came from. */
  von: number[];
  bis: number[];
}

function normalisierenMitZuordnung(s: string): Normalisiert {
  let text = '';
  const von: number[] = [];
  const bis: number[] = [];
  let i = 0;
  for (const z of s) {
    const n = zeichenNormalisieren(z);
    for (let k = 0; k < n.length; k++) {
      von.push(i);
      bis.push(i + z.length);
    }
    text += n;
    i += z.length;
  }
  return { text, von, bis };
}

/**
 * The normalization of index and query (MiniSearch `processTerm`): lower case, `ß` to `ss`, diacritics
 * removed (NFD, then combining marks dropped, so `ä` becomes `a`), whitespace as a space.
 */
export function suchNormalisieren(s: string): string {
  let text = '';
  for (const z of s) text += zeichenNormalisieren(z);
  return text;
}

const istWortZeichen = (z: string | undefined): boolean =>
  z !== undefined && /[\p{L}\p{N}]/u.test(z);

/** An excerpt of a text around the first hit, with the ranges of the hits for highlighting. */
export interface Fundstelle {
  ausschnitt: string;
  /** `[start, ende)` in `ausschnitt`, sorted and without overlaps. */
  markierungen: [number, number][];
}

/** Words and "quoted phrases" of a query. */
export function anfrageZerlegen(q: string): { woerter: string[]; phrasen: string[] } {
  const phrasen: string[] = [];
  const rest = q.replace(/"([^"]*)"/g, (_, p: string) => {
    if (p.trim() !== '') phrasen.push(p.trim());
    return ' ';
  });
  return { woerter: rest.split(/\s+/).filter((w) => w !== ''), phrasen };
}

/**
 * The `[start, ende)` ranges in `text` of all hits of the search terms (word-start occurrences of the
 * normalized term, see `fundstelle`), sorted and merged; positions refer to the original text.
 */
export function trefferBereiche(text: string, begriffe: readonly string[]): [number, number][] {
  const n = normalisierenMitZuordnung(text);
  const treffer: [number, number][] = [];
  for (const begriff of begriffe) {
    const b = suchNormalisieren(begriff).trim();
    if (b === '') continue;
    for (let i = n.text.indexOf(b); i !== -1; i = n.text.indexOf(b, i + 1)) {
      if (istWortZeichen(n.text[i - 1]) && istWortZeichen(b[0])) continue;
      treffer.push([n.von[i]!, n.bis[i + b.length - 1]!]);
    }
  }
  treffer.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const gemerged: [number, number][] = [];
  for (const t of treffer) {
    const letzter = gemerged[gemerged.length - 1];
    if (letzter && t[0] <= letzter[1]) letzter[1] = Math.max(letzter[1], t[1]);
    else gemerged.push([t[0], t[1]]);
  }
  return gemerged;
}

/**
 * An excerpt of about `laenge` characters around the first hit of one of the search terms, with the
 * ranges of all hits in it. A hit is an occurrence of the (normalized) term at the start of a word, so
 * it fits a prefix search; a term with spaces is a phrase. Positions are computed on the normalized
 * text and mapped back to the original (NFD changes the length). Without a hit the excerpt is the
 * start of the text.
 */
export function fundstelle(text: string, begriffe: readonly string[], laenge = 160): Fundstelle {
  const gemerged = trefferBereiche(text, begriffe);

  const erster = gemerged[0];
  let start = 0;
  if (erster) {
    start = Math.max(0, erster[0] - Math.floor(laenge / 4));
    // Begin at a word start: skip the rest of a cut word (stay before the first hit).
    if (start > 0 && !/\s/.test(text[start - 1]!)) {
      const leer = text.slice(start, erster[0]).search(/\s/);
      if (leer !== -1 && leer < 20) start += leer + 1;
    }
  }
  let ende = Math.min(text.length, start + laenge);
  if (erster && ende < erster[1]) ende = Math.min(text.length, erster[1]);
  const vorne = start > 0 ? '…' : '';
  const hinten = ende < text.length ? '…' : '';
  const ausschnitt = vorne + text.slice(start, ende).replace(/\s/g, ' ').trim() + hinten;
  // `trim()` may remove leading blanks: shift by the difference.
  const roh = vorne + text.slice(start, ende).replace(/\s/g, ' ');
  const versatz = roh.length - roh.trimStart().length;
  const markierungen: [number, number][] = [];
  for (const [a, b] of gemerged) {
    if (b <= start || a >= ende) continue;
    const s = Math.max(a, start) - start + vorne.length - versatz;
    const e = Math.min(b, ende) - start + vorne.length - versatz;
    if (e > 0 && s < ausschnitt.length)
      markierungen.push([Math.max(0, s), Math.min(ausschnitt.length, e)]);
  }
  return { ausschnitt, markierungen };
}

// ---------------------------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------------------------

export const PROTOKOLL_SUCHE_QUELLEN = ['alle', 'app', 'archiv'] as const;
export type ProtokollSucheQuelle = (typeof PROTOKOLL_SUCHE_QUELLEN)[number];

const jahr = z.coerce.number().int().min(1900).max(2200);

/** Query of `GET /api/protokolle/suche`. */
export const protokollSucheAnfrageSchema = z.object({
  q: z.string().trim().min(2, 'Bitte gib mindestens 2 Zeichen ein.').max(200),
  /** First and last year (inclusive). */
  von: jahr.optional(),
  bis: jahr.optional(),
  art: z.enum(PROTOKOLL_ARTEN).optional(),
  quelle: z.enum(PROTOKOLL_SUCHE_QUELLEN).default('alle'),
});
export type ProtokollSucheAnfrage = z.infer<typeof protokollSucheAnfrageSchema>;

export interface ProtokollFundstelleDto {
  /** German section name ("Gegenwärtiges", "Kopf") or "Seite N". */
  ort: string;
  /** Page of an archive PDF. */
  seite?: number;
  ausschnitt: string;
  /** `[start, ende)` in `ausschnitt`. */
  markierungen: [number, number][];
  /** Only app protocols: the Baustein the hit stands in (`data-id` in the document view). */
  knotenId?: string;
  /** Only with `knotenId`: titles of the Bausteine from the outermost to that one. */
  pfad?: string[];
}

/** A protocol found by the search, with up to three hits. */
export interface ProtokollSucheTrefferDto {
  quelle: 'app' | 'archiv';
  /** Id of the protocol (`quelle: 'app'`) or of the archive entry. */
  id: string;
  titel: string;
  datum: string;
  art: ProtokollArt;
  /** Only `quelle: 'app'`: the hit is in an official copy. */
  offiziell?: boolean;
  fundstellen: ProtokollFundstelleDto[];
}

/** An archived protocol in the list (`/protokolle`). */
export interface ProtokollArchivListeEintragDto {
  id: string;
  titel: string;
  datum: string;
  art: ProtokollArt;
  seiten: number;
}

/** `GET /api/protokolle`: the app protocols plus the archived ones. */
export interface ProtokollListeAntwort {
  protokolle: ProtokollListeEintragDto[];
  archiv: ProtokollArchivListeEintragDto[];
}

/** An archived protocol with its PDF (detail page). */
export interface ProtokollArchivDto extends ProtokollArchivListeEintragDto {
  dateiname: string;
  groesse: number;
  /** Presigned URL of the PDF (valid for an hour). */
  url: string;
  erstelltAm: string;
  geaendertAm: string;
}

/** Correction of an archive entry (`protokolle:schreiben`). */
export const protokollArchivAendernSchema = z.strictObject({
  datum: datumSchema,
  art: z.enum(PROTOKOLL_ARTEN),
  titel: z.string().trim().min(1, 'Bitte gib einen Titel ein.').max(200),
});
export type ProtokollArchivAendern = z.infer<typeof protokollArchivAendernSchema>;
