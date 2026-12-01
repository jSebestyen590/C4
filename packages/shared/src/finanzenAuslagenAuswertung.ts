import { datumBerlin } from './kalender';
import type { FinanzMitgliedDto } from './finanzen';
import {
  zeitraeumeZwischen,
  zeitraumSchluessel,
  type AuswertungIntervall,
  type AuswertungZeitraumDto,
} from './finanzenAuswertungen';

// Auswertung der Auslagen (docs/finanzen.md „Auswertungen“, Tab „Auslagen“): who laid out how much,
// what is reimbursed or open and how fast we reimburse. The API store delivers one raw row per
// Auslage-Beleg (cancelled Belege and cancelled Erstattungen already left out), all calculation is
// done here. A Beleg falls into the range and interval by its Belegdatum; the state is today's.

/** One Auslage-Beleg (Zahlweg `auslage`, not cancelled, sum <> 0) with its Erstattung, if any. */
export interface AuslageAuswertungRoh {
  belegId: string;
  nummer: string;
  mitgliedId: string;
  /** `YYYY-MM-DD` */
  belegdatum: string;
  /** ISO timestamp; only set for Belege submitted by a member. */
  eingereichtAm: string | null;
  summeCent: number;
  erstattung: { id: string; datum: string; zahlweg: 'bar' | 'bank' } | null;
}

export interface VerzoegerungKennzahlen {
  anzahl: number;
  /** One decimal place. */
  durchschnitt: number;
  median: number;
  maximum: number;
}

export interface AeltesteOffeneAuslage {
  belegdatum: string;
  tage: number;
}

export interface AuslagenKennzahlen {
  anzahl: number;
  summeCent: number;
  erstattetCent: number;
  erstattetBarCent: number;
  erstattetBankCent: number;
  offenCent: number;
  offenAnzahl: number;
  /** Days Belegdatum -> Erstattung over the reimbursed Belege. */
  verzoegerungBeleg: VerzoegerungKennzahlen | null;
  /** Days Einreichung -> Erstattung over the reimbursed Belege that were submitted. */
  verzoegerungEinreichung: VerzoegerungKennzahlen | null;
  aeltesteOffen: AeltesteOffeneAuslage | null;
}

export interface AuslageAuswertungMitgliedZahlen extends AuslagenKennzahlen {
  mitgliedId: string;
}

/** Row per member; the API adds the display data (null if the member has no profile any more). */
export interface AuslageAuswertungMitgliedDto extends AuslageAuswertungMitgliedZahlen {
  mitglied: FinanzMitgliedDto | null;
}

export interface AuslageVerlaufDto extends AuswertungZeitraumDto {
  erstattetCent: number;
  offenCent: number;
  anzahl: number;
  verzoegerungBelegDurchschnitt: number | null;
}

export interface AuslageAuswertungBelegDto {
  belegId: string;
  nummer: string;
  mitgliedId: string;
  belegdatum: string;
  /** `YYYY-MM-DD` (Berlin) */
  eingereichtAm: string | null;
  summeCent: number;
  erstattetAm: string | null;
  erstattungZahlweg: 'bar' | 'bank' | null;
  tageBeleg: number | null;
  tageEinreichung: number | null;
  /** Days from Belegdatum until today; only for open Belege. */
  offenSeitTagen: number | null;
}

interface AuslagenAuswertungBasis {
  von: string;
  bis: string;
  intervall: AuswertungIntervall;
  gesamt: AuslagenKennzahlen;
  verlauf: AuslageVerlaufDto[];
  belege: AuslageAuswertungBelegDto[];
}

/** Result of `auslagenAuswertung` before the API adds the members. */
export interface AuslagenAuswertungBerechnet extends AuslagenAuswertungBasis {
  mitglieder: AuslageAuswertungMitgliedZahlen[];
}

/** `GET /api/finanzen/auswertungen/auslagen`. */
export interface AuslagenAuswertungDto extends AuslagenAuswertungBasis {
  mitglieder: AuslageAuswertungMitgliedDto[];
}

/** `GET /api/finanzen/einreichungen/auslagen`: small overview of the own Auslagen. */
export interface MeineAuslagenDto {
  offenCent: number;
  offenAnzahl: number;
  aeltesteOffen: AeltesteOffeneAuslage | null;
  jahr: {
    jahr: number;
    summeCent: number;
    erstattetCent: number;
    /** Average days Einreichung -> Erstattung; null without a submitted, reimbursed Beleg. */
    verzoegerungEinreichung: number | null;
    /** Average days Belegdatum -> Erstattung; null without a reimbursed Beleg. */
    verzoegerungBeleg: number | null;
  };
}

const MS_TAG = 86_400_000;
const rund1 = (n: number): number => Math.round(n * 10) / 10;

/** Whole days from `von` to `bis` (both `YYYY-MM-DD`). */
const tage = (von: string, bis: string): number =>
  Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / MS_TAG);

/** Average (1 decimal), median and maximum of days; null without values. */
export function verzoegerungKennzahlen(tageListe: number[]): VerzoegerungKennzahlen | null {
  if (tageListe.length === 0) return null;
  const sortiert = [...tageListe].sort((a, b) => a - b);
  const n = sortiert.length;
  const mitte = Math.floor(n / 2);
  const median = n % 2 === 1 ? sortiert[mitte]! : (sortiert[mitte - 1]! + sortiert[mitte]!) / 2;
  return {
    anzahl: n,
    durchschnitt: rund1(sortiert.reduce((s, t) => s + t, 0) / n),
    median,
    maximum: sortiert[n - 1]!,
  };
}

const berechneKennzahlen = (belege: AuslageAuswertungBelegDto[]): AuslagenKennzahlen => {
  let summeCent = 0;
  let erstattetCent = 0;
  let erstattetBarCent = 0;
  let erstattetBankCent = 0;
  let offenCent = 0;
  let offenAnzahl = 0;
  let aeltesteOffen: AeltesteOffeneAuslage | null = null;
  const beleg: number[] = [];
  const einreichung: number[] = [];
  for (const b of belege) {
    summeCent += b.summeCent;
    if (b.erstattetAm !== null) {
      erstattetCent += b.summeCent;
      if (b.erstattungZahlweg === 'bar') erstattetBarCent += b.summeCent;
      else erstattetBankCent += b.summeCent;
      if (b.tageBeleg !== null) beleg.push(b.tageBeleg);
      if (b.tageEinreichung !== null) einreichung.push(b.tageEinreichung);
    } else {
      offenCent += b.summeCent;
      offenAnzahl += 1;
      if (!aeltesteOffen || b.belegdatum < aeltesteOffen.belegdatum)
        aeltesteOffen = { belegdatum: b.belegdatum, tage: b.offenSeitTagen ?? 0 };
    }
  }
  return {
    anzahl: belege.length,
    summeCent,
    erstattetCent,
    erstattetBarCent,
    erstattetBankCent,
    offenCent,
    offenAnzahl,
    verzoegerungBeleg: verzoegerungKennzahlen(beleg),
    verzoegerungEinreichung: verzoegerungKennzahlen(einreichung),
    aeltesteOffen,
  };
};

const belegZeile = (r: AuslageAuswertungRoh, heute: string): AuslageAuswertungBelegDto => {
  const eingereicht = r.eingereichtAm ? datumBerlin(r.eingereichtAm) : null;
  const erstattetAm = r.erstattung?.datum ?? null;
  return {
    belegId: r.belegId,
    nummer: r.nummer,
    mitgliedId: r.mitgliedId,
    belegdatum: r.belegdatum,
    eingereichtAm: eingereicht,
    summeCent: r.summeCent,
    erstattetAm,
    erstattungZahlweg: r.erstattung?.zahlweg ?? null,
    tageBeleg: erstattetAm ? tage(r.belegdatum, erstattetAm) : null,
    tageEinreichung: erstattetAm && eingereicht ? tage(eingereicht, erstattetAm) : null,
    offenSeitTagen: erstattetAm ? null : tage(r.belegdatum, heute),
  };
};

/** Evaluation of the Auslagen with a Belegdatum in `von..bis`; `heute` is today (Berlin, `YYYY-MM-DD`). */
export function auslagenAuswertung(
  roh: AuslageAuswertungRoh[],
  von: string,
  bis: string,
  intervall: AuswertungIntervall,
  heute: string,
): AuslagenAuswertungBerechnet {
  const belege = roh
    .filter((r) => r.summeCent !== 0 && r.belegdatum >= von && r.belegdatum <= bis)
    .map((r) => belegZeile(r, heute))
    .sort((a, b) => a.belegdatum.localeCompare(b.belegdatum) || a.nummer.localeCompare(b.nummer));

  const jeMitglied = new Map<string, AuslageAuswertungBelegDto[]>();
  for (const b of belege)
    jeMitglied.set(b.mitgliedId, [...(jeMitglied.get(b.mitgliedId) ?? []), b]);
  const mitglieder = [...jeMitglied.entries()]
    .map(([mitgliedId, liste]) => ({ mitgliedId, ...berechneKennzahlen(liste) }))
    .sort((a, b) => b.summeCent - a.summeCent || a.mitgliedId.localeCompare(b.mitgliedId));

  const jePeriode = new Map<string, AuslageAuswertungBelegDto[]>();
  for (const b of belege) {
    const key = zeitraumSchluessel(b.belegdatum, intervall);
    jePeriode.set(key, [...(jePeriode.get(key) ?? []), b]);
  }
  const verlauf = zeitraeumeZwischen(von, bis, intervall).map((z): AuslageVerlaufDto => {
    const k = berechneKennzahlen(jePeriode.get(z.schluessel) ?? []);
    return {
      ...z,
      erstattetCent: k.erstattetCent,
      offenCent: k.offenCent,
      anzahl: k.anzahl,
      verzoegerungBelegDurchschnitt: k.verzoegerungBeleg?.durchschnitt ?? null,
    };
  });

  return { von, bis, intervall, mitglieder, gesamt: berechneKennzahlen(belege), verlauf, belege };
}

/** Overview of one member's Auslagen (all Belege, current year by Belegdatum); null if there never was one. */
export function meineAuslagen(roh: AuslageAuswertungRoh[], heute: string): MeineAuslagenDto | null {
  const alle = roh.filter((r) => r.summeCent !== 0).map((r) => belegZeile(r, heute));
  if (alle.length === 0) return null;
  const jahr = Number(heute.slice(0, 4));
  const gesamt = berechneKennzahlen(alle);
  const imJahr = berechneKennzahlen(alle.filter((b) => b.belegdatum.startsWith(`${jahr}-`)));
  return {
    offenCent: gesamt.offenCent,
    offenAnzahl: gesamt.offenAnzahl,
    aeltesteOffen: gesamt.aeltesteOffen,
    jahr: {
      jahr,
      summeCent: imJahr.summeCent,
      erstattetCent: imJahr.erstattetCent,
      verzoegerungEinreichung: imJahr.verzoegerungEinreichung?.durchschnitt ?? null,
      verzoegerungBeleg: imJahr.verzoegerungBeleg?.durchschnitt ?? null,
    },
  };
}
