import { randomUUID } from 'node:crypto';
import {
  AKTIVE_STATI,
  datumBerlin,
  eventTitel,
  faelligkeit,
  gueltigBis,
  type KettenSchulungsEintrag,
  type SchulungAbschlussEingabe,
  type SchulungAbschlussInhalt,
  type SchulungAntwortInhalt,
  type SchulungEingabe,
  type ZustaendigkeitEingabe,
} from '@c4/shared';
import { and, asc, desc, eq, gte, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import type { Db } from './db/client';
import { sperreBeruehren } from './db/sperren';
import {
  eventKategorien,
  events,
  mitglieder,
  posten,
  postenBesetzungen,
  schulungEintraege,
  schulungExporte,
  schulungTermine,
  schulungUmfragen,
  schulungZustaendigkeiten,
  schulungen,
} from './db/schema';
import { istAktuell, rechteAktiv, ueberschneiden } from './posten';
import { eintragAnhaengen, ketteLaden, zeileZuEintrag } from './schulungKette';
import { istEindeutigVerletzt } from './kalender';

// Schulungen (docs/schulungen.md): store and logic. The hash chain (`schulungKette.ts`) is the
// record: whether a Termin is closed, who took part and who confirmed is derived from its entries
// (`terminZustand`); the tables only hold the master data and the Termin link.

// ----- Errors (mapped to HTTP by the routes)

/** 400: the input does not fit the data. */
export class SchulungUngueltig extends Error {}
/** 409: the state does not allow the action. */
export class SchulungKonflikt extends Error {}
/** 403: the caller may not do this in this state. */
export class SchulungVerboten extends Error {}

// ----- Types

export interface SchulungKern {
  id: string;
  name: string;
  beschreibung: string | null;
  gueltigkeitMonate: number;
  archiviert: boolean;
}

export interface ZustaendigkeitInfo {
  id: string;
  postenId: string;
  postenName: string;
  startDatum: string;
  endDatum: string | null;
}

export interface TerminDaten {
  id: string;
  schulungId: string;
  eventId: string;
  einladenMonate: number;
  /** `seq` of the Abschluss entry; null = not closed. */
  abgeschlossenSeq: number | null;
}

/** The part of an event a Termin needs. */
export interface EventDaten {
  id: string;
  beginn: Date;
  abgesagt: boolean;
  /** Title to show (`eventTitel`). */
  titel: string;
}

export type Antwort = 'bestaetigt' | 'abgelehnt';

/** What the chain says about one Termin. */
export interface TerminZustand {
  abgeschlossen: boolean;
  /** Schulungsdatum and last valid day of the Abschluss; null while open. */
  datum: string | null;
  gueltigBis: string | null;
  /** All listed (Abschluss and Nachtraege), subs. */
  teilnehmende: string[];
  /** The first answer per listed sub. */
  antworten: Map<string, Antwort>;
}

export interface TerminDetail extends TerminDaten {
  /** Calendar day of the event start (Europe/Berlin). */
  datum: string;
  titel: string;
  abgesagt: boolean;
  abgeschlossen: boolean;
  /** `gueltig_bis` of the Abschluss; null while open. */
  gueltigBis: string | null;
  /** Listed members (also inactive ones, see `aktiv`) with their answer; null = open. */
  teilnehmende: { sub: string; antwort: Antwort | null; aktiv: boolean }[];
}

/** One active member's standing for one Schulung. */
export interface StandZeile {
  sub: string;
  /** `gueltig_bis` of the member's confirmed Nachweise. */
  gueltigBisListe: string[];
  /** Termine the member is listed on without an answer. */
  offen: number;
}

export interface MeinNachweis {
  schulungId: string;
  gueltigBisListe: string[];
}

export interface MeineOffene {
  terminId: string;
  eventId: string;
  schulungId: string;
  schulungName: string;
  datum: string;
}

export interface AbschlussErgebnis {
  art: 'abschluss' | 'nachtrag';
  seq: number;
  terminId: string;
  eventId: string;
  schulungId: string;
  schulungName: string;
  datum: string;
  gueltigBis: string;
  /** The subs this entry listed (for a Nachtrag: only the new ones). */
  teilnehmende: string[];
}

export interface AntwortErgebnis {
  seq: number;
  terminId: string;
  teilgenommen: boolean;
}

export interface SchulungenStore {
  // ----- Master data
  /** All Schulungen, archived ones included, by name. */
  alle(): Promise<SchulungKern[]>;
  holen(id: string): Promise<SchulungKern | undefined>;
  /** Throws SchulungKonflikt when the name is taken. */
  anlegen(daten: SchulungEingabe): Promise<string>;
  /** False when missing; throws SchulungKonflikt when the name is taken. */
  aktualisieren(id: string, daten: SchulungEingabe): Promise<boolean>;
  archivieren(id: string, archiviert: boolean): Promise<boolean>;
  /** False when missing; throws SchulungKonflikt while Termine exist (archive instead). */
  loeschen(id: string): Promise<boolean>;

  // ----- Zuständigkeiten (with history)
  zustaendigkeiten(schulungId: string): Promise<ZustaendigkeitInfo[]>;
  /** The Posten responsible on `heute` per Schulung (only Schulungen that have one). */
  zustaendigePosten(heute: string): Promise<Map<string, { id: string; name: string }>>;
  /** Undefined when the Schulung is missing; throws SchulungUngueltig (no Posten), SchulungKonflikt (overlap). */
  zustaendigkeitAnlegen(
    schulungId: string,
    daten: ZustaendigkeitEingabe,
  ): Promise<string | undefined>;
  zustaendigkeitAendern(
    schulungId: string,
    id: string,
    daten: ZustaendigkeitEingabe,
  ): Promise<boolean>;
  zustaendigkeitLoeschen(schulungId: string, id: string): Promise<boolean>;
  /** Ids of the Schulungen `sub` is responsible for on `heute` (Posten holder, `rechteAktiv`). */
  zustaendigeSchulungen(sub: string, heute: string): Promise<Set<string>>;
  /** Subs of the people responsible for the Schulung on `heute`. */
  zustaendigeInhaber(schulungId: string, heute: string): Promise<string[]>;

  // ----- Termine and standing
  termine(schulungId: string): Promise<TerminDetail[]>;
  terminZuEvent(eventId: string): Promise<TerminDetail | undefined>;
  terminHolen(terminId: string): Promise<TerminDetail | undefined>;
  /** Several Termine at once (constant number of statements); unknown ids are missing. */
  termineHolen(terminIds: readonly string[]): Promise<Map<string, TerminDetail>>;
  /** Standing of every active member (also those without any Nachweis) for the Schulung. */
  stand(schulungId: string): Promise<StandZeile[]>;
  /** Like `stand`, but for the not deactivated EMs (Status `em`), for the invitation proposal. */
  standEm(schulungId: string): Promise<StandZeile[]>;
  /** Standing for several Schulungen at once (list view). */
  standAlle(schulungIds: readonly string[]): Promise<Map<string, StandZeile[]>>;
  /** The caller's confirmed Nachweise per Schulung and the Termine still waiting for their answer. */
  meine(sub: string): Promise<{ nachweise: MeinNachweis[]; offen: MeineOffene[] }>;

  // ----- Chain actions (one transaction each, with the factual checks)
  /** Closes the Termin; `teilnehmende` are subs of active members. */
  abschliessen(
    terminId: string,
    daten: SchulungAbschlussEingabe,
    von: string,
    jetzt?: Date,
  ): Promise<AbschlussErgebnis | undefined>;
  /** Adds forgotten participants to a closed Termin. */
  nachtragen(
    terminId: string,
    daten: SchulungAbschlussEingabe,
    von: string,
    jetzt?: Date,
  ): Promise<AbschlussErgebnis | undefined>;
  /** The caller's own, single, final answer. */
  antworten(
    terminId: string,
    sub: string,
    teilgenommen: boolean,
    jetzt?: Date,
  ): Promise<AntwortErgebnis | undefined>;

  // ----- Chain reading (check, export, reminders)
  /** Entries after `nachSeq` (default: all) and the counter row, read from one snapshot. */
  kettenDaten(nachSeq?: number): Promise<{
    eintraege: KettenSchulungsEintrag[];
    zaehler: { wert: number; letzterHash: string };
  }>;
  /** `abschluss`/`nachtrag` entries created at or after `seit`, ordered by `seq`. */
  abschluesseSeit(seit: Date): Promise<KettenSchulungsEintrag[]>;
  /** `bis_seq` of the last archive export (0 = none yet). */
  letzterExportSeq(): Promise<number>;
  exportEintragen(e: {
    bisSeq: number;
    kopfHash: string;
    schluessel: string;
    erstelltAm: Date;
  }): Promise<void>;
}

// ----- Pure logic (shared by the database store and the fake)

/** Derives the state of a Termin from its chain entries (ordered by `seq`). */
export function terminZustand(eintraege: readonly KettenSchulungsEintrag[]): TerminZustand {
  let abgeschlossen = false;
  let datum: string | null = null;
  let bis: string | null = null;
  const teilnehmende: string[] = [];
  const antworten = new Map<string, Antwort>();
  for (const e of eintraege) {
    if (e.typ === 'abschluss' && !abgeschlossen) {
      const i = e.inhalt as SchulungAbschlussInhalt;
      abgeschlossen = true;
      datum = i.datum;
      bis = i.gueltig_bis;
      for (const s of i.teilnehmende) if (!teilnehmende.includes(s)) teilnehmende.push(s);
    } else if (e.typ === 'nachtrag' && abgeschlossen) {
      for (const s of (e.inhalt as SchulungAbschlussInhalt).teilnehmende) {
        if (!teilnehmende.includes(s)) teilnehmende.push(s);
      }
    } else if (e.typ === 'bestaetigung' || e.typ === 'ablehnung') {
      const sub = (e.inhalt as SchulungAntwortInhalt).sub;
      if (teilnehmende.includes(sub) && !antworten.has(sub)) {
        antworten.set(sub, e.typ === 'bestaetigung' ? 'bestaetigt' : 'abgelehnt');
      }
    }
  }
  return { abgeschlossen, datum, gueltigBis: bis, teilnehmende, antworten };
}

/** Checks for closing a Termin. Throws SchulungKonflikt / SchulungUngueltig. */
export function abschlussPruefen(p: {
  termin: Pick<TerminDaten, 'abgeschlossenSeq'>;
  zustand: TerminZustand;
  event: Pick<EventDaten, 'beginn' | 'abgesagt'> | undefined;
  teilnehmende: readonly string[];
  /** Which of `teilnehmende` are not deactivated members. */
  aktive: ReadonlySet<string>;
  jetzt: Date;
}): void {
  if (p.termin.abgeschlossenSeq !== null || p.zustand.abgeschlossen) {
    throw new SchulungKonflikt('Die Schulung ist bereits abgeschlossen.');
  }
  if (!p.event) throw new SchulungKonflikt('Das Event gibt es nicht mehr.');
  if (p.event.abgesagt) throw new SchulungKonflikt('Das Event ist abgesagt.');
  if (p.event.beginn.getTime() > p.jetzt.getTime()) {
    throw new SchulungKonflikt(
      'Die Schulung kann erst ab dem Beginn des Events abgeschlossen werden.',
    );
  }
  nurAktive(p.teilnehmende, p.aktive);
}

/** Checks for adding participants to a closed Termin. */
export function nachtragPruefen(p: {
  zustand: TerminZustand;
  teilnehmende: readonly string[];
  aktive: ReadonlySet<string>;
}): void {
  if (!p.zustand.abgeschlossen) {
    throw new SchulungKonflikt('Die Schulung ist noch nicht abgeschlossen.');
  }
  if (p.teilnehmende.some((s) => p.zustand.teilnehmende.includes(s))) {
    throw new SchulungKonflikt('Mindestens eine Person ist schon eingetragen.');
  }
  nurAktive(p.teilnehmende, p.aktive);
}

function nurAktive(teilnehmende: readonly string[], aktive: ReadonlySet<string>) {
  if (teilnehmende.length === 0)
    throw new SchulungUngueltig('Bitte wähle mindestens eine Person aus.');
  if (teilnehmende.some((s) => !aktive.has(s))) {
    throw new SchulungUngueltig('Nur nicht deaktivierte Mitglieder können teilnehmen.');
  }
}

/** Checks the caller's own answer. */
export function antwortPruefen(p: {
  zustand: TerminZustand;
  sub: string;
  /** The caller is an active member. */
  aktiv: boolean;
}): void {
  if (!p.aktiv) throw new SchulungVerboten('Das Mitglied ist deaktiviert.');
  if (!p.zustand.abgeschlossen)
    throw new SchulungKonflikt('Die Schulung ist noch nicht abgeschlossen.');
  if (!p.zustand.teilnehmende.includes(p.sub)) {
    throw new SchulungVerboten('Du stehst nicht auf der Teilnehmerliste dieser Schulung.');
  }
  if (p.zustand.antworten.has(p.sub)) {
    throw new SchulungKonflikt('Du hast bereits geantwortet. Die Antwort lässt sich nicht ändern.');
  }
}

/** The Abschluss/Nachtrag entry's facts. */
export function abschlussInhalt(
  schulung: Pick<SchulungKern, 'id' | 'name' | 'gueltigkeitMonate'>,
  event: Pick<TerminDaten, 'eventId'> & { beginn: Date },
  teilnehmende: readonly string[],
  vorgabe?: { datum: string; gueltigBis: string },
): SchulungAbschlussInhalt {
  const datum = vorgabe?.datum ?? datumBerlin(event.beginn.toISOString());
  return {
    schulung_id: schulung.id,
    schulung_name: schulung.name,
    event_id: event.eventId,
    datum,
    gueltigkeit_monate: schulung.gueltigkeitMonate,
    gueltig_bis: vorgabe?.gueltigBis ?? gueltigBis(datum, schulung.gueltigkeitMonate),
    teilnehmende: [...teilnehmende].sort(),
  };
}

/** Combines Termin, event and chain state; `aktiveSubs` marks the members that are not deactivated. */
export function terminDetail(
  t: TerminDaten,
  event: EventDaten,
  zustand: TerminZustand,
  aktiveSubs: ReadonlySet<string>,
): TerminDetail {
  return {
    ...t,
    datum: datumBerlin(event.beginn.toISOString()),
    titel: event.titel,
    abgesagt: event.abgesagt,
    abgeschlossen: t.abgeschlossenSeq !== null,
    gueltigBis: zustand.gueltigBis,
    teilnehmende: zustand.teilnehmende.map((sub) => ({
      sub,
      antwort: zustand.antworten.get(sub) ?? null,
      aktiv: aktiveSubs.has(sub),
    })),
  };
}

/**
 * Standing of the active members per Schulung from the chain: confirmed Nachweise give a
 * `gueltig_bis`, listed members without an answer count as open.
 */
export function standBerechnen(
  schulungIds: readonly string[],
  termine: readonly TerminDaten[],
  eintraege: readonly KettenSchulungsEintrag[],
  aktiveSubs: Iterable<string>,
): Map<string, StandZeile[]> {
  const aktiv = new Set(aktiveSubs);
  const jeTermin = new Map<string, KettenSchulungsEintrag[]>();
  for (const e of eintraege) jeTermin.set(e.terminId, [...(jeTermin.get(e.terminId) ?? []), e]);
  const aus = new Map<string, StandZeile[]>();
  for (const schulungId of schulungIds) {
    const zeilen = new Map<string, StandZeile>(
      [...aktiv].map((sub) => [sub, { sub, gueltigBisListe: [], offen: 0 }]),
    );
    for (const t of termine.filter((x) => x.schulungId === schulungId)) {
      const z = terminZustand(jeTermin.get(t.id) ?? []);
      if (!z.abgeschlossen) continue;
      for (const sub of z.teilnehmende) {
        const zeile = zeilen.get(sub);
        if (!zeile) continue;
        const antwort = z.antworten.get(sub);
        if (antwort === 'bestaetigt' && z.gueltigBis) zeile.gueltigBisListe.push(z.gueltigBis);
        else if (antwort === undefined) zeile.offen++;
      }
    }
    aus.set(schulungId, [...zeilen.values()]);
  }
  return aus;
}

/** The standing of one member as `FaelligkeitDto` fields. */
export const standFaelligkeit = (
  zeile: Pick<StandZeile, 'gueltigBisListe' | 'offen'>,
  heute: string,
) => faelligkeit(zeile.gueltigBisListe, zeile.offen, heute);

/** The caller's Nachweise and open confirmations from the chain. */
export function meineBerechnen(
  sub: string,
  termine: readonly (TerminDaten & { datum: string })[],
  eintraege: readonly KettenSchulungsEintrag[],
  schulungNamen: ReadonlyMap<string, string>,
): { nachweise: MeinNachweis[]; offen: MeineOffene[] } {
  const jeTermin = new Map<string, KettenSchulungsEintrag[]>();
  for (const e of eintraege) jeTermin.set(e.terminId, [...(jeTermin.get(e.terminId) ?? []), e]);
  const nachweise = new Map<string, string[]>();
  const offen: MeineOffene[] = [];
  for (const t of termine) {
    const z = terminZustand(jeTermin.get(t.id) ?? []);
    if (!z.abgeschlossen || !z.teilnehmende.includes(sub)) continue;
    const antwort = z.antworten.get(sub);
    if (antwort === 'bestaetigt' && z.gueltigBis) {
      nachweise.set(t.schulungId, [...(nachweise.get(t.schulungId) ?? []), z.gueltigBis]);
    } else if (antwort === undefined) {
      offen.push({
        terminId: t.id,
        eventId: t.eventId,
        schulungId: t.schulungId,
        schulungName: schulungNamen.get(t.schulungId) ?? '',
        datum: z.datum ?? t.datum,
      });
    }
  }
  return {
    nachweise: [...nachweise].map(([schulungId, gueltigBisListe]) => ({
      schulungId,
      gueltigBisListe,
    })),
    offen: offen.sort((a, b) => a.datum.localeCompare(b.datum)),
  };
}

type Zeitraum = { startDatum: string; endDatum: string | null };

/** Whether the Zuständigkeit (a Posten) is the one in effect on `heute`. */
export const zustaendigkeitGilt = (z: Zeitraum, heute: string) => istAktuell(z, heute);
export const zustaendigkeitenUeberschneiden = (a: Zeitraum, b: Zeitraum) => ueberschneiden(a, b);

/**
 * Holders per Schulung on `heute`: for each Zuständigkeit in effect on that day the Besetzungen
 * of its Posten whose rights apply (`rechteAktiv`, transition period).
 */
export function inhaberJeSchulung(
  zustaendigkeiten: readonly (Zeitraum & { schulungId: string; postenId: string })[],
  besetzungen: readonly (Zeitraum & { postenId: string; mitgliedSub: string })[],
  heute: string,
): Map<string, Set<string>> {
  const aus = new Map<string, Set<string>>();
  for (const z of zustaendigkeiten) {
    if (!zustaendigkeitGilt(z, heute)) continue;
    for (const b of besetzungen) {
      if (b.postenId !== z.postenId || !rechteAktiv(b, heute)) continue;
      const menge = aus.get(z.schulungId) ?? new Set<string>();
      menge.add(b.mitgliedSub);
      aus.set(z.schulungId, menge);
    }
  }
  return aus;
}

const NAME_BELEGT = 'Es gibt schon eine Schulung mit diesem Namen.';
const UEBERSCHNEIDUNG = 'Die Zuständigkeit überschneidet sich mit einer anderen dieser Schulung.';

// ----- Database store

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export function createSchulungenStore(db: Db): SchulungenStore {
  const kern = (r: typeof schulungen.$inferSelect): SchulungKern => ({
    id: r.id,
    name: r.name,
    beschreibung: r.beschreibung,
    gueltigkeitMonate: r.gueltigkeitMonate,
    archiviert: r.archiviert,
  });

  const aktiveSubsLaden = async (q: Pick<Db, 'select'>): Promise<Set<string>> => {
    const rows = await q
      .select({ sub: mitglieder.sub })
      .from(mitglieder)
      .where(and(inArray(mitglieder.status, [...AKTIVE_STATI]), isNull(mitglieder.deaktiviertAm)));
    return new Set(rows.map((r) => r.sub));
  };

  /** Subs of all members that are not deactivated, whatever their Status (may take part). */
  const nichtDeaktivierteLaden = async (q: Pick<Db, 'select'>): Promise<Set<string>> => {
    const rows = await q
      .select({ sub: mitglieder.sub })
      .from(mitglieder)
      .where(isNull(mitglieder.deaktiviertAm));
    return new Set(rows.map((r) => r.sub));
  };

  const termineLaden = async (q: Pick<Db, 'select'>, bedingung?: SQL) => {
    const rows = await q
      .select({ t: schulungTermine, e: events, k: eventKategorien })
      .from(schulungTermine)
      .innerJoin(events, eq(events.id, schulungTermine.eventId))
      .leftJoin(eventKategorien, eq(eventKategorien.id, events.kategorieId))
      .where(bedingung)
      .orderBy(desc(events.beginn), asc(schulungTermine.id));
    return rows.map(({ t, e, k }) => ({
      termin: t as TerminDaten,
      event: {
        id: e.id,
        beginn: e.beginn,
        abgesagt: e.abgesagt,
        titel: eventTitel(e, k),
      } as EventDaten,
    }));
  };

  const eintraegeFuer = async (q: Pick<Db, 'select'>, terminIds: readonly string[]) => {
    if (terminIds.length === 0) return [];
    const rows = await q
      .select()
      .from(schulungEintraege)
      .where(inArray(schulungEintraege.terminId, [...terminIds]))
      .orderBy(asc(schulungEintraege.seq));
    return rows.map(zeileZuEintrag);
  };

  const details = async (q: Pick<Db, 'select'>, bedingung?: SQL) => {
    const [liste, aktive] = await Promise.all([
      termineLaden(q, bedingung),
      nichtDeaktivierteLaden(q),
    ]);
    const eintraege = await eintraegeFuer(
      q,
      liste.map((l) => l.termin.id),
    );
    return liste.map(({ termin, event }) =>
      terminDetail(
        termin,
        event,
        terminZustand(eintraege.filter((e) => e.terminId === termin.id)),
        aktive,
      ),
    );
  };

  /** Loads what an action on a Termin needs, inside the transaction. */
  const aktionsDaten = async (tx: Tx, terminId: string) => {
    await sperreBeruehren(tx, `schulung-termin:${terminId}`);
    const [t] = await tx.select().from(schulungTermine).where(eq(schulungTermine.id, terminId));
    if (!t) return undefined;
    const [[schulung], [event], eintraege] = await Promise.all([
      tx.select().from(schulungen).where(eq(schulungen.id, t.schulungId)),
      tx.select().from(events).where(eq(events.id, t.eventId)),
      tx
        .select()
        .from(schulungEintraege)
        .where(eq(schulungEintraege.terminId, terminId))
        .orderBy(asc(schulungEintraege.seq)),
    ]);
    if (!schulung) return undefined;
    return {
      termin: t as TerminDaten,
      schulung: kern(schulung),
      event,
      zustand: terminZustand(eintraege.map(zeileZuEintrag)),
    };
  };

  const aktiveVon = async (tx: Tx, subs: readonly string[]): Promise<Set<string>> => {
    if (subs.length === 0) return new Set();
    const rows = await tx
      .select({ sub: mitglieder.sub })
      .from(mitglieder)
      .where(and(inArray(mitglieder.sub, [...subs]), isNull(mitglieder.deaktiviertAm)));
    return new Set(rows.map((r) => r.sub));
  };

  const listeAbschluss = async (
    art: 'abschluss' | 'nachtrag',
    terminId: string,
    daten: SchulungAbschlussEingabe,
    von: string,
    jetzt: Date,
  ): Promise<AbschlussErgebnis | undefined> =>
    db.transaction(async (tx) => {
      const d = await aktionsDaten(tx, terminId);
      if (!d) return undefined;
      const aktive = await aktiveVon(tx, daten.teilnehmende);
      if (art === 'abschluss') {
        abschlussPruefen({
          termin: d.termin,
          zustand: d.zustand,
          event: d.event,
          teilnehmende: daten.teilnehmende,
          aktive,
          jetzt,
        });
      } else {
        nachtragPruefen({ zustand: d.zustand, teilnehmende: daten.teilnehmende, aktive });
      }
      const inhalt = abschlussInhalt(
        d.schulung,
        { eventId: d.termin.eventId, beginn: d.event!.beginn },
        daten.teilnehmende,
        art === 'nachtrag' && d.zustand.datum && d.zustand.gueltigBis
          ? { datum: d.zustand.datum, gueltigBis: d.zustand.gueltigBis }
          : undefined,
      );
      const { seq } = await eintragAnhaengen(
        tx,
        { typ: art, terminId, inhalt, erstelltVon: von },
        jetzt,
      );
      if (art === 'abschluss') {
        // The link row is the only mutable one: it guards against a second Abschluss.
        const gesetzt = await tx
          .update(schulungTermine)
          .set({ abgeschlossenSeq: seq })
          .where(and(eq(schulungTermine.id, terminId), isNull(schulungTermine.abgeschlossenSeq)))
          .returning({ id: schulungTermine.id });
        if (gesetzt.length === 0)
          throw new SchulungKonflikt('Die Schulung ist bereits abgeschlossen.');
      }
      return {
        art,
        seq,
        terminId,
        eventId: d.termin.eventId,
        schulungId: d.schulung.id,
        schulungName: d.schulung.name,
        datum: inhalt.datum,
        gueltigBis: inhalt.gueltig_bis,
        teilnehmende: inhalt.teilnehmende,
      };
    });

  const store: SchulungenStore = {
    async alle() {
      const rows = await db.select().from(schulungen).orderBy(asc(schulungen.name));
      return rows.map(kern);
    },
    async holen(id) {
      const [r] = await db.select().from(schulungen).where(eq(schulungen.id, id));
      return r && kern(r);
    },
    async anlegen(daten) {
      const id = randomUUID();
      try {
        await db.transaction(async (tx) => {
          await sperreBeruehren(tx, `schulung-name:${daten.name.trim().toLowerCase()}`);
          const [vorhanden] = await tx
            .select({ id: schulungen.id })
            .from(schulungen)
            .where(sql`lower(${schulungen.name}) = ${daten.name.toLowerCase()}`);
          if (vorhanden) throw new SchulungKonflikt(NAME_BELEGT);
          await tx.insert(schulungen).values({
            id,
            name: daten.name,
            beschreibung: daten.beschreibung ?? null,
            gueltigkeitMonate: daten.gueltigkeitMonate,
            angelegtAm: new Date(),
          });
        });
      } catch (err) {
        if (istEindeutigVerletzt(err)) throw new SchulungKonflikt(NAME_BELEGT);
        throw err;
      }
      return id;
    },
    async aktualisieren(id, daten) {
      try {
        return await db.transaction(async (tx) => {
          await sperreBeruehren(tx, `schulung-name:${daten.name.trim().toLowerCase()}`);
          const [vorhanden] = await tx
            .select({ id: schulungen.id })
            .from(schulungen)
            .where(
              and(
                sql`lower(${schulungen.name}) = ${daten.name.toLowerCase()}`,
                ne(schulungen.id, id),
              ),
            );
          if (vorhanden) throw new SchulungKonflikt(NAME_BELEGT);
          const rows = await tx
            .update(schulungen)
            .set({
              name: daten.name,
              beschreibung: daten.beschreibung ?? null,
              gueltigkeitMonate: daten.gueltigkeitMonate,
            })
            .where(eq(schulungen.id, id))
            .returning({ id: schulungen.id });
          return rows.length > 0;
        });
      } catch (err) {
        if (istEindeutigVerletzt(err)) throw new SchulungKonflikt(NAME_BELEGT);
        throw err;
      }
    },
    async archivieren(id, archiviert) {
      const rows = await db
        .update(schulungen)
        .set({ archiviert })
        .where(eq(schulungen.id, id))
        .returning({ id: schulungen.id });
      return rows.length > 0;
    },
    async loeschen(id) {
      return db.transaction(async (tx) => {
        const [vorhanden] = await tx
          .select({ id: schulungen.id })
          .from(schulungen)
          .where(eq(schulungen.id, id));
        if (!vorhanden) return false;
        await sperreBeruehren(tx, `schulung-termine:${id}`);
        const termine = await tx
          .select({ id: schulungTermine.id })
          .from(schulungTermine)
          .where(eq(schulungTermine.schulungId, id))
          .limit(1);
        if (termine.length > 0) {
          throw new SchulungKonflikt(
            'Zu dieser Schulung gibt es Termine. Archiviere sie stattdessen.',
          );
        }
        const terminfindungen = await tx
          .select({ id: schulungUmfragen.umfrageId })
          .from(schulungUmfragen)
          .where(eq(schulungUmfragen.schulungId, id))
          .limit(1);
        if (terminfindungen.length > 0) {
          throw new SchulungKonflikt(
            'Zu dieser Schulung gibt es Terminfindungen. Archiviere sie stattdessen.',
          );
        }
        await tx
          .delete(schulungZustaendigkeiten)
          .where(eq(schulungZustaendigkeiten.schulungId, id));
        await tx.delete(schulungen).where(eq(schulungen.id, id));
        return true;
      });
    },

    async zustaendigkeiten(schulungId) {
      const rows = await db
        .select({ z: schulungZustaendigkeiten, postenName: posten.name })
        .from(schulungZustaendigkeiten)
        .innerJoin(posten, eq(posten.id, schulungZustaendigkeiten.postenId))
        .where(eq(schulungZustaendigkeiten.schulungId, schulungId));
      return rows
        .map(({ z, postenName }) => ({
          id: z.id,
          postenId: z.postenId,
          postenName,
          startDatum: z.startDatum,
          endDatum: z.endDatum,
        }))
        .sort((a, b) => b.startDatum.localeCompare(a.startDatum) || a.id.localeCompare(b.id));
    },
    async zustaendigePosten(heute) {
      const rows = await db
        .select({ z: schulungZustaendigkeiten, p: posten })
        .from(schulungZustaendigkeiten)
        .innerJoin(posten, eq(posten.id, schulungZustaendigkeiten.postenId));
      const aus = new Map<string, { id: string; name: string }>();
      for (const { z, p } of rows) {
        if (zustaendigkeitGilt(z, heute)) aus.set(z.schulungId, { id: p.id, name: p.name });
      }
      return aus;
    },
    async zustaendigkeitAnlegen(schulungId, daten) {
      const id = randomUUID();
      const ok = await db.transaction(async (tx) => {
        const [s] = await tx
          .select({ id: schulungen.id })
          .from(schulungen)
          .where(eq(schulungen.id, schulungId));
        if (!s) return false;
        await zustaendigkeitSchreiben(tx, schulungId, daten, undefined, id);
        return true;
      });
      return ok ? id : undefined;
    },
    async zustaendigkeitAendern(schulungId, id, daten) {
      return db.transaction(async (tx) => {
        const [z] = await tx
          .select({ id: schulungZustaendigkeiten.id })
          .from(schulungZustaendigkeiten)
          .where(
            and(
              eq(schulungZustaendigkeiten.id, id),
              eq(schulungZustaendigkeiten.schulungId, schulungId),
            ),
          );
        if (!z) return false;
        await zustaendigkeitSchreiben(tx, schulungId, daten, id);
        return true;
      });
    },
    async zustaendigkeitLoeschen(schulungId, id) {
      const rows = await db
        .delete(schulungZustaendigkeiten)
        .where(
          and(
            eq(schulungZustaendigkeiten.id, id),
            eq(schulungZustaendigkeiten.schulungId, schulungId),
          ),
        )
        .returning({ id: schulungZustaendigkeiten.id });
      return rows.length > 0;
    },
    async zustaendigeSchulungen(sub, heute) {
      return new Set((await inhaberLaden(heute, sub)).keys());
    },
    async zustaendigeInhaber(schulungId, heute) {
      const inhaber = await inhaberLaden(heute, undefined, schulungId);
      return [...(inhaber.get(schulungId) ?? [])];
    },

    async termine(schulungId) {
      return details(db, eq(schulungTermine.schulungId, schulungId));
    },
    async terminZuEvent(eventId) {
      return (await details(db, eq(schulungTermine.eventId, eventId)))[0];
    },
    async terminHolen(terminId) {
      return (await details(db, eq(schulungTermine.id, terminId)))[0];
    },
    async termineHolen(terminIds) {
      if (terminIds.length === 0) return new Map();
      const liste = await details(db, inArray(schulungTermine.id, [...new Set(terminIds)]));
      return new Map(liste.map((t) => [t.id, t]));
    },
    async stand(schulungId) {
      return (await store.standAlle([schulungId])).get(schulungId) ?? [];
    },
    async standEm(schulungId) {
      return db.transaction(async (tx) => {
        const termine = await tx
          .select()
          .from(schulungTermine)
          .where(eq(schulungTermine.schulungId, schulungId));
        const rows = await tx
          .select({ sub: mitglieder.sub })
          .from(mitglieder)
          .where(and(eq(mitglieder.status, 'em'), isNull(mitglieder.deaktiviertAm)));
        const eintraege = await eintraegeFuer(
          tx,
          termine.map((t) => t.id),
        );
        return (
          standBerechnen(
            [schulungId],
            termine,
            eintraege,
            rows.map((r) => r.sub),
          ).get(schulungId) ?? []
        );
      });
    },
    async standAlle(schulungIds) {
      if (schulungIds.length === 0) return new Map();
      return db.transaction(async (tx) => {
        const termine = await tx
          .select()
          .from(schulungTermine)
          .where(inArray(schulungTermine.schulungId, [...schulungIds]));
        const [eintraege, aktive] = await Promise.all([
          eintraegeFuer(
            tx,
            termine.map((t) => t.id),
          ),
          aktiveSubsLaden(tx),
        ]);
        return standBerechnen(schulungIds, termine, eintraege, aktive);
      });
    },
    async meine(sub) {
      return db.transaction(async (tx) => {
        const gelistet = await tx
          .select({ terminId: schulungEintraege.terminId })
          .from(schulungEintraege)
          .where(inArray(schulungEintraege.typ, ['abschluss', 'nachtrag']));
        const ids = [...new Set(gelistet.map((g) => g.terminId))];
        if (ids.length === 0) return { nachweise: [], offen: [] };
        const [liste, eintraege, alle] = await Promise.all([
          termineLaden(tx, inArray(schulungTermine.id, ids)),
          eintraegeFuer(tx, ids),
          tx.select().from(schulungen),
        ]);
        return meineBerechnen(
          sub,
          liste.map((l) => ({ ...l.termin, datum: datumBerlin(l.event.beginn.toISOString()) })),
          eintraege,
          new Map(alle.map((s) => [s.id, s.name])),
        );
      });
    },

    abschliessen: (terminId, daten, von, jetzt = new Date()) =>
      listeAbschluss('abschluss', terminId, daten, von, jetzt),
    nachtragen: (terminId, daten, von, jetzt = new Date()) =>
      listeAbschluss('nachtrag', terminId, daten, von, jetzt),
    async antworten(terminId, sub, teilgenommen, jetzt = new Date()) {
      return db.transaction(async (tx) => {
        // Per Termin and member: two answers at once must conflict.
        await sperreBeruehren(tx, `schulung-antwort:${terminId}:${sub}`);
        const d = await aktionsDaten(tx, terminId);
        if (!d) return undefined;
        const aktiv = (await aktiveVon(tx, [sub])).has(sub);
        antwortPruefen({ zustand: d.zustand, sub, aktiv });
        const { seq } = await eintragAnhaengen(
          tx,
          {
            typ: teilgenommen ? 'bestaetigung' : 'ablehnung',
            terminId,
            inhalt: { sub },
            erstelltVon: sub,
          },
          jetzt,
        );
        return { seq, terminId, teilgenommen };
      });
    },

    kettenDaten: (nachSeq = 0) => ketteLaden(db, nachSeq),
    async abschluesseSeit(seit) {
      const zeilen = await db
        .select()
        .from(schulungEintraege)
        .where(
          and(
            inArray(schulungEintraege.typ, ['abschluss', 'nachtrag']),
            gte(schulungEintraege.erstelltAm, seit),
          ),
        )
        .orderBy(asc(schulungEintraege.seq));
      return zeilen.map(zeileZuEintrag);
    },
    async letzterExportSeq() {
      const [r] = await db
        .select({ bisSeq: schulungExporte.bisSeq })
        .from(schulungExporte)
        .orderBy(desc(schulungExporte.bisSeq))
        .limit(1);
      return r?.bisSeq ?? 0;
    },
    async exportEintragen(e) {
      await db.insert(schulungExporte).values({ id: randomUUID(), ...e });
    },
  };

  /** Writes a Zuständigkeit (new when `id` is not an existing row, else changed); no overlap per Schulung. */
  async function zustaendigkeitSchreiben(
    tx: Tx,
    schulungId: string,
    daten: ZustaendigkeitEingabe,
    ausser?: string,
    neueId?: string,
  ) {
    await sperreBeruehren(tx, `schulung:${schulungId}`);
    const [p] = await tx
      .select({ id: posten.id })
      .from(posten)
      .where(eq(posten.id, daten.postenId));
    if (!p) throw new SchulungUngueltig('Den Posten gibt es nicht.');
    const andere = await tx
      .select()
      .from(schulungZustaendigkeiten)
      .where(eq(schulungZustaendigkeiten.schulungId, schulungId));
    const neu = { startDatum: daten.startDatum, endDatum: daten.endDatum };
    if (andere.some((a) => a.id !== ausser && zustaendigkeitenUeberschneiden(a, neu))) {
      throw new SchulungKonflikt(UEBERSCHNEIDUNG);
    }
    if (ausser) {
      await tx
        .update(schulungZustaendigkeiten)
        .set({ postenId: daten.postenId, startDatum: daten.startDatum, endDatum: daten.endDatum })
        .where(eq(schulungZustaendigkeiten.id, ausser));
    } else {
      await tx.insert(schulungZustaendigkeiten).values({
        id: neueId ?? randomUUID(),
        schulungId,
        postenId: daten.postenId,
        startDatum: daten.startDatum,
        endDatum: daten.endDatum,
      });
    }
  }

  /** Holders of the Posten responsible on `heute`, per Schulung; optionally only `sub` / one Schulung. */
  async function inhaberLaden(heute: string, sub?: string, schulungId?: string) {
    const z = await db
      .select()
      .from(schulungZustaendigkeiten)
      .where(schulungId ? eq(schulungZustaendigkeiten.schulungId, schulungId) : undefined);
    const postenIds = [...new Set(z.map((x) => x.postenId))];
    if (postenIds.length === 0) return new Map<string, Set<string>>();
    const [b, aktivePosten] = await Promise.all([
      db
        .select()
        .from(postenBesetzungen)
        .where(
          and(
            inArray(postenBesetzungen.postenId, postenIds),
            sub ? eq(postenBesetzungen.mitgliedSub, sub) : undefined,
          ),
        ),
      db
        .select({ id: posten.id })
        .from(posten)
        .where(and(inArray(posten.id, postenIds), eq(posten.archiviert, false))),
    ]);
    const ok = new Set(aktivePosten.map((p) => p.id));
    return inhaberJeSchulung(
      z.filter((x) => ok.has(x.postenId)),
      b,
      heute,
    );
  }

  return store;
}
