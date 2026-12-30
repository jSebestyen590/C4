import type { KontingentEintragDto } from '@c4/shared';

export interface KontingentPunkt {
  /** Time in ms. */
  x: number;
  /** Consumed in total after this change. */
  cent: number;
  aenderungCent: number;
}

/**
 * Consumption over time (deposits don't count). Takes the entries as the API returns them (newest
 * first). Storno rows carry negative amounts and count at their own time.
 */
export function kontingentVerlauf(eintraege: readonly KontingentEintragDto[]): KontingentPunkt[] {
  let cent = 0;
  return eintraege
    .filter((e) => e.typ === 'verbrauch')
    .reverse()
    .map((e) => {
      cent += e.betragCent;
      return { x: Date.parse(e.erstelltAm), cent, aenderungCent: e.betragCent };
    });
}

/** Up to five evenly spaced axis times; those with the same label as an earlier one are left out. */
export function achsenZeiten(von: number, bis: number, text: (ms: number) => string): number[] {
  const zeiten = [0, 1, 2, 3, 4].map((i) => von + ((bis - von) * i) / 4);
  const texte = zeiten.map(text);
  return zeiten.filter((_, i) => texte.indexOf(texte[i]!) === i);
}
