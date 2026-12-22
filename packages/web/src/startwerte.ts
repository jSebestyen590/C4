import { useState } from 'react';

/** Numeric strings count as the number they show ("5" equals 5), so a ZahlFeld round trip is no change. */
function normalisiert(_key: string, wert: unknown): unknown {
  if (typeof wert === 'string' && wert !== '' && String(Number(wert)) === wert) return Number(wert);
  return wert;
}

/** Whether `werte` differs from `start` (JSON comparison, `undefined` fields are ignored). */
export function istGeaendert(werte: unknown, start: unknown): boolean {
  return JSON.stringify(werte, normalisiert) !== JSON.stringify(start, normalisiert);
}

/** Holds the first value as start state; true as soon as `werte` differs from it. */
export function useGeaendert(werte: unknown): boolean {
  const [start] = useState(() => werte);
  return istGeaendert(werte, start);
}
