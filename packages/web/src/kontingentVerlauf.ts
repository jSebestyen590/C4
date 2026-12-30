import type { KontingentAbschlussDto, KontingentArt, KontingentEintragDto } from '@c4/shared';

export interface KontingentPunkt {
  /** Time in ms. */
  x: number;
  /** The Stand after this change. */
  cent: number;
  aenderungCent: number;
}

/**
 * Running Stand over time: the Rest of a Vorauszahlung, the Summe otherwise. Takes the lists as the
 * API returns them (newest first). Storno rows carry negative amounts and count at their own time.
 */
export function kontingentVerlauf(
  art: KontingentArt,
  eintraege: readonly KontingentEintragDto[],
  abschluesse: readonly KontingentAbschlussDto[],
): KontingentPunkt[] {
  const vor = art === 'vorauszahlung';
  let summe = 0;
  let ausgezahlt = false;
  let stand = 0;

  const schritte = [
    // Reversed to oldest first, so the stable sort keeps the API order for equal times.
    ...[...eintraege].reverse().map((e) => ({
      x: Date.parse(e.erstelltAm),
      anwenden: () => {
        if (e.typ === 'verbrauch') summe += vor ? -e.betragCent : e.betragCent;
        else summe += e.betragCent;
      },
    })),
    // Only paying out the Rest changes the Stand; its Storno brings it back.
    ...[...abschluesse]
      .reverse()
      .filter((a) => a.art === 'rest_ausgezahlt')
      .map((a) => ({
        x: Date.parse(a.erstelltAm),
        anwenden: () => {
          ausgezahlt = a.stornoVon === null;
        },
      })),
  ].sort((a, b) => a.x - b.x);

  return schritte.map(({ x, anwenden }) => {
    anwenden();
    const cent = ausgezahlt ? 0 : summe;
    const punkt = { x, cent, aenderungCent: cent - stand };
    stand = cent;
    return punkt;
  });
}

/** Up to five evenly spaced axis times; those with the same label as an earlier one are left out. */
export function achsenZeiten(von: number, bis: number, text: (ms: number) => string): number[] {
  const zeiten = [0, 1, 2, 3, 4].map((i) => von + ((bis - von) * i) / 4);
  const texte = zeiten.map(text);
  return zeiten.filter((_, i) => texte.indexOf(texte[i]!) === i);
}
