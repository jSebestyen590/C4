import type { MonitorAnzeigeEintragDto, MonitorModus } from '@c4/shared';

/** Random number source in [0, 1); injectable for tests. */
export type Zufall = () => number;

/** Fisher-Yates shuffle; returns a new array. */
export const mischen = <T>(liste: readonly T[], zufall: Zufall = Math.random): T[] => {
  const kopie = [...liste];
  for (let i = kopie.length - 1; i > 0; i--) {
    const j = Math.floor(zufall() * (i + 1));
    [kopie[i], kopie[j]] = [kopie[j]!, kopie[i]!];
  }
  return kopie;
};

/**
 * The order of one round. `reihenfolge` keeps the order; `zufall` shuffles anew every round and
 * avoids showing the entry that ended the previous round (`letzteId`) first again.
 */
export const rundeBilden = (
  eintraege: readonly MonitorAnzeigeEintragDto[],
  modus: MonitorModus,
  letzteId: string | null,
  zufall: Zufall = Math.random,
): MonitorAnzeigeEintragDto[] => {
  if (modus !== 'zufall') return [...eintraege];
  const runde = mischen(eintraege, zufall);
  if (runde.length > 1 && runde[0]!.id === letzteId) {
    [runde[0], runde[1]] = [runde[1]!, runde[0]!];
  }
  return runde;
};

/** Next position in a round of `laenge` entries; `neueRunde` when the round wrapped around. */
export const naechstePosition = (
  position: number,
  laenge: number,
): { position: number; neueRunde: boolean } =>
  position + 1 >= laenge
    ? { position: 0, neueRunde: true }
    : { position: position + 1, neueRunde: false };

/** Display time of an entry in milliseconds (at least one second). */
export const dauerMs = (eintrag: Pick<MonitorAnzeigeEintragDto, 'dauerS'>): number =>
  Math.max(1, eintrag.dauerS) * 1000;
