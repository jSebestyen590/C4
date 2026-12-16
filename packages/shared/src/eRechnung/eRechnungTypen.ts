import { z } from 'zod';

// Small model of the EN 16931 fields the club uses (BT numbers in comments). Money is whole cents, quantities
// thousandths (1500 = 1,5), tax rates basis points (1900 = 19 %, as in belege.ts). The model is stored as
// JSON on the Beleg draft and sent to the web, so it only holds plain data.

export const E_RECHNUNG_SYNTAX = ['cii', 'ubl'] as const;
export type ERechnungSyntax = (typeof E_RECHNUNG_SYNTAX)[number];

/** Normalised profile: MINIMUM and BASIC-WL carry no line items and are no complete e-invoice. */
export const E_RECHNUNG_PROFILE = [
  'MINIMUM',
  'BASIC-WL',
  'BASIC',
  'EN16931',
  'EXTENDED',
  'XRECHNUNG',
  'UNBEKANNT',
] as const;
export type ERechnungProfil = (typeof E_RECHNUNG_PROFILE)[number];

/** BT-3: 380 Rechnung, 381 Gutschrift, 384 Korrekturrechnung (others are kept as read). */
export const E_RECHNUNG_TYP_GUTSCHRIFT = '381';

const text = z.string().nullable();
const cent = z.number().int().nullable();

export const eRechnungAnschriftSchema = z.object({
  /** BT-35/BT-50 */
  zeile1: text,
  /** BT-36/BT-51 */
  zeile2: text,
  /** BT-38/BT-53 */
  plz: text,
  /** BT-37/BT-52 */
  ort: text,
  /** BT-40/BT-55 */
  land: text,
});

export const eRechnungParteiSchema = z.object({
  /** BT-27 / BT-44 */
  name: text,
  /** BT-31 (Verkäufer) / BT-48 (Käufer): USt-IdNr. */
  ustIdNr: text,
  /** BT-32: Steuernummer des Verkäufers */
  steuernummer: text,
  anschrift: eRechnungAnschriftSchema,
  /** BT-41 / BT-56 */
  kontaktName: text,
  /** BT-42 / BT-57 */
  telefon: text,
  /** BT-43 / BT-58 (or BT-34 / BT-49 as fallback) */
  email: text,
});
export type ERechnungPartei = z.output<typeof eRechnungParteiSchema>;

/** Line level allowance (BG-27) or charge (BG-28), already contained in the line amount. The amount is positive. */
export const eRechnungPositionNachlassSchema = z.object({
  art: z.enum(['nachlass', 'zuschlag']),
  /** BT-136 / BT-141 */
  betragCent: z.number().int(),
  /** BT-139 / BT-144 */
  grund: text,
});
export type ERechnungPositionNachlass = z.output<typeof eRechnungPositionNachlassSchema>;

export const eRechnungPositionSchema = z.object({
  /** BT-126 */
  nummer: text,
  /** BT-153 */
  text: z.string(),
  /** BT-154 */
  beschreibung: text,
  /** BT-155 */
  artikelnummer: text,
  /** BT-157 */
  gtin: text,
  /** BT-129, thousandths */
  mengeMilli: z.number().int(),
  /** BT-130 (UN/ECE rec. 20 code) */
  einheit: text,
  /** BT-146 rounded to cent; the exact amount is `nettoCent` */
  nettopreisCent: z.number().int(),
  /** BT-148 gross price per unit, rounded to cent; null if not given */
  bruttopreisCent: z.number().int().nullable().default(null),
  /** BT-147 price discount per unit, rounded to cent; null if not given */
  preisrabattCent: z.number().int().nullable().default(null),
  /** BG-27 / BG-28, included in `nettoCent` */
  nachlaesse: z.array(eRechnungPositionNachlassSchema).default([]),
  /** BT-131 */
  nettoCent: z.number().int(),
  /** BT-151 (S, Z, E, ...) */
  steuerKategorie: text,
  /** BT-152, basis points */
  steuersatz: z.number().int(),
});
export type ERechnungPosition = z.output<typeof eRechnungPositionSchema>;

/** Document level allowance (BG-20) or charge (BG-21). The amount is positive; `art` tells the direction. */
export const eRechnungNachlassSchema = z.object({
  art: z.enum(['nachlass', 'zuschlag']),
  /** BT-92 / BT-99 */
  betragCent: z.number().int(),
  /** BT-97 / BT-104 */
  grund: text,
  /** BT-95 / BT-102 */
  steuerKategorie: text,
  /** BT-96 / BT-103, basis points */
  steuersatz: z.number().int(),
});
export type ERechnungNachlass = z.output<typeof eRechnungNachlassSchema>;

/** Tax breakdown (BG-23). */
export const eRechnungSteuerSchema = z.object({
  /** BT-118 */
  kategorie: text,
  /** BT-119, basis points */
  steuersatz: z.number().int(),
  /** BT-116 */
  grundlageCent: z.number().int(),
  /** BT-117 */
  steuerCent: z.number().int(),
  /** BT-120 */
  befreiungsgrund: text,
});
export type ERechnungSteuer = z.output<typeof eRechnungSteuerSchema>;

export const eRechnungSummenSchema = z.object({
  /** BT-106 */
  positionenNettoCent: cent,
  /** BT-107 */
  nachlaesseCent: cent,
  /** BT-108 */
  zuschlaegeCent: cent,
  /** BT-109 */
  nettoCent: cent,
  /** BT-110 */
  steuerCent: cent,
  /** BT-112 */
  bruttoCent: cent,
  /** BT-113 */
  anzahlungCent: cent,
  /** BT-114 */
  rundungCent: cent,
  /** BT-115 */
  zahlbetragCent: cent,
});
export type ERechnungSummen = z.output<typeof eRechnungSummenSchema>;

export const eRechnungZahlungSchema = z.object({
  /** BT-81 (UNTDID 4461) */
  mittelCode: text,
  /** BT-84 */
  iban: text,
  /** BT-86 */
  bic: text,
  /** BT-85 */
  kontoinhaber: text,
  /** BT-83 */
  verwendungszweck: text,
});
export type ERechnungZahlung = z.output<typeof eRechnungZahlungSchema>;

/** Reference to a preceding invoice (BG-3: BT-25 number, BT-26 date). */
export const eRechnungBezugSchema = z.object({
  nummer: z.string(),
  /** `YYYY-MM-DD` */
  datum: text,
});
export type ERechnungBezug = z.output<typeof eRechnungBezugSchema>;

export const eRechnungSchema = z.object({
  syntax: z.enum(E_RECHNUNG_SYNTAX),
  profil: z.enum(E_RECHNUNG_PROFILE),
  /** Raw guideline id (BT-24) */
  profilId: text,
  /** BT-1 */
  nummer: text,
  /** BT-2, `YYYY-MM-DD` */
  datum: text,
  /** BT-3 */
  typ: text,
  /** BT-5 */
  waehrung: text,
  /** BT-72, `YYYY-MM-DD` */
  leistungsdatum: text,
  /** BT-73 */
  leistungVon: text,
  /** BT-74 */
  leistungBis: text,
  /** BT-9, `YYYY-MM-DD` */
  faelligkeit: text,
  /** BT-20 */
  zahlungsbedingungen: text,
  /** BT-10: Käuferreferenz (Leitweg-ID) */
  kaeuferReferenz: text,
  /** BT-13 */
  bestellnummer: text,
  /** BG-3: preceding invoices (Storno/Korrektur/Gutschrift); empty if none */
  bezuege: z.array(eRechnungBezugSchema).default([]),
  verkaeufer: eRechnungParteiSchema,
  kaeufer: eRechnungParteiSchema,
  zahlung: z.array(eRechnungZahlungSchema),
  positionen: z.array(eRechnungPositionSchema),
  nachlaesse: z.array(eRechnungNachlassSchema),
  steuern: z.array(eRechnungSteuerSchema),
  summen: eRechnungSummenSchema,
  /** BT-22 */
  freitexte: z.array(z.string()),
});
export type ERechnung = z.output<typeof eRechnungSchema>;

export type ERechnungPruefStufe = 'warnung' | 'formatfehler';

/** One finding. `code` is `C4-...` for the own checks; Schematron findings will carry their rule id. */
export interface ERechnungMeldung {
  code?: string;
  text: string;
  stufe: ERechnungPruefStufe;
  quelle?: 'c4' | 'schematron';
}

export interface ERechnungPruefung {
  /** `ok` = no findings; the worst finding decides otherwise. */
  stufe: 'ok' | ERechnungPruefStufe;
  meldungen: ERechnungMeldung[];
}

export type ERechnungLesenErgebnis =
  | { ok: true; modell: ERechnung; profil: ERechnungProfil; syntax: ERechnungSyntax }
  | { ok: false; fehler: string };

/** Names under which the XML is embedded in a ZUGFeRD/Factur-X/XRechnung PDF (lowercase compare). */
export const E_RECHNUNG_PDF_ANHANGSNAMEN = [
  'factur-x.xml',
  'zugferd-invoice.xml',
  'xrechnung.xml',
  'ZUGFeRD-invoice.xml',
] as const;

/** Whether `name` is a known e-invoice attachment name (case-insensitive). */
export const istERechnungAnhangsname = (name: string): boolean =>
  E_RECHNUNG_PDF_ANHANGSNAMEN.some((n) => n.toLowerCase() === name.toLowerCase());
