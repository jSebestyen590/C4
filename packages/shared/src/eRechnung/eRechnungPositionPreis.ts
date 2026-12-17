import { formatEuro } from '../finanzen';
import type { ERechnungPosition } from './eRechnungTypen';

/** Effective unit price of a line with discounts, and how it comes about. */
export interface PositionPreis {
  /** Line amount / quantity, rounded to cent (the line amount itself stays exact). */
  effektivCent: number;
  /** E.g. "= 11,69 € − 3,30 € Mengenrabatt". */
  herleitung: string;
}

const geteilt = (betragCent: number, mengeMilli: number): number =>
  Math.round((betragCent * 1000) / mengeMilli);

/**
 * For a line with line allowances/charges (BG-27/28) or a price discount (BT-147): the effective unit price
 * (`nettoCent` / quantity) and the derivation from the price before the discounts. Null for lines without
 * any of these (and for lines without a quantity), they keep showing the plain net price.
 * `vorzeichen` -1 shows all amounts from the club's view (Gutschrift): the same derivation with flipped signs.
 */
export function positionPreis(p: ERechnungPosition, vorzeichen: 1 | -1 = 1): PositionPreis | null {
  const preisrabatt = p.preisrabattCent ?? 0;
  if (p.mengeMilli <= 0 || (p.nachlaesse.length === 0 && preisrabatt === 0)) return null;
  const start =
    preisrabatt !== 0 ? (p.bruttopreisCent ?? p.nettopreisCent + preisrabatt) : p.nettopreisCent;
  const term = (cent: number, name: string) =>
    cent < 0 ? ` − ${formatEuro(-cent)} ${name}` : ` + ${formatEuro(cent)} ${name}`;
  let herleitung = `= ${formatEuro(vorzeichen * start)}`;
  if (preisrabatt !== 0) herleitung += term(vorzeichen * -preisrabatt, 'Rabatt');
  for (const n of p.nachlaesse) {
    const je = geteilt(n.betragCent, p.mengeMilli);
    herleitung +=
      n.art === 'nachlass'
        ? term(vorzeichen * -je, n.grund ?? 'Rabatt')
        : term(vorzeichen * je, n.grund ?? 'Zuschlag');
  }
  return { effektivCent: vorzeichen * geteilt(p.nettoCent, p.mengeMilli), herleitung };
}
