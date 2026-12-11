import { PROTOKOLL_ARTEN } from '@c4/shared';

// Pure logic of the archive import script (`db/protokollArchiv-cli.ts`): date, kind and title
// suggestions, the manifest CSV and the validation of its rows. See docs/plans/protokoll-suche.md.

export type DatumQuelle = 'dateiname' | 'text';
export interface DatumTreffer {
  /** `YYYY-MM-DD` */
  datum: string;
  quelle: DatumQuelle;
  /** The matched text (to remove it from the title). */
  treffer: string;
}

const JAHR_MIN = 1950;
const JAHR_MAX = 2100;

/** `YYYY-MM-DD` for a real calendar date in a plausible range, otherwise `undefined`. */
export function gueltigesDatum(jahr: number, monat: number, tag: number): string | undefined {
  if (jahr < JAHR_MIN || jahr > JAHR_MAX) return undefined;
  const d = new Date(Date.UTC(jahr, monat - 1, tag));
  if (d.getUTCFullYear() !== jahr || d.getUTCMonth() !== monat - 1 || d.getUTCDate() !== tag) {
    return undefined;
  }
  return `${jahr}-${String(monat).padStart(2, '0')}-${String(tag).padStart(2, '0')}`;
}

const zweistelligesJahr = (jj: number): number => (jj <= 69 ? 2000 + jj : 1900 + jj);

interface Kandidat {
  datum: string;
  index: number;
  treffer: string;
}

/** All valid dates of one format in `text`, in order of appearance. */
function finde(
  text: string,
  regex: RegExp,
  baue: (m: RegExpExecArray) => string | undefined,
): Kandidat[] {
  const ergebnis: Kandidat[] = [];
  for (const m of text.matchAll(new RegExp(regex.source, 'g'))) {
    const datum = baue(m as RegExpExecArray);
    if (datum) ergebnis.push({ datum, index: m.index, treffer: m[0] });
  }
  return ergebnis;
}

const num = (s: string | undefined): number => Number(s);

// Formats in the priority order of the plan.
const FORMATE: { regex: RegExp; baue: (m: RegExpExecArray) => string | undefined }[] = [
  {
    regex: /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/,
    baue: (m) => gueltigesDatum(num(m[1]), num(m[2]), num(m[3])),
  },
  {
    regex: /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/,
    baue: (m) => gueltigesDatum(num(m[1]), num(m[2]), num(m[3])),
  },
  {
    regex: /(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})(?!\d)/,
    baue: (m) => gueltigesDatum(num(m[3]), num(m[2]), num(m[1])),
  },
  {
    regex: /(?<!\d)(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2})(?!\d)/,
    baue: (m) => gueltigesDatum(zweistelligesJahr(num(m[3])), num(m[2]), num(m[1])),
  },
];

/** The date in the file name: formats `YYYY-MM-DD`, `YYYYMMDD`, `DD.MM.YYYY`, `DD.MM.YY` in this order. */
export function datumAusDateiname(name: string): DatumTreffer | undefined {
  for (const f of FORMATE) {
    const [erster] = finde(name, f.regex, f.baue);
    if (erster) return { datum: erster.datum, quelle: 'dateiname', treffer: erster.treffer };
  }
  return undefined;
}

const SCHLUESSELWORT = /Protokoll|Sitzung|\bvom\b/i;

/**
 * The date in the text of the first page: the first date after "Protokoll", "Sitzung" or "vom",
 * otherwise the first date at all.
 */
export function datumAusText(text: string): DatumTreffer | undefined {
  const alle = FORMATE.flatMap((f) => finde(text, f.regex, f.baue)).sort(
    (a, b) => a.index - b.index,
  );
  if (alle.length === 0) return undefined;
  const wort = SCHLUESSELWORT.exec(text);
  const gewaehlt = (wort && alle.find((k) => k.index >= wort.index)) || alle[0]!;
  return { datum: gewaehlt.datum, quelle: 'text', treffer: gewaehlt.treffer };
}

/** File name first, then the first page. */
export function datumVorschlag(dateiname: string, ersteSeite: string): DatumTreffer | undefined {
  return datumAusDateiname(dateiname) ?? datumAusText(ersteSeite);
}

const MV_MUSTER = /\b(MV|JHV)\b|Mitgliederversammlung|Jahreshauptversammlung/i;
const MV_TEXT_ZEICHEN = 300;

/** `mitgliederversammlung` when MV/JHV/Mitgliederversammlung occurs in the file name or the head of the text. */
export function artVorschlag(
  dateiname: string,
  ersteSeite: string,
): 'sitzung' | 'mitgliederversammlung' {
  // `\b` does not separate "_MV_" (underscore is a word character): treat it as a space.
  const name = dateiname.replace(/_/g, ' ');
  return MV_MUSTER.test(name) || MV_MUSTER.test(ersteSeite.slice(0, MV_TEXT_ZEICHEN))
    ? 'mitgliederversammlung'
    : 'sitzung';
}

const datumDeutsch = (iso: string): string => iso.split('-').reverse().join('.');

/** German label of the kind plus the date (`Sitzung 12.03.2008`); the label alone without a date. */
export function titelVorschlag(
  art: 'sitzung' | 'mitgliederversammlung',
  datum: DatumTreffer | undefined,
): string {
  const name = art === 'mitgliederversammlung' ? 'Mitgliederversammlung' : 'Sitzung';
  return datum ? `${name} ${datumDeutsch(datum.datum)}` : name;
}

// ---------------------------------------------------------------------------------------------
// Manifest CSV
// ---------------------------------------------------------------------------------------------

export const MANIFEST_SPALTEN = [
  'datei',
  'sha256',
  'datum',
  'art',
  'titel',
  'seiten',
  'textzeichen',
  'datum_quelle',
  'hinweis',
] as const;
export type ManifestSpalte = (typeof MANIFEST_SPALTEN)[number];
export type ManifestZeile = Record<ManifestSpalte, string>;

const BOM = '﻿';

const csvFeld = (wert: string): string =>
  /[;"\r\n]/.test(wert) ? `"${wert.replace(/"/g, '""')}"` : wert;

/** `;`-separated, UTF-8 with BOM (Excel), CRLF line ends. */
export function csvSchreiben(zeilen: ManifestZeile[]): string {
  const kopf = MANIFEST_SPALTEN.join(';');
  const rest = zeilen.map((z) => MANIFEST_SPALTEN.map((s) => csvFeld(z[s] ?? '')).join(';'));
  return BOM + [kopf, ...rest].join('\r\n') + '\r\n';
}

/** Splits CSV text into records of fields (quotes, `;` and line breaks inside quoted fields). */
export function csvZerlegen(text: string): string[][] {
  const inhalt = text.startsWith(BOM) ? text.slice(1) : text;
  const records: string[][] = [];
  let record: string[] = [];
  let feld = '';
  let inAnfuehrung = false;
  for (let i = 0; i < inhalt.length; i++) {
    const c = inhalt[i]!;
    if (inAnfuehrung) {
      if (c === '"') {
        if (inhalt[i + 1] === '"') {
          feld += '"';
          i++;
        } else inAnfuehrung = false;
      } else feld += c;
    } else if (c === '"') inAnfuehrung = true;
    else if (c === ';') {
      record.push(feld);
      feld = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && inhalt[i + 1] === '\n') i++;
      record.push(feld);
      records.push(record);
      record = [];
      feld = '';
    } else feld += c;
  }
  if (feld !== '' || record.length > 0) {
    record.push(feld);
    records.push(record);
  }
  // Blank lines (Excel adds them at the end).
  return records.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Parses the manifest; throws with a German message when the header does not fit. */
export function csvLesen(text: string): ManifestZeile[] {
  const [kopf, ...daten] = csvZerlegen(text);
  if (!kopf) throw new Error('Das Manifest ist leer.');
  const fehlend = MANIFEST_SPALTEN.filter((s) => !kopf.map((k) => k.trim()).includes(s));
  if (fehlend.length > 0) throw new Error(`Im Manifest fehlen Spalten: ${fehlend.join(', ')}`);
  const index = new Map(kopf.map((k, i) => [k.trim(), i]));
  return daten.map(
    (r) =>
      Object.fromEntries(
        MANIFEST_SPALTEN.map((s) => [s, (r[index.get(s)!] ?? '').trim()]),
      ) as ManifestZeile,
  );
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

export interface ZeilenFehler {
  /** Line in the CSV file (header = 1). */
  zeile: number;
  meldung: string;
}

const istIsoDatum = (s: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return !!m && gueltigesDatum(num(m[1]), num(m[2]), num(m[3])) === s;
};

/** Checks every row; the import writes nothing as long as this returns errors. */
export function zeilenPruefen(
  zeilen: ManifestZeile[],
  optionen: { ohneText?: boolean } = {},
): ZeilenFehler[] {
  const fehler: ZeilenFehler[] = [];
  const gesehen = new Map<string, number>();
  zeilen.forEach((z, i) => {
    const zeile = i + 2;
    const melde = (meldung: string) => fehler.push({ zeile, meldung });
    if (!z.datei) melde('Datei fehlt.');
    if (!/^[0-9a-f]{64}$/.test(z.sha256)) melde('sha256 ist ungültig.');
    else if (gesehen.has(z.sha256))
      melde(`Doppelt: gleiche sha256 wie Zeile ${gesehen.get(z.sha256)}.`);
    else gesehen.set(z.sha256, zeile);
    if (!z.datum) melde('Datum fehlt.');
    else if (!istIsoDatum(z.datum)) melde(`Datum "${z.datum}" ist ungültig (erwartet JJJJ-MM-TT).`);
    if (!(PROTOKOLL_ARTEN as readonly string[]).includes(z.art)) {
      melde(`Art "${z.art}" ist ungültig (erlaubt: ${PROTOKOLL_ARTEN.join(', ')}).`);
    }
    if (!z.titel) melde('Titel ist leer.');
    if (!/^[1-9]\d*$/.test(z.seiten)) melde(`Seitenzahl "${z.seiten}" ist ungültig.`);
    if (!/^\d+$/.test(z.textzeichen)) melde(`Textzeichen "${z.textzeichen}" ist ungültig.`);
    else if (Number(z.textzeichen) === 0 && !optionen.ohneText) {
      melde('Kein Text (textzeichen = 0); nur mit --ohne-text importierbar.');
    }
  });
  return fehler;
}
