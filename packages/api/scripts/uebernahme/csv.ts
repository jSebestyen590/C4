/** Minimal RFC-4180 CSV reader and an Excel-friendly writer (no dependency). */

/** Parses CSV text into rows of cells. Handles quotes, delimiters and line breaks inside quotes, BOM. */
export function csvParsen(text: string, trenner = ','): string[][] {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let zelle = '';
  let inQuotes = false;
  let zelleBegonnen = false;
  const zelleEnde = () => {
    zeile.push(zelle);
    zelle = '';
    zelleBegonnen = false;
  };
  const zeileEnde = () => {
    zelleEnde();
    zeilen.push(zeile);
    zeile = [];
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          zelle += '"';
          i++;
        } else inQuotes = false;
      } else zelle += c;
    } else if (c === '"') {
      inQuotes = true;
      zelleBegonnen = true;
    } else if (c === trenner) zelleEnde();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      zeileEnde();
    } else {
      zelle += c;
      zelleBegonnen = true;
    }
  }
  if (zelleBegonnen || zelle !== '' || zeile.length > 0) zeileEnde();
  return zeilen;
}

export type Datensatz = Record<string, string>;

/** First row is the header; blank lines are skipped. */
export function csvAlsDatensaetze(text: string, trenner = ','): Datensatz[] {
  const [kopf, ...rest] = csvParsen(text, trenner);
  if (!kopf) return [];
  return rest
    .filter((z) => z.some((c) => c !== ''))
    .map((z) => Object.fromEntries(kopf.map((k, i) => [k.trim(), z[i] ?? ''])));
}

function zelleSchreiben(wert: string, trenner: string): string {
  const noetig =
    wert.includes(trenner) ||
    wert.includes('"') ||
    wert.includes('\n') ||
    wert.includes('\r') ||
    wert !== wert.trim();
  return noetig ? `"${wert.replaceAll('"', '""')}"` : wert;
}

/** UTF-8 with BOM, `;` as delimiter, CRLF: opens correctly in Excel and Numbers. */
export function csvSchreiben(
  spalten: readonly string[],
  zeilen: Datensatz[],
  trenner = ';',
): string {
  const kopf = spalten.map((s) => zelleSchreiben(s, trenner)).join(trenner);
  const rest = zeilen.map((z) =>
    spalten.map((s) => zelleSchreiben(z[s] ?? '', trenner)).join(trenner),
  );
  return '﻿' + [kopf, ...rest].join('\r\n') + '\r\n';
}
