export interface AusschnittTeil {
  text: string;
  markiert: boolean;
}

/** Splits `text` at the `[start, ende)` ranges; invalid, empty or overlapping ranges are tolerated. */
export function ausschnittTeile(
  text: string,
  markierungen: readonly (readonly [number, number])[],
): AusschnittTeil[] {
  const teile: AusschnittTeil[] = [];
  let pos = 0;
  for (const [start, ende] of [...markierungen].sort((a, b) => a[0] - b[0])) {
    const s = Math.max(start, pos);
    const e = Math.min(ende, text.length);
    if (e <= s) continue;
    if (s > pos) teile.push({ text: text.slice(pos, s), markiert: false });
    teile.push({ text: text.slice(s, e), markiert: true });
    pos = e;
  }
  if (pos < text.length) teile.push({ text: text.slice(pos), markiert: false });
  return teile;
}

/** Location line of a hit: `ort`, followed by the path in the outline (`ort · A → B`) if there is one. */
export function ortZeile(fundstelle: { ort: string; pfad?: readonly string[] }): string {
  const pfad = (fundstelle.pfad ?? []).filter((p) => p.trim() !== '');
  return pfad.length > 0 ? `${fundstelle.ort} · ${pfad.join(' → ')}` : fundstelle.ort;
}
