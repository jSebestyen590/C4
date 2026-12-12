import { datumBerlin } from '@c4/shared';
import type { ProtokollArchivListeEintragDto, ProtokollListeEintragDto } from '@c4/shared';

/** One row of `/protokolle`: a protocol of the app or an archived PDF. */
export type ProtokollZeile =
  | { quelle: 'app'; datum: string; protokoll: ProtokollListeEintragDto }
  | { quelle: 'archiv'; datum: string; archiv: ProtokollArchivListeEintragDto };

export const zeileId = (z: ProtokollZeile): string =>
  z.quelle === 'app' ? z.protokoll.id : `archiv-${z.archiv.id}`;

/** App protocols and archive entries merged and grouped by year; years and rows newest first. */
export function protokollJahre(
  protokolle: readonly ProtokollListeEintragDto[],
  archiv: readonly ProtokollArchivListeEintragDto[],
): [string, ProtokollZeile[]][] {
  const zeilen: ProtokollZeile[] = [
    ...protokolle.map((protokoll) => ({
      quelle: 'app' as const,
      datum: datumBerlin(protokoll.beginn),
      protokoll,
    })),
    ...archiv.map((a) => ({ quelle: 'archiv' as const, datum: a.datum, archiv: a })),
  ];
  const nachJahr = new Map<string, ProtokollZeile[]>();
  for (const z of zeilen) {
    const jahr = z.datum.slice(0, 4);
    nachJahr.set(jahr, [...(nachJahr.get(jahr) ?? []), z]);
  }
  return [...nachJahr.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([jahr, liste]) => [jahr, [...liste].sort((a, b) => b.datum.localeCompare(a.datum))]);
}
