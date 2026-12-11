import type { ProtokollListeAntwort } from '@c4/shared';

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
