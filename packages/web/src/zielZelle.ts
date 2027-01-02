/** State of the text cursor in the focused field. */
export interface Auswahl {
  start: number;
  ende: number;
  laenge: number;
}

/**
 * Arrow key navigation in a table of count fields (`zeilen` x `spalten`). Returns the `[zeile,
 * spalte]` to focus, `'bleiben'` when the key is swallowed without moving (first/last row), or
 * `null` when the key keeps its normal meaning. Left/right only leave a field whose content is
 * fully selected or whose cursor already sits at that edge.
 */
export function zielZelle(
  taste: string,
  [zeile, spalte]: readonly [number, number],
  zeilen: number,
  spalten: number,
  { start, ende, laenge }: Auswahl,
): [number, number] | 'bleiben' | null {
  if (taste === 'ArrowUp') return zeile > 0 ? [zeile - 1, spalte] : 'bleiben';
  if (taste === 'ArrowDown') return zeile < zeilen - 1 ? [zeile + 1, spalte] : 'bleiben';
  const alles = start === 0 && ende === laenge;
  if (taste === 'ArrowLeft' && spalte > 0 && (alles || ende === 0)) return [zeile, spalte - 1];
  if (taste === 'ArrowRight' && spalte < spalten - 1 && (alles || start === laenge))
    return [zeile, spalte + 1];
  return null;
}
