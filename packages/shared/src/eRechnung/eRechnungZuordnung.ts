import { z } from 'zod';
import type { ERechnungPosition } from './eRechnungTypen';

export const POSITIONS_SCHLUESSEL_ARTEN = ['artikelnummer', 'gtin', 'text'] as const;
export type PositionsSchluesselArt = (typeof POSITIONS_SCHLUESSEL_ARTEN)[number];

export interface PositionsSchluessel {
  schluesselArt: PositionsSchluesselArt;
  schluessel: string;
}

/**
 * Mapping of an e-invoice position to a Ware or to an Artikel with Kategorie, as the Rechnungssteller
 * prefill uses it (names resolved server side). `faktorMilli` = Gebinde per invoice unit in thousandths.
 */
export const positionsZuordnungSchema = z.discriminatedUnion('ziel', [
  z.object({
    schluesselArt: z.enum(POSITIONS_SCHLUESSEL_ARTEN),
    schluessel: z.string(),
    ziel: z.literal('ware'),
    wareId: z.string(),
    gebindeId: z.string(),
    faktorMilli: z.number().int().min(1),
    /** Suggested Kategorie of the Ware (null: the user picks). */
    kategorieId: z.string().nullable(),
  }),
  z.object({
    schluesselArt: z.enum(POSITIONS_SCHLUESSEL_ARTEN),
    schluessel: z.string(),
    ziel: z.literal('kategorie'),
    /** Name of the Artikel (`fin_artikel`). */
    artikel: z.string(),
    kategorieId: z.string(),
  }),
]);
export type PositionsZuordnung = z.output<typeof positionsZuordnungSchema>;

const textNorm = (t: string): string => t.trim().toLowerCase().replace(/\s+/g, ' ');

/** All keys of a position in priority order: Artikelnummer (BT-155), GTIN (BT-157), normalised text. */
export function positionsSchluesselKandidaten(
  p: Pick<ERechnungPosition, 'artikelnummer' | 'gtin' | 'text'>,
): PositionsSchluessel[] {
  const liste: PositionsSchluessel[] = [];
  const nr = p.artikelnummer?.trim();
  if (nr) liste.push({ schluesselArt: 'artikelnummer', schluessel: nr });
  const gtin = p.gtin?.trim();
  if (gtin) liste.push({ schluesselArt: 'gtin', schluessel: gtin });
  const text = textNorm(p.text ?? '');
  if (text) liste.push({ schluesselArt: 'text', schluessel: text });
  return liste;
}

/** The key a mapping of this position is stored under (the first candidate); null without any. */
export function positionsSchluessel(
  p: Pick<ERechnungPosition, 'artikelnummer' | 'gtin' | 'text'>,
): PositionsSchluessel | null {
  return positionsSchluesselKandidaten(p)[0] ?? null;
}

/** The mapping of the first candidate key that has one. */
export function zuordnungFinden<Z extends Pick<PositionsZuordnung, 'schluesselArt' | 'schluessel'>>(
  zuordnungen: readonly Z[],
  p: Pick<ERechnungPosition, 'artikelnummer' | 'gtin' | 'text'>,
): Z | null {
  for (const k of positionsSchluesselKandidaten(p)) {
    const z = zuordnungen.find(
      (x) => x.schluesselArt === k.schluesselArt && x.schluessel === k.schluessel,
    );
    if (z) return z;
  }
  return null;
}

/** Gebinde per invoice unit in thousandths from the booked count and the invoice quantity; null if not derivable. */
export function faktorMilliAus(anzahlMilli: number, mengeMilli: number): number | null {
  if (mengeMilli === 0) return null;
  const f = Math.round((Math.abs(anzahlMilli) * 1000) / Math.abs(mengeMilli));
  return f > 0 ? f : null;
}
