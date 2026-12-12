import {
  BAUSTEIN_TYPEN,
  PROTOKOLL_ABSCHNITT_ORT,
  PROTOKOLL_ABSCHNITTE,
  gliederungTitel,
  type BausteinTyp,
  type KategorieNamen,
  type ProtokollDokument,
  type ProtokollKnoten,
  type ProtokollListeAntwort,
} from '@c4/shared';
import { ortZeile } from '../fundstelleLogik';

/**
 * The years with searchable protocols (completed app protocols and archive entries), newest first.
 * `zusaetzlich` (years from the URL) are kept, so a selected year never disappears from the options.
 */
export function protokollJahre(
  liste: ProtokollListeAntwort | undefined,
  zusaetzlich: readonly string[] = [],
): string[] {
  const jahre = new Set<string>(zusaetzlich.filter((j) => /^\d{4}$/.test(j)));
  for (const p of liste?.protokolle ?? []) {
    if (p.status === 'abgeschlossen') jahre.add(p.beginn.slice(0, 4));
  }
  for (const a of liste?.archiv ?? []) jahre.add(a.datum.slice(0, 4));
  return [...jahre].sort((a, b) => Number(b) - Number(a));
}

/**
 * Applies a change of "Von" / "Bis" (years as strings, '' = not set) so that Von <= Bis: the other
 * end follows the changed one. Returns both values, so one URL update is enough.
 */
export function jahrBereichAnpassen(
  aktuell: { von: string; bis: string },
  aenderung: Partial<{ von: string; bis: string }>,
): { von: string; bis: string } {
  const neu = { ...aktuell, ...aenderung };
  if (neu.von && neu.bis && Number(neu.von) > Number(neu.bis)) {
    if (aenderung.von !== undefined) neu.bis = neu.von;
    else neu.von = neu.bis;
  }
  return neu;
}

/**
 * Index of the first position (hit) for which `passt` is true, i.e. the first hit inside the chosen
 * Fundstelle (Baustein or page); 0 if none matches.
 */
export function startStelle<T>(stellen: readonly T[], passt: (stelle: T) => boolean): number {
  const i = stellen.findIndex(passt);
  return i < 0 ? 0 : i;
}

/** The index of the previous / next position, wrapping around at the ends (0 if there is none). */
export function stelleWechseln(aktuell: number, anzahl: number, richtung: -1 | 1): number {
  if (anzahl <= 0) return 0;
  return (((aktuell + richtung) % anzahl) + anzahl) % anzahl;
}

/** The total of a search from the loaded pages: exact (without a phrase the API total, else the loaded hits) or not. */
export function trefferGesamt(
  seiten: readonly { treffer: readonly unknown[]; gesamt: number; gesamtGenau: boolean }[],
): { gesamt: number; genau: boolean } {
  const geladen = seiten.reduce((n, s) => n + s.treffer.length, 0);
  const letzte = seiten.at(-1);
  if (!letzte?.gesamtGenau) return { gesamt: geladen, genau: false };
  return { gesamt: Math.max(letzte.gesamt, geladen), genau: true };
}

/**
 * Count line above the hits: "20 von 312 Protokollen", all loaded: "312 Protokolle" / "1 Protokoll",
 * total unknown (phrase check not at the end): "Mehr als 20 Protokolle".
 */
export function trefferZaehler(geladen: number, gesamt: number, genau = true): string {
  if (!genau) return `Mehr als ${gesamt} Protokolle`;
  if (geladen < gesamt) return `${geladen} von ${gesamt} Protokollen`;
  return gesamt === 1 ? '1 Protokoll' : `${gesamt} Protokolle`;
}

/** Notice when the phrase check covered only 300 protocols (shown once no further page follows). */
export function gekapptHinweis(sortierung: string): string {
  return `Nur die ${sortierung === 'alt' ? 'ältesten' : 'neuesten'} 300 Protokolle wurden auf die genaue Phrase geprüft. Grenze die Suche mit Von/Bis ein.`;
}

/** Place of a Baustein (or section) in the document: the section name and the titles from outside in. */
export interface StellenOrt {
  abschnitt: string;
  pfad: string[];
}

/**
 * The place of every Baustein of a document by its `data-id`, plus `abschnitt:<art>` for the sections.
 * Titles come from `gliederungTitel` (same rules as the server's Fundstellen path and the outline),
 * so names and category names match the view.
 */
export function stellenOrte(
  inhalt: ProtokollDokument,
  abschnittTitel: Readonly<Record<string, string>>,
  personName: (sub: string) => string | undefined = () => undefined,
  kategorien?: KategorieNamen,
): Map<string, StellenOrt> {
  const orte = new Map<string, StellenOrt>();
  const text = (k: ProtokollKnoten): string =>
    k.type === 'text' ? (k.text ?? '') : (k.content ?? []).map(text).join('');
  const gehe = (k: ProtokollKnoten, abschnitt: string, pfad: string[]) => {
    let hier = pfad;
    if ((BAUSTEIN_TYPEN as readonly string[]).includes(k.type) && typeof k.attrs?.id === 'string') {
      hier = [
        ...pfad,
        gliederungTitel(k.type as BausteinTyp, k.attrs.daten, personName, kategorien, text(k)),
      ];
      orte.set(k.attrs.id, { abschnitt, pfad: hier });
    }
    for (const kind of k.content ?? []) gehe(kind, abschnitt, hier);
  };
  for (const a of inhalt.content) {
    const art = String(a.attrs?.art ?? '');
    const titel = abschnittTitel[art] ?? '';
    orte.set(`abschnitt:${art}`, { abschnitt: titel, pfad: [] });
    for (const k of a.content ?? []) gehe(k, titel, []);
  }
  return orte;
}

/** The location line (`Abschnitt · A → B`) for the innermost of `ids` (`data-id`s, innermost first) that is known. */
export function stellenOrtZeile(
  orte: ReadonlyMap<string, StellenOrt>,
  ids: readonly string[],
): string | undefined {
  for (const id of ids) {
    const o = orte.get(id);
    if (o) return ortZeile({ ort: o.abschnitt, pfad: o.pfad });
  }
  return undefined;
}

/**
 * The ids of the element around a node and its ancestors, innermost first: `data-baustein-id` (the
 * wrapper around the content of a Baustein, so nested Bausteine resolve innermost first), the `data-id`
 * of ancestor elements (a Todo is a `li` with its id, without wrapper) and of the sections
 * (`abschnitt:<art>`). The anchor spans in front of the Bausteine are siblings, not ancestors, so they
 * are not included.
 */
export function ancestorIds(start: Node | null): string[] {
  const ids: string[] = [];
  for (
    let el = start instanceof Element ? start : (start?.parentElement ?? null);
    el;
    el = el.parentElement
  ) {
    const baustein = el.getAttribute('data-baustein-id');
    if (baustein) ids.push(baustein);
    const id = el.getAttribute('data-id');
    if (id && id !== baustein) ids.push(id);
  }
  return ids;
}

/** The innermost Baustein or Todo around a node (not a section), if any. */
export function eigenerBausteinId(start: Node | null): string | undefined {
  return ancestorIds(start).find((id) => !id.startsWith('abschnitt:'));
}

/** The element of a section (`ort` "Gegenwärtiges") or of the header (`ort` "Kopf") in the document. */
function bereichFuerOrt(host: Element, ort: string): Element | null {
  if (ort === PROTOKOLL_ABSCHNITT_ORT.kopf) return host.querySelector('.pk-dok-kopf');
  const art = PROTOKOLL_ABSCHNITTE.find((a) => PROTOKOLL_ABSCHNITT_ORT[a] === ort);
  return art ? host.querySelector(`section[data-id="abschnitt:${art}"]`) : null;
}

/** The element of a Baustein or Todo in the document: its wrapper, else its element with `data-id` (Todo `li`). */
function knotenElement(host: Element, knotenId: string): Element | null {
  const id = CSS.escape(knotenId);
  return (
    host.querySelector(`[data-baustein-id="${id}"]`) ??
    host.querySelector(`:not(span)[data-id="${id}"]`)
  );
}

/**
 * Index of the first hit of a Fundstelle: for a `knotenId` (Baustein or Todo) the first one whose own
 * (innermost) node it is, else the first one anywhere inside it (e.g. only nested nodes match). Without
 * `knotenId` the section (`abschnitt:<art>`, from `ort`) or the header (`ort` "Kopf", `kopf` element)
 * decides. 0 if nothing matches.
 */
export function startStelleInBaustein(
  ranges: readonly Range[],
  knotenId: string | undefined,
  host: Element,
  /** Without `knotenId`: the `ort` of the Fundstelle ("Gegenwärtiges", "Kopf"). */
  ort?: string,
): number {
  if (!knotenId) {
    const bereich = ort ? bereichFuerOrt(host, ort) : null;
    return startStelle(ranges, (r) => !!bereich?.contains(r.startContainer));
  }
  const eigene = ranges.findIndex((r) => eigenerBausteinId(r.startContainer) === knotenId);
  if (eigene >= 0) return eigene;
  const huelle = knotenElement(host, knotenId);
  return startStelle(ranges, (r) => !!huelle?.contains(r.startContainer));
}

/**
 * Current index and scroll flag after the document reported its positions: a re-marking
 * (`behalten`) keeps the current index (clamped) and does not scroll; the first marking starts at
 * `start` and scrolls.
 */
export function stellenNachMeldung(
  alt: number,
  anzahl: number,
  start: number,
  behalten?: boolean,
): { aktuell: number; scrollen: boolean } {
  return behalten
    ? { aktuell: Math.min(alt, Math.max(0, anzahl - 1)), scrollen: false }
    : { aktuell: start, scrollen: true };
}
