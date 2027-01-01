import type { UstZeitraumDto } from '@c4/shared';

/**
 * No line and no figure at all. A period with lines is not empty, even if its amounts cancel out to zero.
 */
export const istLeererUstZeitraum = (z: UstZeitraumDto): boolean =>
  z.zeilen.length === 0 &&
  z.vorauszahlungCent === 0 &&
  Object.values(z.kennzahlen).every((c) => c === 0) &&
  Object.values(z.erklaerung ?? {}).every((c) => c === 0);

/** Text of Kz 83: a negative Zahllast is a refund. */
export const kz83Text = (kz83Cent: number): string =>
  kz83Cent < 0 ? 'Erstattung' : 'Verbleibende Umsatzsteuer';
