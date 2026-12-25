import type { Gebinde } from '@c4/shared';
import type { Datensatz } from './csv';

export const BEREICHE = [
  'rechnungssteller',
  'rechnungsempfaenger',
  'warengruppen',
  'gebinde',
  'artikel',
  'buch',
] as const;
export type Bereich = (typeof BEREICHE)[number];

const GEMEINSAM = ['nutzung_anzahl', 'letzte_verwendung', 'entscheidung', 'hinweis'] as const;

/** Columns of each CSV, in order. */
export const SPALTEN: Record<Bereich, readonly string[]> = {
  rechnungssteller: ['access_id', 'name', ...GEMEINSAM],
  rechnungsempfaenger: [
    'access_id',
    'name',
    'strasse',
    'plz',
    'ort',
    'land',
    'email',
    'ust_id',
    'kaeuferreferenz',
    ...GEMEINSAM,
  ],
  warengruppen: ['access_id', 'name', 'kategorie', ...GEMEINSAM],
  gebinde: [
    'access_id',
    'access_kolli',
    'access_volumen',
    'access_einheit',
    'access_pfand',
    'menge',
    'einheit',
    'verpackungseinheit',
    'pfand_cent',
    'unter_access_id',
    'unter_anzahl',
    ...GEMEINSAM,
  ],
  artikel: [
    'access_id',
    'name',
    'warengruppe_access_id',
    'gebinde_access_id',
    'steuersatz_art',
    'mhd_art',
    ...GEMEINSAM,
  ],
  buch: [
    'access_id',
    'nummer',
    'access_name',
    'mail',
    'mitglied_sub',
    'username',
    'extern_name',
    'saldo_cent',
    ...GEMEINSAM,
  ],
};

export const DATEINAMEN: Record<Bereich, string> = {
  rechnungssteller: 'rechnungssteller.csv',
  rechnungsempfaenger: 'rechnungsempfaenger.csv',
  warengruppen: 'warengruppen.csv',
  gebinde: 'gebinde.csv',
  artikel: 'artikel.csv',
  buch: 'buch.csv',
};

export const SALDENLISTE_SPALTEN = [
  'nummer',
  'name',
  'seite_id',
  'anfangsbestand_cent',
  'summe_cent',
  'saldo_cent',
  'anzahl_abrechnungen',
  'letzte_abrechnung',
  'entscheidung',
  'hinweis',
] as const;

/** The rows of one CSV, keyed by area. */
export type CsvDaten = Record<Bereich, Datensatz[]>;

/** Raw Access tables (rows with the Access column names). */
export interface AccessDaten {
  rechnungssteller: Datensatz[];
  belege: Datensatz[];
  empfaenger: Datensatz[];
  rechnungen: Datensatz[];
  warengruppen: Datensatz[];
  gebinde: Datensatz[];
  artikel: Datensatz[];
  belegPosten: Datensatz[];
  rePosten: Datensatz[];
  mitglieder: Datensatz[];
  buch: Datensatz[];
  abrechnungen: Datensatz[];
}

export const ACCESS_TABELLEN: Record<keyof AccessDaten, string> = {
  rechnungssteller: 'tbl_03_Rechnungssteller',
  belege: 'tbl_03_Belege',
  empfaenger: 'tbl_03_C4_RE_Empfaenger',
  rechnungen: 'tbl_03_C4_Rechnungen',
  warengruppen: 'tbl_01_Warengruppen',
  gebinde: 'tbl_01_Gebinde',
  artikel: 'tbl_01_Artikel',
  belegPosten: 'tbl_03_Beleg_Posten',
  rePosten: 'tbl_03_C4_RE_Posten',
  mitglieder: 'tbl_02_Mitglieder',
  buch: 'tbl_04_Buch',
  abrechnungen: 'tbl_04_Buch_Abrechnungen',
};

export interface AppSeite {
  id: string;
  nummer: number;
  mitgliedSub: string | null;
  externName: string | null;
}

/** What the target environment already holds (read only). */
export interface AppDaten {
  rechnungssteller: { id: string; name: string }[];
  empfaenger: { id: string; name: string }[];
  warengruppen: { id: string; name: string }[];
  gebinde: Gebinde[];
  waren: { id: string; name: string }[];
  /** Active Aufwand Konten (Kategorien). */
  aufwandKonten: { id: string; name: string }[];
  /** Active Buch pages. */
  seiten: AppSeite[];
  /** Cognito accounts. */
  konten: { sub: string; username: string | null; email: string | null }[];
  /** Members from the profile table. */
  mitglieder: { sub: string; vorname: string; nachname: string }[];
}

/** `{ bereich: { accessId: appId } }` */
export type Zuordnung = Partial<Record<Bereich, Record<string, string>>>;

export const NUTZUNG_AB = '2024-01-01';

export type Entscheidung =
  { art: 'uebernehmen' } | { art: 'nicht' } | { art: 'zusammen'; ziel: string };

export function entscheidungLesen(s: string | undefined): Entscheidung | null {
  const t = (s ?? '').trim();
  if (t === 'uebernehmen' || t === 'nicht') return { art: t };
  const m = /^zusammen:(.+)$/.exec(t);
  return m ? { art: 'zusammen', ziel: m[1]!.trim() } : null;
}
