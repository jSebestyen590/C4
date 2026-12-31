import { z } from 'zod';
import type { Anrede } from './anrede';
import { beschreibung, eindeutig, idSchema, name } from './bausteine';
import { monateVerschieben } from './datum';
import { archivVersionenVerschieden, type ArchivObjekt } from './finanzen';
import { GENESIS_HASH, kanonischJson, sha256Hex } from './kette';
import { datumSchema } from './schemas';
import type { MitgliedStatus } from './status';

// Schulungen: trainings with a validity in months, Posten responsible for them, and an append-only
// hash chain of Abschluss / Nachtrag / Bestaetigung / Ablehnung entries (see docs/schulungen.md).
// Pure functions only: this module also runs in the browser.

export const GUELTIGKEIT_MONATE_MAX = 120;
/** A Schulung counts as "expiring" when it ends within this many months. */
export const FAELLIGKEIT_WARN_MONATE = 2;
/** Default of "invite those whose validity ends within ... months". */
export const EINLADEN_MONATE_STANDARD = 4;

// ----- Input schemas

export const schulungEingabeSchema = z.object({
  name: name('einen Namen'),
  beschreibung,
  gueltigkeitMonate: z
    .number('Bitte gib die Gültigkeit in Monaten an.')
    .int('Bitte gib eine ganze Zahl an.')
    .min(1, 'Die Gültigkeit beträgt mindestens 1 Monat.')
    .max(GUELTIGKEIT_MONATE_MAX, 'Die Gültigkeit beträgt höchstens 120 Monate.'),
});
export type SchulungEingabe = z.infer<typeof schulungEingabeSchema>;

export const zustaendigkeitEingabeSchema = z
  .object({
    postenId: idSchema('Bitte wähle einen Posten.'),
    startDatum: datumSchema,
    /** Inclusive; null = open end. */
    endDatum: datumSchema.nullable(),
  })
  .refine((v) => v.endDatum === null || v.endDatum >= v.startDatum, {
    path: ['endDatum'],
    message: 'Das Ende darf nicht vor dem Beginn liegen.',
  });
export type ZustaendigkeitEingabe = z.infer<typeof zustaendigkeitEingabeSchema>;

/** Abschluss and Nachtrag of a Termin: the participants (subs). */
export const schulungAbschlussSchema = z.object({
  teilnehmende: z
    .array(idSchema('Ungültiges Mitglied.'))
    .min(1, 'Bitte wähle mindestens eine Person aus.')
    .max(500, 'Zu viele Personen.')
    .refine((a) => eindeutig(a), { message: 'Doppelte Einträge.' }),
});
export type SchulungAbschlussEingabe = z.infer<typeof schulungAbschlussSchema>;

export const schulungAntwortSchema = z.object({ teilgenommen: z.boolean() });
export type SchulungAntwortEingabe = z.infer<typeof schulungAntwortSchema>;

// ----- DTOs

/** A member with the display data of `StatusName`. */
export interface SchulungMitgliedDto {
  sub: string;
  username: string | null;
  vorname: string;
  nachname: string;
  status: MitgliedStatus;
  anrede: Anrede;
}

export type FaelligkeitZustand = 'nie' | 'abgelaufen' | 'laeuft_ab' | 'gueltig';

export interface FaelligkeitDto {
  mitglied: SchulungMitgliedDto;
  zustand: FaelligkeitZustand;
  /** Latest `gueltig_bis` of the confirmed Nachweise; null = never. */
  gueltigBis: string | null;
  /** Number of Termine the member is listed on but has not answered yet. */
  offen: number;
}

export interface SchulungDto {
  id: string;
  name: string;
  beschreibung: string | null;
  gueltigkeitMonate: number;
  archiviert: boolean;
  /** Posten responsible today; null = nobody. */
  zustaendigerPosten: { id: string; name: string } | null;
  /** The caller may manage this Schulung (`schulungen:verwalten` or responsible). */
  darfVerwalten: boolean;
  /** Counts of active members per state; only where `darfVerwalten`, else null. */
  faellig: { nie: number; abgelaufen: number; laeuftAb: number; offen: number } | null;
}

export interface SchulungZustaendigkeitDto {
  id: string;
  postenId: string;
  postenName: string;
  startDatum: string;
  endDatum: string | null;
}

export interface SchulungTerminDto {
  id: string;
  eventId: string;
  /** Calendar day of the event start (Europe/Berlin). */
  datum: string;
  titel: string;
  abgesagt: boolean;
  abgeschlossen: boolean;
  einladenMonate: number;
  /** Answers of the participants; null where the caller may not see them. */
  bestaetigt: number | null;
  abgelehnt: number | null;
  offen: number | null;
}

/** A Terminfindung (poll) of a Schulung that has no event yet. */
export interface SchulungTerminfindungDto {
  umfrageId: string;
  titel: string;
  endetAm: string;
  /** Ended (by hand or by date); the event can be created now. */
  beendet: boolean;
  /** The event created from the poll; always null here (only polls without a living event are listed). */
  eventId: string | null;
}

export interface SchulungDetailDto extends SchulungDto {
  zustaendigkeiten: SchulungZustaendigkeitDto[];
  termine: SchulungTerminDto[];
  /** Polls finding the date of a Termin, still without an event; empty without `darfVerwalten`. */
  terminfindungen: SchulungTerminfindungDto[];
  /** Sorted with `sortiereFaelligkeiten`; null where the caller may not see them. */
  faelligkeiten: FaelligkeitDto[] | null;
}

export interface MeineOffeneBestaetigungDto {
  terminId: string;
  eventId: string;
  schulungId: string;
  schulungName: string;
  datum: string;
}

export interface MeineSchulungDto {
  schulungId: string;
  name: string;
  zustand: FaelligkeitZustand;
  gueltigBis: string | null;
}

export interface MeineSchulungenDto {
  offen: MeineOffeneBestaetigungDto[];
  schulungen: MeineSchulungDto[];
}

export type SchulungAntwort = 'offen' | 'bestaetigt' | 'abgelehnt';

/** The Schulung section of an event (`EventDto.schulung`). */
export interface EventSchulungDto {
  schulungId: string;
  schulungName: string;
  terminId: string;
  abgeschlossen: boolean;
  /** Valid until of this Termin's Abschluss; null while not closed. */
  gueltigBis: string | null;
  darfVerwalten: boolean;
  /** The caller's answer; null = the caller is not listed. */
  meineAntwort: SchulungAntwort | null;
  /** Listed participants with their answer; only for `darfVerwalten`, else null. */
  teilnehmende: { mitglied: SchulungMitgliedDto; antwort: SchulungAntwort }[] | null;
}

// ----- Validity

/** Last valid day (inclusive) of a Schulung taken on `datum` (ISO day). */
export function gueltigBis(datum: string, gueltigkeitMonate: number): string {
  return monateVerschieben(datum, gueltigkeitMonate);
}

/**
 * State of one member for one Schulung. `gueltigBisListe` holds the `gueltig_bis` of the member's
 * confirmed Nachweise (latest wins); `offen` is the number of unanswered Termine.
 */
export function faelligkeit(
  gueltigBisListe: readonly string[],
  offen: number,
  heute: string,
  warnMonate: number = FAELLIGKEIT_WARN_MONATE,
): { zustand: FaelligkeitZustand; gueltigBis: string | null; offen: number } {
  const bis = gueltigBisListe.reduce<string | null>((m, d) => (m === null || d > m ? d : m), null);
  let zustand: FaelligkeitZustand;
  if (bis === null) zustand = 'nie';
  else if (bis < heute) zustand = 'abgelaufen';
  else if (bis < monateVerschieben(heute, warnMonate)) zustand = 'laeuft_ab';
  else zustand = 'gueltig';
  return { zustand, gueltigBis: bis, offen };
}

/** Sorts: never taken first, then by `gueltigBis` ascending (expired before expiring before valid). */
export function sortiereFaelligkeiten<T extends { gueltigBis: string | null }>(
  liste: readonly T[],
): T[] {
  return [...liste].sort((a, b) => {
    if (a.gueltigBis === b.gueltigBis) return 0;
    if (a.gueltigBis === null) return -1;
    if (b.gueltigBis === null) return 1;
    return a.gueltigBis < b.gueltigBis ? -1 : 1;
  });
}

/**
 * Subs to invite to a Termin on `termintag`: every member without a valid Nachweis or whose
 * `gueltigBis` lies before `termintag` + `monate`. Input order is kept.
 */
export function einladungsvorschlag(
  mitglieder: readonly { sub: string; gueltigBis: string | null }[],
  termintag: string,
  monate: number,
): string[] {
  const grenze = monateVerschieben(termintag, monate);
  return mitglieder.filter((m) => m.gueltigBis === null || m.gueltigBis < grenze).map((m) => m.sub);
}

/**
 * Subs of EMs to additionally invite: only those with a confirmed Nachweis (`gueltigBis` not
 * null) that ends before `termintag` + `monate` (expired ones included). EMs without any
 * Nachweis are left out. Input order is kept.
 */
export function emEinladungsvorschlag(
  ems: readonly { sub: string; gueltigBis: string | null }[],
  termintag: string,
  monate: number,
): string[] {
  const grenze = monateVerschieben(termintag, monate);
  return ems.filter((m) => m.gueltigBis !== null && m.gueltigBis < grenze).map((m) => m.sub);
}

// ----- Hash chain

export const SCHULUNG_EINTRAG_TYPEN = [
  'abschluss',
  'nachtrag',
  'bestaetigung',
  'ablehnung',
] as const;
export type SchulungEintragTyp = (typeof SCHULUNG_EINTRAG_TYPEN)[number];

/** Facts of an `abschluss` / `nachtrag` entry (snake_case: exactly as stored in `inhalt` and hashed). */
export interface SchulungAbschlussInhalt {
  schulung_id: string;
  schulung_name: string;
  event_id: string;
  datum: string;
  gueltigkeit_monate: number;
  gueltig_bis: string;
  /** Subs. */
  teilnehmende: string[];
}

/** Facts of a `bestaetigung` / `ablehnung` entry. */
export interface SchulungAntwortInhalt {
  sub: string;
}

export type SchulungEintragInhalt = SchulungAbschlussInhalt | SchulungAntwortInhalt;

/** What the hash covers. */
export interface HashSchulungsEintrag {
  seq: number;
  id: string;
  typ: SchulungEintragTyp;
  terminId: string;
  inhalt: SchulungEintragInhalt;
  erstelltVon: string;
  erstelltAm: string | Date;
}

export interface KettenSchulungsEintrag extends HashSchulungsEintrag {
  prevHash: string;
  hash: string;
}

export const istAbschlussTyp = (typ: SchulungEintragTyp): boolean =>
  typ === 'abschluss' || typ === 'nachtrag';

/**
 * The canonical JSON an entry is hashed with (format version 1): snake_case keys as in the
 * database, the typ's fact fields next to the header, `teilnehmende` sorted. Only subs, no names.
 */
export function schulungsEintragKanonisch(e: HashSchulungsEintrag): string {
  const kopf = {
    v: 1,
    seq: e.seq,
    id: e.id,
    typ: e.typ,
    termin_id: e.terminId,
    erstellt_von: e.erstelltVon,
    erstellt_am: new Date(e.erstelltAm).toISOString(),
  };
  if (istAbschlussTyp(e.typ)) {
    const i = e.inhalt as SchulungAbschlussInhalt;
    return kanonischJson({
      ...kopf,
      schulung_id: i.schulung_id,
      schulung_name: i.schulung_name,
      event_id: i.event_id,
      datum: i.datum,
      gueltigkeit_monate: i.gueltigkeit_monate,
      gueltig_bis: i.gueltig_bis,
      teilnehmende: [...i.teilnehmende].sort(),
    });
  }
  return kanonischJson({ ...kopf, sub: (e.inhalt as SchulungAntwortInhalt).sub });
}

/** `SHA-256-hex(prevHash + "\n" + schulungsEintragKanonisch(eintrag))`. */
export function schulungsEintragHash(prevHash: string, e: HashSchulungsEintrag): Promise<string> {
  return sha256Hex(`${prevHash}\n${schulungsEintragKanonisch(e)}`);
}

/** One line of `schulungen/export/<datum>.jsonl`: the entry with its hashes, canonical. */
export function schulungsExportZeile(e: KettenSchulungsEintrag): string {
  return kanonischJson({
    hash: e.hash,
    prev_hash: e.prevHash,
    eintrag: JSON.parse(schulungsEintragKanonisch(e)),
  });
}

export type SchulungsKettenFehlerArt =
  | 'luecke'
  | 'prev_hash'
  | 'hash'
  | 'zaehler'
  | 'archiv_abweichung'
  | 'archiv_fehlt_in_db'
  | 'anker'
  | 'archiv_ueberschrieben';

export interface SchulungsKettenFehler {
  /** 0 when the error belongs to an archive object as a whole (then `schluessel` is set). */
  seq: number;
  art: SchulungsKettenFehlerArt;
  schluessel?: string;
}

export const SCHULUNGS_KETTEN_FEHLER_LABELS: Record<SchulungsKettenFehlerArt, string> = {
  luecke: 'Nummer fehlt oder ist doppelt',
  prev_hash: 'Verweis auf den vorigen Eintrag stimmt nicht',
  hash: 'Inhalt passt nicht zum Hash (nachträglich verändert)',
  zaehler: 'Der Zähler passt nicht zur Kette',
  archiv_abweichung: 'Der Eintrag im Archiv weicht von der Datenbank ab',
  archiv_fehlt_in_db: 'Der Eintrag steht im Archiv, aber nicht in der Datenbank',
  anker: 'Der Anker im Archiv passt nicht zur Kette in der Datenbank',
  archiv_ueberschrieben:
    'Die Datei im Archiv wurde überschrieben (Versionen mit unterschiedlichem Inhalt)',
};

/** Archive objects under `schulungen/export/` and `schulungen/anker/`. */
export interface SchulungsArchivDaten {
  objekte: readonly ArchivObjekt[];
}

export interface SchulungsKettenErgebnis {
  anzahl: number;
  /** Hash of the last entry (`GENESIS_HASH` when empty). */
  kopfHash: string;
  letzteSeq: number;
  fehler: SchulungsKettenFehler[];
  /** Archive checks (0 without archive data). */
  exporte: number;
  anker: number;
  /** Entries newer than the last exported one: no error, just not archived yet. */
  nichtExportiert: number;
}

/** `GET /api/schulungen/kette`. */
export interface SchulungsKettenDto extends SchulungsKettenErgebnis {
  /** `schulung_zaehler` 'kette': last `seq` and hash; must match the last entry. */
  zaehlerWert: number;
  zaehlerHash: string;
  zaehlerPasst: boolean;
  /** False without an archive bucket (local development): only the database was checked. */
  archivEingerichtet: boolean;
  /** No errors and the counter matches. */
  ok: boolean;
  geprueftAm: string;
}

function istObjekt(w: unknown): w is Record<string, unknown> {
  return typeof w === 'object' && w !== null && !Array.isArray(w);
}

/**
 * Verifies entries ordered by `seq`: gapless numbering from 1 (`luecke`), `prev_hash` = hash of the
 * predecessor (`prev_hash`), stored hash = recomputed hash (`hash`; computed with the predecessor's
 * stored hash, so a wrong `prev_hash` is reported once). With `zaehler` the counter row must show
 * the last `seq` and hash (`zaehler`). With `archiv` every line of `export/*.jsonl` must equal the
 * stored entry (`archiv_abweichung`, `archiv_fehlt_in_db`), every anchor must match the chain hash at
 * `bis_seq` (`anker`). Several versions of an object are fine with the same content (ignoring
 * `erstellt_am`); different content is `archiv_ueberschrieben`.
 */
export async function pruefeSchulungsKette(
  eintraege: readonly KettenSchulungsEintrag[],
  zaehler: { wert: number; letzterHash: string } | null = null,
  archiv: SchulungsArchivDaten | null = null,
): Promise<SchulungsKettenErgebnis> {
  const fehler: SchulungsKettenFehler[] = [];
  let erwarteteSeq = 1;
  let vorher = GENESIS_HASH;
  for (const e of eintraege) {
    if (e.seq !== erwarteteSeq) fehler.push({ seq: e.seq, art: 'luecke' });
    erwarteteSeq = e.seq + 1;
    if (e.prevHash !== vorher) fehler.push({ seq: e.seq, art: 'prev_hash' });
    if ((await schulungsEintragHash(vorher, e)) !== e.hash)
      fehler.push({ seq: e.seq, art: 'hash' });
    vorher = e.hash;
  }
  const letzte = eintraege.at(-1);
  const kopfHash = letzte ? letzte.hash : GENESIS_HASH;
  const letzteSeq = letzte ? letzte.seq : 0;
  if (zaehler && (zaehler.wert !== letzteSeq || zaehler.letzterHash !== kopfHash))
    fehler.push({ seq: 0, art: 'zaehler' });

  let exporte = 0;
  let anker = 0;
  let hoechsteExportSeq = 0;
  if (archiv) {
    const jeSeq = new Map(eintraege.map((e) => [e.seq, e]));
    const fehlerObjekt = (schluessel: string, art: SchulungsKettenFehlerArt, seq = 0) =>
      fehler.push({ seq, art, schluessel });
    for (const o of archiv.objekte) {
      const jsonl = o.schluessel.endsWith('.jsonl');
      if (jsonl) exporte++;
      else anker++;
      if (archivVersionenVerschieden(o.schluessel, o.versionen))
        fehlerObjekt(o.schluessel, 'archiv_ueberschrieben');
      for (const text of o.versionen) {
        if (jsonl) {
          for (const zeile of text.split('\n')) {
            if (zeile.trim() === '') continue;
            let eintrag: unknown;
            try {
              eintrag = JSON.parse(zeile);
            } catch {
              fehlerObjekt(o.schluessel, 'archiv_abweichung');
              continue;
            }
            const seq =
              istObjekt(eintrag) && istObjekt(eintrag.eintrag) ? eintrag.eintrag.seq : null;
            if (typeof seq !== 'number') {
              fehlerObjekt(o.schluessel, 'archiv_abweichung');
              continue;
            }
            hoechsteExportSeq = Math.max(hoechsteExportSeq, seq);
            const e = jeSeq.get(seq);
            if (!e) {
              fehlerObjekt(o.schluessel, 'archiv_fehlt_in_db', seq);
              continue;
            }
            let aktuell: string | null = null;
            try {
              aktuell = kanonischJson(eintrag);
            } catch {
              // not canonicalisable: counts as different
            }
            if (aktuell !== schulungsExportZeile(e))
              fehlerObjekt(o.schluessel, 'archiv_abweichung', seq);
          }
        } else {
          let bisSeq: unknown;
          let kopf: unknown;
          try {
            const j = JSON.parse(text) as unknown;
            if (istObjekt(j)) ({ bis_seq: bisSeq, kopf_hash: kopf } = j);
          } catch {
            // handled below
          }
          const erwartet =
            bisSeq === 0
              ? GENESIS_HASH
              : typeof bisSeq === 'number'
                ? jeSeq.get(bisSeq)?.hash
                : null;
          if (!erwartet || erwartet !== kopf)
            fehlerObjekt(o.schluessel, 'anker', typeof bisSeq === 'number' ? bisSeq : 0);
        }
      }
    }
  }

  return {
    anzahl: eintraege.length,
    kopfHash,
    letzteSeq,
    fehler,
    exporte,
    anker,
    nichtExportiert: archiv ? eintraege.filter((e) => e.seq > hoechsteExportSeq).length : 0,
  };
}
