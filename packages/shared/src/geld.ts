/**
 * `310` -> `3,10 €`, `-310` -> `−3,10 €` (U+2212, plain space). Display and message texts only: CSV and
 * input values use `betragCsv` / `centZuEuroText`, which stay ASCII.
 */
export function centAnzeigen(cent: number): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
    .format((cent || 0) / 100)
    .replaceAll(String.fromCharCode(160), ' ')
    .replace('-', '−');
}
