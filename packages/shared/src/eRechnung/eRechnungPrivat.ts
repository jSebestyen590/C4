import type { ERechnung } from './eRechnungTypen';

/** Rounds half away from zero. */
const runde = (x: number): number => (x < 0 ? -Math.round(-x) : Math.round(x));

export interface PrivatanteilSatz {
  /** Basis points */
  satz: number;
  nettoCent: number;
  steuerCent: number;
}

export interface Privatanteil {
  nettoCent: number;
  steuerCent: number;
  /** Gross: net plus tax. */
  bruttoCent: number;
  /** Per tax rate, highest rate first. */
  jeSteuersatz: PrivatanteilSatz[];
}

/**
 * Private part of a mixed e-invoice (Teilübernahme): the net amounts of the given positions (indices into
 * `modell.positionen`) are summed per tax rate and the tax is rounded per rate (`round(netto * satz)`, as
 * `belegBerechnen` does in net mode). Unknown indices are ignored, a position counts once. Document level
 * allowances and charges stay with the club.
 */
export function privatanteilBerechnen(
  modell: ERechnung,
  positionen: readonly number[],
): Privatanteil {
  const summen = new Map<number, number>();
  for (const i of new Set(positionen)) {
    const p = modell.positionen[i];
    if (p) summen.set(p.steuersatz, (summen.get(p.steuersatz) ?? 0) + p.nettoCent);
  }
  const jeSteuersatz = [...summen]
    .sort((a, b) => b[0] - a[0])
    .map(([satz, nettoCent]) => ({
      satz,
      nettoCent,
      steuerCent: runde((nettoCent * satz) / 10000),
    }));
  const nettoCent = jeSteuersatz.reduce((t, x) => t + x.nettoCent, 0);
  const steuerCent = jeSteuersatz.reduce((t, x) => t + x.steuerCent, 0);
  return { nettoCent, steuerCent, bruttoCent: nettoCent + steuerCent, jeSteuersatz };
}
