import { dateiHerunterladen } from './dateiHerunterladen';

/**
 * Offers a CSV text as a download: `c4-<auswertung>-<zeitraum>.csv`. The text comes from `csvText`
 * in `@c4/shared` (UTF-8 BOM, `;`, CRLF).
 */
export function csvHerunterladen(auswertung: string, zeitraum: string, text: string): void {
  dateiHerunterladen(
    new Blob([text], { type: 'text/csv;charset=utf-8' }),
    `c4-${auswertung}-${zeitraum}.csv`,
  );
}
