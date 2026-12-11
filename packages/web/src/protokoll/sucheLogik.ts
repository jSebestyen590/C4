import {
  BAUSTEIN_TYPEN,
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

/** The index of the previous / next position, clamped at the ends (no wrap-around). */
export function stelleWechseln(aktuell: number, anzahl: number, richtung: -1 | 1): number {
  return Math.max(0, Math.min(anzahl - 1, aktuell + richtung));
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

/** The `data-id`s of the element around a range and its ancestors, innermost first. */
export function ancestorIds(start: Node | null): string[] {
  const ids: string[] = [];
  for (
    let el = start instanceof Element ? start : (start?.parentElement ?? null);
    el;
    el = el.parentElement
  ) {
    const id = el.getAttribute('data-id');
    if (id) ids.push(id);
  }
  return ids;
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
