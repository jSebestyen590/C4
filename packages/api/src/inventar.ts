import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import {
  ausleihFehler,
  bestandZu,
  ifcoPlatzHatWareFehler,
  ausleiheTage,
  gefaehrdungen,
  ganzeIfcoFehler,
  heuteBerlin,
  istVorgemerkt,
  type Anrede,
  type IfcoMass,
  type MitgliedStatus,
  ausleiheStatus,
  offenAufteilen,
  platzKey,
  platzText,
  teilbaumIds,
  verliehenFehler,
  verliehenJePlatz,
  ifcoInhaltAnwenden,
  type IfcoInhaltPosition,
  sollZuKleinFehler,
  zuVielVerteiltFehler,
  ohnePlatz,
  type ABGANG_GRUENDE,
  type ZUGANG_GRUENDE,
  platzVerlustFehler,
  zielKey,
  type AusleiheStatus,
  type Beschriftung,
  type Gefaehrdung,
  type OffenePosition,
  type PlatzMenge,
  type PlatzZiel,
} from '@c4/shared';
import type { Db } from './db/client';
import {
  aufraeumaktionen,
  aufraeumIfcos,
  ausleihen,
  ausleihePositionen,
  bestandsbuchungen,
  gegenstaende,
  gegenstandBewegungen,
  gegenstandPlaetze,
  gegenstandVerbaut,
  type GegenstandBewegungRow,
  ifcos,
  inventarKategorien,
  ifcoTypen,
  lagerorte,
  mitglieder,
  type IfcoTypRow,
  type AusleihePositionRow,
  type AusleiheRow,
  type GegenstandRow,
  type IfcoRow,
  type InventarKategorieRow,
} from './db/schema';
import { sperreBeruehren } from './db/sperren';
import { ifcoPlatzMasse, ifcoPlatzPruefen } from './ifcoPlatz';
import {
  elternFehler,
  blockiertVon,
  buchungenLaden,
  gibtEs,
  offenLaden,
  sortiert,
  verwendetMeldung,
  WarenKonflikt,
  WarenUngueltig,
  zyklusFehler,
  type Q,
  type Tx,
} from './waren';

// ---------------------------------------------------------------------------
// Types

export interface KategorieDaten {
  name: string;
  parentId: string | null;
}

/** Master data of a Gegenstand; the amount only changes through Bewegungen. */
export interface GegenstandDaten {
  name: string;
  beschreibung: string | null;
  /** Required unless `teilVon` is set: a part always takes its parent's category (the store resolves it). */
  kategorieId: string | null;
  /** Parent Gegenstand when this one is a part ("Teil"); parts have no parts of their own. */
  teilVon: string | null;
  /** Virtual: has an amount but no Plätze, fixed installations or Ausleihen. */
  virtuell: boolean;
  /** Pieces per piece of the parent; set exactly when `teilVon` is set. */
  anzahlJe: number | null;
}

export interface IfcoDaten {
  name: string;
  beschreibung: string | null;
  lagerortId: string | null;
  /** IFCO type; required on an IFCO-Lagerplatz. */
  typId: string | null;
}

export interface IfcoTypDaten extends IfcoMass {
  name: string;
}

/** `anzahl` pieces at a place: exactly one of `lagerortId` and `ifcoId` is set. */
export interface PlatzDaten extends PlatzZiel {
  anzahl: number;
}

/** A part created together with its parent. */
export interface TeilAnlegenDaten {
  name: string;
  anzahlJe: number;
  /** Place of the part (it gets all its pieces there); null = the parent's place, if any. */
  platz: PlatzZiel | null;
}

export interface GegenstandAnlegenDaten extends GegenstandDaten {
  /** First Zugang: amount, reason and day. A part may omit reason and day: it takes its parent's oldest Zugang. */
  anzahl: number;
  grund?: (typeof ZUGANG_GRUENDE)[number];
  datum?: string;
  /** Optional first place of the new Gegenstand. */
  platz: PlatzDaten | null;
  /** Parts created in the same transaction (not allowed for a part). */
  teile?: TeilAnlegenDaten[];
}

/** Where the pieces of an Abgang come from. */
export type AbgangVon =
  { art: 'ohnePlatz' } | ({ art: 'platz' } & PlatzZiel) | { art: 'verbaut'; ort: string };

/** A Zugang (optionally onto a Platz) or an Abgang of a Gegenstand. */
export type BewegungDaten =
  | {
      art: 'zugang';
      grund: (typeof ZUGANG_GRUENDE)[number];
      anzahl: number;
      datum: string;
      kommentar: string | null;
      nach: PlatzZiel | null;
    }
  | {
      art: 'abgang';
      grund: (typeof ABGANG_GRUENDE)[number];
      anzahl: number;
      datum: string;
      kommentar: string | null;
      von: AbgangVon;
    };

/** One entry of the history, with the member who booked it (username filled in by the route). */
export interface BewegungDetails extends GegenstandBewegungRow {
  ersteller: Organisator | null;
}

export interface AusleihePositionDaten extends PlatzDaten {
  gegenstandId: string;
  /** Part of lending a whole IFCO (needs `ifcoId`). */
  ganzeIfco?: true;
}

export interface AusleiheKopfDaten {
  an: string;
  /** Cognito sub of the organising Mitglied. */
  organisiertVon: string;
  /** ISO timestamp. */
  ausgeliehenAm: string;
  /** Required day (`YYYY-MM-DD`) the pieces come back; that day itself is free again. */
  rueckgabeGeplant: string;
  kommentar: string | null;
}

export interface AusleiheDaten extends AusleiheKopfDaten {
  positionen: AusleihePositionDaten[];
}

/** Header edit; `positionen` replaces the open Positionen (missing = unchanged). */
export interface AusleiheAendernDaten extends AusleiheKopfDaten {
  positionen?: AusleihePositionDaten[];
}

/**
 * An assignment of a Gegenstand to a place; `verliehen` is the open amount that is away now,
 * `vorgemerkt` the open amount of Ausleihen that start in the future (still reserved).
 */
export interface PlatzDetails extends PlatzDaten {
  id: string;
  verliehen: number;
  vorgemerkt: number;
}

/** Pieces built in for good at a free-text place. */
export interface VerbautDaten {
  ort: string;
  anzahl: number;
}

export interface GegenstandDetails extends Omit<GegenstandRow, 'virtuell'> {
  /** Never null for the client: an unset column counts as false. */
  virtuell: boolean;
  plaetze: PlatzDetails[];
  /** Fixed installations; they lower the pieces that can go onto Plätze. */
  verbaut: (VerbautDaten & { id: string })[];
  /** Total open amount that is away now, over all places. */
  verliehen: number;
  /** Total open amount of Ausleihen starting in the future. */
  vorgemerkt: number;
}

/** The open Ausleihe that lends a whole IFCO (`geplant` = starts in the future). */
export interface IfcoAusleihe {
  id: string;
  an: string;
  status: 'geplant' | 'verliehen';
  ausgeliehenAm: Date;
}

export interface IfcoDetails extends IfcoRow {
  inhalt: { gegenstandId: string; anzahl: number }[];
  /** Open whole-IFCO Ausleihe (the one away now first), or null. */
  ausleihe: IfcoAusleihe | null;
}

/** The Mitglied who organised an Ausleihe. */
export interface Organisator {
  sub: string;
  /** Cognito username; the store leaves it null, the route fills it in. */
  username: string | null;
  vorname: string;
  nachname: string;
  status: MitgliedStatus;
  anrede: Anrede;
}

/** An IFCO marked as done in the running Aufräumaktion. */
export interface AufraeumFertig {
  ifcoId: string;
  fertigAm: Date;
  von: Organisator | null;
}

/** The running Aufräumaktion with the IFCOs marked as done so far. */
export interface AufraeumDetails {
  id: string;
  gestartetAm: Date;
  gestartetVon: Organisator | null;
  fertig: AufraeumFertig[];
}

export interface AusleiheDetails extends AusleiheRow {
  /** True when every Position was returned. */
  erledigt: boolean;
  /** `erledigt`, `geplant` (starts in the future) or `verliehen`. */
  status: AusleiheStatus;
  positionen: AusleihePositionRow[];
  /**
   * Overdue open Ausleihen that endanger this not yet started one ("gefährdet"): it would no longer
   * fit if their pieces never came back. Empty otherwise.
   */
  gefaehrdetDurch: Gefaehrdung[];
  /** Organising Mitglied (`erstelltVon` as fallback); null if neither is a known Mitglied. */
  organisator: Organisator | null;
}

/**
 * Like `WarenStore`: the mutations return false (or undefined) when the entry itself does not
 * exist, and throw `WarenUngueltig` / `WarenKonflikt` for the domain rules.
 */
export interface InventarStore {
  // Kategorien
  kategorien(mitArchiv: boolean): Promise<InventarKategorieRow[]>;
  kategorieAnlegen(daten: KategorieDaten): Promise<string>;
  kategorieAktualisieren(id: string, daten: KategorieDaten): Promise<boolean>;
  kategorieLoeschen(id: string): Promise<boolean>;
  /** Archives (or restores) the whole subtree. */
  kategorieArchivieren(id: string, archiviert: boolean): Promise<boolean>;
  // Gegenstände
  gegenstaende(mitArchiv: boolean): Promise<GegenstandDetails[]>;
  gegenstandHolen(id: string): Promise<GegenstandDetails | undefined>;
  /** Creates the Gegenstand with its first Zugang (booked by `sub`). */
  gegenstandAnlegen(daten: GegenstandAnlegenDaten, sub: string): Promise<string>;
  gegenstandAktualisieren(id: string, daten: GegenstandDaten): Promise<boolean>;
  gegenstandLoeschen(id: string): Promise<boolean>;
  gegenstandArchivieren(id: string, archiviert: boolean): Promise<boolean>;
  /** History of the Gegenstand, newest first; undefined if it does not exist. */
  bewegungen(gegenstandId: string): Promise<BewegungDetails[] | undefined>;
  /** Books a Zugang or Abgang and adjusts the amount (and the Platz); undefined if not found. */
  bewegungBuchen(
    gegenstandId: string,
    daten: BewegungDaten,
    sub: string,
  ): Promise<string | undefined>;
  /** Removes a wrong booking and reverts its effect on the amount (not on the Plätze). */
  bewegungLoeschen(gegenstandId: string, bewegungId: string): Promise<boolean>;
  /** Replaces all Plätze of the Gegenstand and, when given, all its fixed installations. */
  gegenstandPlaetzeSetzen(
    id: string,
    plaetze: PlatzDaten[],
    verbaut?: VerbautDaten[],
  ): Promise<boolean>;
  // IFCO-Typen
  ifcoTypen(mitArchiv: boolean): Promise<IfcoTypRow[]>;
  ifcoTypAnlegen(daten: IfcoTypDaten): Promise<string>;
  /** Changing footprint or height needs every IFCO-Lagerplatz with IFCOs of this type to still fit. */
  ifcoTypAktualisieren(id: string, daten: IfcoTypDaten): Promise<boolean>;
  ifcoTypLoeschen(id: string): Promise<boolean>;
  ifcoTypArchivieren(id: string, archiviert: boolean): Promise<boolean>;
  // IFCOs
  ifcos(mitArchiv: boolean): Promise<IfcoDetails[]>;
  ifcoHolen(id: string): Promise<IfcoDetails | undefined>;
  /** Creates the IFCO, optionally with its content (like `ifcoInhaltSetzen`). */
  ifcoAnlegen(daten: IfcoDaten & { inhalt?: IfcoInhaltPosition[] }): Promise<string>;
  ifcoAktualisieren(id: string, daten: IfcoDaten): Promise<boolean>;
  ifcoLoeschen(id: string): Promise<boolean>;
  /** Archiving needs an empty IFCO without open Ausleihe. */
  ifcoArchivieren(id: string, archiviert: boolean): Promise<boolean>;
  ifcoPlatzSetzen(id: string, lagerortId: string | null): Promise<boolean>;
  /** Replaces all assignments with `ifco_id = id`. */
  ifcoInhaltSetzen(id: string, positionen: IfcoInhaltPosition[]): Promise<boolean>;
  // Ausleihen
  ausleihen(nurOffen: boolean): Promise<AusleiheDetails[]>;
  ausleiheHolen(id: string): Promise<AusleiheDetails | undefined>;
  ausleiheAnlegen(daten: AusleiheDaten, sub: string): Promise<string>;
  ausleiheAktualisieren(id: string, daten: AusleiheAendernDaten): Promise<boolean>;
  ausleiheRueckgabe(id: string, positionIds: string[], zurueckAm: string): Promise<boolean>;
  ausleiheLoeschen(id: string): Promise<boolean>;
  // Aufräumen
  /** The running Aufräumaktion, null if none. */
  aufraeumen(): Promise<AufraeumDetails | null>;
  /** Starts one for everybody; 409 while one is running. */
  aufraeumenStarten(sub: string): Promise<string>;
  /** Ends the running one; false if none is running. */
  aufraeumenBeenden(sub: string): Promise<boolean>;
  /** Marks (or unmarks) an IFCO as done; false if the IFCO does not exist, 409 without a running one. */
  aufraeumIfcoSetzen(ifcoId: string, fertig: boolean, sub: string): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in inventar.test.ts)

/** Plätze with the open amounts of their place (away now / reserved), plus the totals of the Gegenstand. */
export function gegenstandDetails(
  g: GegenstandRow,
  plaetze: { id: string; lagerortId: string | null; ifcoId: string | null; anzahl: number }[],
  offen: OffenePosition[],
  verbaut: (VerbautDaten & { id: string })[] = [],
  jetzt: Date = new Date(),
): GegenstandDetails {
  const eigene = offen.filter((o) => o.gegenstandId === g.id);
  const teile = offenAufteilen(eigene, jetzt);
  const verliehen = verliehenJePlatz(teile.verliehen);
  const vorgemerkt = verliehenJePlatz(teile.vorgemerkt);
  const mitMengen = plaetze.map(({ id, lagerortId, ifcoId, anzahl }) => {
    const key = platzKey({ gegenstandId: g.id, lagerortId, ifcoId });
    return {
      id,
      lagerortId,
      ifcoId,
      anzahl,
      verliehen: verliehen.get(key) ?? 0,
      vorgemerkt: vorgemerkt.get(key) ?? 0,
    };
  });
  return {
    ...g,
    virtuell: g.virtuell ?? false,
    plaetze: mitMengen,
    verbaut: verbaut.map(({ id, ort, anzahl }) => ({ id, ort, anzahl })),
    verliehen: mitMengen.reduce((s, p) => s + p.verliehen, 0),
    vorgemerkt: mitMengen.reduce((s, p) => s + p.vorgemerkt, 0),
  };
}

/** German error for a place that does not exist or is archived (unless it was already used), else null. */
export function zielFehler(
  ziele: PlatzZiel[],
  lagerorteVorhanden: { id: string; archiviert: boolean }[],
  ifcosVorhanden: { id: string; archiviert: boolean }[],
  bisher: PlatzZiel[] = [],
): string | null {
  const alt = new Set(bisher.map(zielKey));
  for (const z of ziele) {
    const istLagerort = z.lagerortId !== null;
    const gefunden = (istLagerort ? lagerorteVorhanden : ifcosVorhanden).find(
      (x) => x.id === (z.lagerortId ?? z.ifcoId),
    );
    if (!gefunden)
      return istLagerort ? 'Der Lagerort existiert nicht.' : 'Die IFCO existiert nicht.';
    if (gefunden.archiviert && !alt.has(zielKey(z))) {
      return istLagerort ? 'Der Lagerort ist archiviert.' : 'Die IFCO ist archiviert.';
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Store

const inListe = <T>(spalte: Parameters<typeof inArray>[0], werte: T[]) =>
  inArray(spalte, werte as never[]);

/** Names for error messages. */
async function beschriftungLaden(q: Q): Promise<Beschriftung> {
  const [orte, kisten, dinge] = await Promise.all([
    q.select().from(lagerorte),
    q.select().from(ifcos),
    q.select().from(gegenstaende),
  ]);
  return {
    gegenstand: (id) => dinge.find((g) => g.id === id)?.name ?? id,
    platz: (ziel) => platzText(orte, kisten, ziel),
  };
}

/** Runs `pruefen` without names first and again with names only when it reports an error. */
async function fehlerMitNamen(
  q: Q,
  pruefen: (beschriftung?: Beschriftung) => string | null,
): Promise<string | null> {
  if (!pruefen()) return null;
  return pruefen(await beschriftungLaden(q));
}

/** Throws `WarenUngueltig` unless every place exists and is usable (archived ones only if in `bisher`). */
async function zieleExistieren(q: Q, ziele: PlatzZiel[], bisher: PlatzZiel[] = []): Promise<void> {
  const lagerortIds = ziele.flatMap((z) => (z.lagerortId !== null ? [z.lagerortId] : []));
  const ifcoIds = ziele.flatMap((z) => (z.ifcoId !== null ? [z.ifcoId] : []));
  const orte = lagerortIds.length
    ? await q.select().from(lagerorte).where(inListe(lagerorte.id, lagerortIds))
    : [];
  const kisten = ifcoIds.length
    ? await q.select().from(ifcos).where(inListe(ifcos.id, ifcoIds))
    : [];
  const fehler = zielFehler(ziele, orte, kisten, bisher);
  if (fehler) throw new WarenUngueltig(fehler);
}

const alsMenge = (gegenstandId: string, p: PlatzDaten): PlatzMenge => ({
  gegenstandId,
  lagerortId: p.lagerortId,
  ifcoId: p.ifcoId,
  anzahl: p.anzahl,
});

async function kategorieMussNutzbarSein(q: Q, id: string): Promise<void> {
  const [k] = await q.select().from(inventarKategorien).where(eq(inventarKategorien.id, id));
  if (!k) throw new WarenUngueltig('Die Kategorie existiert nicht.');
  if (k.archiviert) throw new WarenUngueltig('Die Kategorie ist archiviert.');
}

async function typMussNutzbarSein(q: Q, id: string): Promise<void> {
  const [t] = await q.select().from(ifcoTypen).where(eq(ifcoTypen.id, id));
  if (!t) throw new WarenUngueltig('Der IFCO-Typ existiert nicht.');
  if (t.archiviert) throw new WarenUngueltig('Der IFCO-Typ ist archiviert.');
}

/**
 * Throws `WarenUngueltig` when the target place is an IFCO-Lagerplatz the IFCO (with `typId`) does
 * not fit on next to what already stands there. `ifcoId` is null for a new IFCO.
 */
async function passtAufPlatz(
  q: Q,
  ifcoId: string | null,
  name: string,
  typId: string | null,
  lagerortId: string | null,
): Promise<void> {
  if (lagerortId === null) return;
  const [ort] = await q.select().from(lagerorte).where(eq(lagerorte.id, lagerortId));
  const masse = ort && ifcoPlatzMasse(ort);
  if (!ort || !masse) return;
  // Waren and IFCOs do not share a place: an IFCO cannot go where Waren lie.
  const bestand = bestandZu(await buchungenLaden(q, eq(bestandsbuchungen.lagerortId, ort.id)));
  if (bestand.length > 0) throw new WarenUngueltig(ifcoPlatzHatWareFehler(ort.name));
  const fehler = await ifcoPlatzPruefen(q, ort, masse, {
    ohne: ifcoId === null ? [] : [ifcoId],
    neu: [{ name, typId }],
  });
  if (fehler) throw new WarenUngueltig(fehler);
}

const virtuellFehler = (name: string) => `„${name}“ ist virtuell und hat keine eigenen Plätze.`;

/**
 * Throws `WarenUngueltig` unless `teilVon` can be the parent of the Gegenstand `id` (null for a
 * new one): it exists, is not archived, is not the Gegenstand itself and is no part itself, and the
 * Gegenstand has no parts of its own (only one level).
 */
async function elternMussPassen(
  q: Q,
  id: string | null,
  name: string,
  teilVon: string,
): Promise<GegenstandRow> {
  if (teilVon === id)
    throw new WarenUngueltig('Ein Gegenstand kann nicht Teil von sich selbst sein.');
  const [eltern] = await q.select().from(gegenstaende).where(eq(gegenstaende.id, teilVon));
  if (!eltern) throw new WarenUngueltig('Der übergeordnete Gegenstand existiert nicht.');
  if (eltern.archiviert) throw new WarenUngueltig('Der übergeordnete Gegenstand ist archiviert.');
  if (eltern.teilVon !== null) {
    throw new WarenUngueltig(
      `„${eltern.name}“ ist selbst ein Teil; Teile können keine Teile haben.`,
    );
  }
  if (id !== null && (await gibtEs(q, gegenstaende, eq(gegenstaende.teilVon, id)))) {
    throw new WarenUngueltig(`„${name}“ hat selbst Teile und kann deshalb kein Teil sein.`);
  }
  return eltern;
}

const KATEGORIE_FEHLT = 'Bitte wähle eine Kategorie.';

/**
 * Validates the Ausleihe positions like a new Ausleihe would be (Gegenstand usable, assignment at
 * the origin, availability over the period, whole-IFCO rules). `ohneAusleiheId` leaves out the
 * Ausleihe being edited. Without `vollstaendig` only the availability is checked.
 */
async function positionenPruefen(
  q: Tx,
  positionen: AusleihePositionDaten[],
  kopf: AusleiheKopfDaten,
  { ohneAusleiheId, vollstaendig = true }: { ohneAusleiheId?: string; vollstaendig?: boolean } = {},
): Promise<void> {
  const gegenstandIds = [...new Set(positionen.map((p) => p.gegenstandId))];
  // Same transaction as the check and the insert: two Ausleihen of one Gegenstand must conflict.
  await sperreBeruehren(q, ...gegenstandIds.map((id) => `gegenstand:${id}`));
  if (vollstaendig) {
    const rows = await q.select().from(gegenstaende).where(inListe(gegenstaende.id, gegenstandIds));
    if (rows.length !== gegenstandIds.length) {
      throw new WarenUngueltig('Ein Gegenstand existiert nicht.');
    }
    if (rows.some((g) => g.archiviert)) {
      throw new WarenUngueltig('Ein Gegenstand ist archiviert und lässt sich nicht verleihen.');
    }
    const virtuell = rows.find((g) => g.virtuell);
    if (virtuell) {
      throw new WarenUngueltig(`„${virtuell.name}“ ist virtuell und lässt sich nicht verleihen.`);
    }
  }
  const plaetze = await q
    .select()
    .from(gegenstandPlaetze)
    .where(inListe(gegenstandPlaetze.gegenstandId, gegenstandIds));
  const offen = await offenLaden(q, inListe(ausleihePositionen.gegenstandId, gegenstandIds));
  const neu = positionen.map((p) => alsMenge(p.gegenstandId, p));
  const zeitraum = ausleiheTage(kopf.ausgeliehenAm, kopf.rueckgabeGeplant);
  const fehler = await fehlerMitNamen(q, (b) =>
    ausleihFehler(plaetze, offen, neu, zeitraum, { beschriftung: b, ohneAusleiheId }),
  );
  if (fehler) throw new WarenUngueltig(fehler);
  if (!vollstaendig) return;
  const ganzeIfcoIds = [
    ...new Set(positionen.flatMap((p) => (p.ganzeIfco && p.ifcoId ? [p.ifcoId] : []))),
  ];
  if (ganzeIfcoIds.length > 0) {
    const [inhalt, offeneInIfco] = await Promise.all([
      q.select().from(gegenstandPlaetze).where(inListe(gegenstandPlaetze.ifcoId, ganzeIfcoIds)),
      offenLaden(q, inListe(ausleihePositionen.ifcoId, ganzeIfcoIds)),
    ]);
    const ganzeFehler = await fehlerMitNamen(q, (b) =>
      ganzeIfcoFehler(
        inhalt.map((p) => alsMenge(p.gegenstandId, p)),
        offeneInIfco,
        positionen.map((p) => ({ ...alsMenge(p.gegenstandId, p), ganzeIfco: p.ganzeIfco })),
        zeitraum,
        { beschriftung: b, ohneAusleiheId },
      ),
    );
    if (ganzeFehler) throw new WarenUngueltig(ganzeFehler);
  }
}

const positionWerte = (ausleiheId: string, p: AusleihePositionDaten) => ({
  id: randomUUID(),
  ausleiheId,
  gegenstandId: p.gegenstandId,
  lagerortId: p.lagerortId,
  ifcoId: p.ifcoId,
  anzahl: p.anzahl,
  ganzeIfco: p.ganzeIfco ?? null,
});

async function gegenstaendeLaden(q: Q, nurId?: string): Promise<GegenstandDetails[]> {
  const [rows, plaetze, offen, verbaut] = await Promise.all([
    q
      .select()
      .from(gegenstaende)
      .where(nurId ? eq(gegenstaende.id, nurId) : undefined),
    q
      .select()
      .from(gegenstandPlaetze)
      .where(nurId ? eq(gegenstandPlaetze.gegenstandId, nurId) : undefined),
    offenLaden(q, nurId ? eq(ausleihePositionen.gegenstandId, nurId) : undefined),
    q
      .select()
      .from(gegenstandVerbaut)
      .where(nurId ? eq(gegenstandVerbaut.gegenstandId, nurId) : undefined),
  ]);
  return rows.map((g) =>
    gegenstandDetails(
      g,
      plaetze.filter((p) => p.gegenstandId === g.id),
      offen,
      verbaut
        .filter((v) => v.gegenstandId === g.id)
        .sort((a, b) => a.ort.localeCompare(b.ort, 'de')),
    ),
  );
}

/** Fixed pieces per Gegenstand id (0 when none). */
async function verbautJeGegenstand(q: Q, ids: string[]): Promise<Map<string, number>> {
  const rows = ids.length
    ? await q.select().from(gegenstandVerbaut).where(inListe(gegenstandVerbaut.gegenstandId, ids))
    : [];
  const karte = new Map<string, number>();
  for (const v of rows) karte.set(v.gegenstandId, (karte.get(v.gegenstandId) ?? 0) + v.anzahl);
  return karte;
}

/** Per IFCO the open whole-IFCO Ausleihe: the one away now first, else the earliest reserved one. */
export function ifcoAusleihen(
  offeneGanze: { ifcoId: string | null; ausleiheId: string; an: string; ausgeliehenAm: Date }[],
  jetzt: Date = new Date(),
): Map<string, IfcoAusleihe> {
  const karte = new Map<string, IfcoAusleihe>();
  const sortiert = [...offeneGanze].sort(
    (a, b) => a.ausgeliehenAm.getTime() - b.ausgeliehenAm.getTime(),
  );
  for (const p of sortiert) {
    if (p.ifcoId === null) continue;
    const geplant = istVorgemerkt(p.ausgeliehenAm, jetzt);
    const bisher = karte.get(p.ifcoId);
    // Away now beats reserved; among equals the earliest start wins (sorted ascending).
    if (bisher && (bisher.status === 'verliehen' || geplant)) continue;
    karte.set(p.ifcoId, {
      id: p.ausleiheId,
      an: p.an,
      status: geplant ? 'geplant' : 'verliehen',
      ausgeliehenAm: p.ausgeliehenAm,
    });
  }
  return karte;
}

/** The Mitglied with the Cognito `sub` as `Organisator` (username filled in by the route); null if unknown. */
export function mitgliedVon(
  sub: string,
  mitgliederListe: Parameters<typeof organisatorVon>[1],
): Organisator | null {
  return organisatorVon({ organisiertVon: sub, erstelltVon: sub }, mitgliederListe);
}

/** The organising Mitglied of an Ausleihe: `organisiertVon`, else `erstelltVon`; null if unknown. */
/** A finished Ausleihe (all positions returned) never reopens: its positions cannot be changed. */
export function beendetPruefen(positionen: { zurueckAm: Date | null }[]): void {
  if (positionen.length > 0 && positionen.every((p) => p.zurueckAm !== null)) {
    throw new WarenKonflikt('Die Ausleihe ist beendet. Leg eine neue Ausleihe an.');
  }
}

/** A new start cannot lie after the earliest recorded return (counterpart of `ausleiheRueckgabe`). */
export function beginnVorRueckgabePruefen(
  beginn: Date,
  positionen: { zurueckAm: Date | null }[],
): void {
  const rueckgaben = positionen.flatMap((p) => (p.zurueckAm ? [p.zurueckAm.getTime()] : []));
  if (rueckgaben.length > 0 && beginn.getTime() > Math.min(...rueckgaben)) {
    throw new WarenUngueltig('Der Beginn kann nicht nach einer erfassten Rückgabe liegen.');
  }
}

export function organisatorVon(
  a: Pick<AusleiheRow, 'organisiertVon' | 'erstelltVon'>,
  mitgliederListe: {
    sub: string;
    vorname: string;
    nachname: string;
    status: MitgliedStatus;
    anrede: Anrede | null;
  }[],
): Organisator | null {
  const m = mitgliederListe.find((x) => x.sub === (a.organisiertVon ?? a.erstelltVon));
  return m
    ? {
        sub: m.sub,
        username: null,
        vorname: m.vorname,
        nachname: m.nachname,
        status: m.status,
        anrede: m.anrede ?? 'neutral',
      }
    : null;
}

async function ifcosLaden(q: Q, nurId?: string): Promise<IfcoDetails[]> {
  const [rows, plaetze, ganze] = await Promise.all([
    q
      .select()
      .from(ifcos)
      .where(nurId ? eq(ifcos.id, nurId) : undefined),
    q
      .select()
      .from(gegenstandPlaetze)
      .where(nurId ? eq(gegenstandPlaetze.ifcoId, nurId) : undefined),
    offenLaden(
      q,
      and(
        eq(ausleihePositionen.ganzeIfco, true),
        nurId ? eq(ausleihePositionen.ifcoId, nurId) : undefined,
      ),
    ),
  ]);
  const ausleihenJeIfco = ifcoAusleihen(
    ganze.map((p) => ({
      ifcoId: p.ifcoId,
      ausleiheId: p.ausleiheId,
      an: p.an,
      ausgeliehenAm: p.ausgeliehenAm,
    })),
  );
  return rows.map((i) => ({
    ...i,
    inhalt: plaetze
      .filter((p) => p.ifcoId === i.id)
      .map((p) => ({ gegenstandId: p.gegenstandId, anzahl: p.anzahl })),
    ausleihe: ausleihenJeIfco.get(i.id) ?? null,
  }));
}

async function ausleihenLaden(q: Q, nurId?: string): Promise<AusleiheDetails[]> {
  const [rows, positionen] = await Promise.all([
    q
      .select()
      .from(ausleihen)
      .where(nurId ? eq(ausleihen.id, nurId) : undefined),
    q
      .select()
      .from(ausleihePositionen)
      .where(nurId ? eq(ausleihePositionen.ausleiheId, nurId) : undefined),
  ]);
  const subs = [...new Set(rows.map((a) => a.organisiertVon ?? a.erstelltVon))];
  const personen = subs.length
    ? await q.select().from(mitglieder).where(inListe(mitglieder.sub, subs))
    : [];
  const jetzt = new Date();
  const [alleOffen, alllePlaetze] = await Promise.all([
    offenLaden(q),
    q.select().from(gegenstandPlaetze),
  ]);
  const gefaehrdet = gefaehrdungen(
    alllePlaetze.map((p) => alsMenge(p.gegenstandId, p)),
    alleOffen,
    jetzt,
  );
  return rows
    .map((a) => {
      const eigene = positionen.filter((p) => p.ausleiheId === a.id);
      const status = ausleiheStatus(a.ausgeliehenAm, eigene, jetzt);
      return {
        ...a,
        erledigt: status === 'erledigt',
        status,
        positionen: eigene,
        gefaehrdetDurch: gefaehrdet.get(a.id) ?? [],
        organisator: organisatorVon(a, personen),
      };
    })
    .sort(
      (a, b) => b.ausgeliehenAm.getTime() - a.ausgeliehenAm.getTime() || a.id.localeCompare(b.id),
    );
}

/**
 * Replaces the content of the IFCO `id` (checked to exist and not be archived) with `positionen`
 * and sets the listed other Plätze of each Gegenstand to their new amounts (moving pieces here).
 * Only redistributes: no piece loses its Platz and none comes beyond what exists (minus the fixed
 * ones); nothing below what is lent from a place.
 */
async function inhaltSetzen(q: Tx, id: string, positionen: IfcoInhaltPosition[]): Promise<void> {
  const bisher = await q.select().from(gegenstandPlaetze).where(eq(gegenstandPlaetze.ifcoId, id));
  const gegenstandIds = positionen.map((p) => p.gegenstandId);
  const rows = gegenstandIds.length
    ? await q.select().from(gegenstaende).where(inListe(gegenstaende.id, gegenstandIds))
    : [];
  if (rows.length !== gegenstandIds.length) {
    throw new WarenUngueltig('Ein Gegenstand existiert nicht.');
  }
  const virtuell = rows.find((g) => g.virtuell);
  if (virtuell) throw new WarenUngueltig(virtuellFehler(virtuell.name));
  const vorher = new Set(bisher.map((b) => b.gegenstandId));
  if (rows.some((g) => g.archiviert && !vorher.has(g.id))) {
    throw new WarenUngueltig('Ein Gegenstand ist archiviert.');
  }
  // All Plätze of every Gegenstand that is or was in the IFCO.
  const betroffen = [...new Set([...gegenstandIds, ...vorher])];
  const alt = betroffen.length
    ? await q
        .select()
        .from(gegenstandPlaetze)
        .where(inListe(gegenstandPlaetze.gegenstandId, betroffen))
    : [];
  const altMengen = alt.map((x) => alsMenge(x.gegenstandId, x));
  const { plaetze: neu, ungueltig } = ifcoInhaltAnwenden(altMengen, id, positionen);
  if (ungueltig) {
    const name = rows.find((g) => g.id === ungueltig)?.name ?? 'Der Gegenstand';
    throw new WarenUngueltig(`„${name}“ liegt nicht an allen angegebenen Plätzen.`);
  }
  // Assigning only redistributes: no piece loses its Platz, none beyond what exists.
  const verbaut = await verbautJeGegenstand(q, betroffen);
  const alle = betroffen.length
    ? await q.select().from(gegenstaende).where(inListe(gegenstaende.id, betroffen))
    : [];
  for (const g of alle) {
    const summe = (l: PlatzMenge[]) =>
      l.filter((x) => x.gegenstandId === g.id).reduce((s, x) => s + x.anzahl, 0);
    const v = verbaut.get(g.id) ?? 0;
    const fehler =
      platzVerlustFehler(g.name, summe(altMengen), summe(neu)) ??
      zuVielVerteiltFehler(g.name, g.anzahl, v, summe(altMengen), summe(neu));
    if (fehler) throw new WarenUngueltig(fehler);
  }
  const offen = betroffen.length
    ? await offenLaden(q, inListe(ausleihePositionen.gegenstandId, betroffen))
    : [];
  const fehler = await fehlerMitNamen(q, (b) => verliehenFehler(neu, offen, b));
  if (fehler) throw new WarenKonflikt(fehler);
  // Update or remove the other Plätze, then replace the IFCO's own rows.
  for (const x of alt.filter((x) => x.ifcoId !== id)) {
    const danach = neu.find((n) => platzKey(n) === platzKey(x))?.anzahl ?? 0;
    if (danach === x.anzahl) continue;
    if (danach === 0) await q.delete(gegenstandPlaetze).where(eq(gegenstandPlaetze.id, x.id));
    else
      await q
        .update(gegenstandPlaetze)
        .set({ anzahl: danach })
        .where(eq(gegenstandPlaetze.id, x.id));
  }
  await q.delete(gegenstandPlaetze).where(eq(gegenstandPlaetze.ifcoId, id));
  if (positionen.length > 0) {
    await q.insert(gegenstandPlaetze).values(
      positionen.map((p) => ({
        id: randomUUID(),
        gegenstandId: p.gegenstandId,
        lagerortId: null,
        ifcoId: id,
        anzahl: p.anzahl,
      })),
    );
  }
}

async function laufendeAktion(q: Q) {
  const offen = await q.select().from(aufraeumaktionen).where(isNull(aufraeumaktionen.beendetAm));
  return offen.sort((a, b) => b.gestartetAm.getTime() - a.gestartetAm.getTime())[0];
}

/** Throws `WarenUngueltig` unless `sub` belongs to a Mitglied. */
async function organisatorPruefen(q: Q, sub: string): Promise<void> {
  if (!(await gibtEs(q, mitglieder, eq(mitglieder.sub, sub)))) {
    throw new WarenUngueltig('Die organisierende Person ist kein Mitglied.');
  }
}

const kopfWerte = (daten: AusleiheKopfDaten) => ({
  an: daten.an,
  organisiertVon: daten.organisiertVon,
  ausgeliehenAm: new Date(daten.ausgeliehenAm),
  rueckgabeGeplant: daten.rueckgabeGeplant,
  kommentar: daten.kommentar,
});

export function createInventarStore(db: Db): InventarStore {
  return {
    // ----- Kategorien
    async kategorien(mitArchiv) {
      const rows = await db.select().from(inventarKategorien);
      return sortiert(
        rows.filter((k) => mitArchiv || !k.archiviert),
        (k) => k.name,
      );
    },
    async kategorieAnlegen(daten) {
      return db.transaction(async (tx) => {
        const fehler = elternFehler(await tx.select().from(inventarKategorien), daten.parentId);
        if (fehler) throw new WarenUngueltig(fehler);
        const id = randomUUID();
        await tx.insert(inventarKategorien).values({ id, ...daten });
        return id;
      });
    },
    async kategorieAktualisieren(id, daten) {
      return db.transaction(async (tx) => {
        const alle = await tx.select().from(inventarKategorien);
        const bisher = alle.find((k) => k.id === id);
        if (!bisher) return false;
        const fehler =
          zyklusFehler(alle, id, daten.parentId) ??
          (daten.parentId !== bisher.parentId ? elternFehler(alle, daten.parentId) : null);
        if (fehler) throw new WarenUngueltig(fehler);
        await tx.update(inventarKategorien).set(daten).where(eq(inventarKategorien.id, id));
        return true;
      });
    },
    async kategorieLoeschen(id) {
      return db.transaction(async (tx) => {
        if (!(await gibtEs(tx, inventarKategorien, eq(inventarKategorien.id, id)))) return false;
        const verwendet = await Promise.all([
          gibtEs(tx, inventarKategorien, eq(inventarKategorien.parentId, id)),
          gibtEs(tx, gegenstaende, eq(gegenstaende.kategorieId, id)),
        ]);
        if (verwendet.some(Boolean)) throw new WarenKonflikt(verwendetMeldung('Kategorie'));
        await tx.delete(inventarKategorien).where(eq(inventarKategorien.id, id));
        return true;
      });
    },
    async kategorieArchivieren(id, archiviert) {
      return db.transaction(async (tx) => {
        const alle = await tx.select().from(inventarKategorien);
        const kategorie = alle.find((k) => k.id === id);
        if (!kategorie) return false;
        if (!archiviert && alle.find((k) => k.id === kategorie.parentId)?.archiviert) {
          throw new WarenKonflikt(
            'Die übergeordnete Kategorie ist archiviert. Stelle sie zuerst wieder her.',
          );
        }
        await tx
          .update(inventarKategorien)
          .set({ archiviert })
          .where(inArray(inventarKategorien.id, teilbaumIds(alle, id)));
        return true;
      });
    },

    // ----- Gegenstände
    async gegenstaende(mitArchiv) {
      const liste = await gegenstaendeLaden(db);
      return sortiert(
        liste.filter((g) => mitArchiv || !g.archiviert),
        (g) => g.name,
      );
    },
    async gegenstandHolen(id) {
      return (await gegenstaendeLaden(db, id))[0];
    },
    async gegenstandAnlegen({ platz, grund, datum, teile = [], ...daten }, sub) {
      return db.transaction(async (tx) => {
        if (daten.virtuell && daten.teilVon !== null) {
          throw new WarenUngueltig('Ein Teil kann nicht virtuell sein.');
        }
        if (daten.teilVon !== null && teile.length > 0) {
          throw new WarenUngueltig('Ein Teil kann keine Teile haben.');
        }
        let kategorieId = daten.kategorieId;
        if (daten.teilVon !== null) {
          const eltern = await elternMussPassen(tx, null, daten.name, daten.teilVon);
          kategorieId = eltern.kategorieId;
          if (grund === undefined || datum === undefined) {
            const [erster] = (
              await tx
                .select()
                .from(gegenstandBewegungen)
                .where(
                  and(
                    eq(gegenstandBewegungen.gegenstandId, eltern.id),
                    eq(gegenstandBewegungen.art, 'zugang'),
                  ),
                )
            ).sort((x, y) => x.datum.localeCompare(y.datum));
            grund ??= erster ? (erster.grund as (typeof ZUGANG_GRUENDE)[number]) : undefined;
            datum ??= erster?.datum;
          }
        } else {
          if (!kategorieId) throw new WarenUngueltig(KATEGORIE_FEHLT);
          await kategorieMussNutzbarSein(tx, kategorieId);
        }
        const zugangGrund = grund ?? 'gekauft';
        const zugangDatum = datum ?? heuteBerlin();
        if (daten.virtuell && platz) throw new WarenUngueltig(virtuellFehler(daten.name));
        if (platz) {
          await zieleExistieren(tx, [platz]);
          const fehler = zuVielVerteiltFehler(daten.name, daten.anzahl, 0, 0, platz.anzahl);
          if (fehler) throw new WarenUngueltig(fehler);
        }
        const beschriftung = platz || teile.length > 0 ? await beschriftungLaden(tx) : null;
        const neuAnlegen = async (
          werte: GegenstandDaten & { kategorieId: string },
          anzahl: number,
          ziel: PlatzDaten | null,
        ): Promise<string> => {
          const id = randomUUID();
          await tx.insert(gegenstaende).values({ id, ...werte, anzahl });
          await tx.insert(gegenstandBewegungen).values({
            id: randomUUID(),
            gegenstandId: id,
            art: 'zugang',
            grund: zugangGrund,
            anzahl,
            datum: zugangDatum,
            ort: ziel && beschriftung ? beschriftung.platz(ziel) : null,
            erstelltVon: sub,
          });
          if (ziel) {
            await tx.insert(gegenstandPlaetze).values({
              id: randomUUID(),
              gegenstandId: id,
              lagerortId: ziel.lagerortId,
              ifcoId: ziel.ifcoId,
              anzahl: ziel.anzahl,
            });
          }
          return id;
        };
        // kategorieId is resolved above (parent's for a part, validated otherwise).
        const id = await neuAnlegen({ ...daten, kategorieId: kategorieId! }, daten.anzahl, platz);
        if (teile.length > 0) {
          const ziele = teile.flatMap((t) => (t.platz ? [t.platz] : []));
          if (ziele.length > 0) await zieleExistieren(tx, ziele);
          for (const t of teile) {
            const anzahl = daten.anzahl * t.anzahlJe;
            const ziel = t.platz ?? (platz && !daten.virtuell ? platz : null);
            await neuAnlegen(
              {
                name: t.name,
                beschreibung: null,
                kategorieId: kategorieId!,
                teilVon: id,
                virtuell: false,
                anzahlJe: t.anzahlJe,
              },
              anzahl,
              ziel && { lagerortId: ziel.lagerortId, ifcoId: ziel.ifcoId, anzahl },
            );
          }
        }
        return id;
      });
    },
    async gegenstandAktualisieren(id, daten) {
      return db.transaction(async (tx) => {
        const [bisher] = await tx.select().from(gegenstaende).where(eq(gegenstaende.id, id));
        if (!bisher) return false;
        if (daten.virtuell && daten.teilVon !== null) {
          throw new WarenUngueltig('Ein Teil kann nicht virtuell sein.');
        }
        let kategorieId = daten.kategorieId;
        if (daten.teilVon !== null) {
          // A part always lives in its parent's category.
          const eltern =
            daten.teilVon !== bisher.teilVon
              ? await elternMussPassen(tx, id, daten.name, daten.teilVon)
              : (await tx.select().from(gegenstaende).where(eq(gegenstaende.id, daten.teilVon)))[0];
          kategorieId = eltern ? eltern.kategorieId : bisher.kategorieId;
        } else {
          if (!kategorieId) throw new WarenUngueltig(KATEGORIE_FEHLT);
          if (kategorieId !== bisher.kategorieId) await kategorieMussNutzbarSein(tx, kategorieId);
        }
        if (daten.virtuell && !bisher.virtuell) {
          const belegt = await Promise.all([
            gibtEs(tx, gegenstandPlaetze, eq(gegenstandPlaetze.gegenstandId, id)),
            gibtEs(tx, gegenstandVerbaut, eq(gegenstandVerbaut.gegenstandId, id)),
            gibtEs(
              tx,
              ausleihePositionen,
              and(eq(ausleihePositionen.gegenstandId, id), isNull(ausleihePositionen.zurueckAm)),
            ),
          ]);
          if (belegt.some(Boolean)) {
            throw new WarenKonflikt(
              `„${bisher.name}“ hat noch Plätze, fest verbaute Stück oder offene Ausleihen und kann deshalb nicht virtuell werden. Räume sie zuerst weg.`,
            );
          }
        }
        await tx
          .update(gegenstaende)
          .set({ ...daten, kategorieId: kategorieId! })
          .where(eq(gegenstaende.id, id));
        if (kategorieId !== bisher.kategorieId) {
          await tx
            .update(gegenstaende)
            .set({ kategorieId: kategorieId! })
            .where(eq(gegenstaende.teilVon, id));
        }
        return true;
      });
    },
    async gegenstandLoeschen(id) {
      return db.transaction(async (tx) => {
        const [g] = await tx.select().from(gegenstaende).where(eq(gegenstaende.id, id));
        if (!g) return false;
        if (await gibtEs(tx, gegenstaende, eq(gegenstaende.teilVon, id))) {
          throw new WarenKonflikt(`„${g.name}“ hat noch Teile. Löse oder lösche sie zuerst.`);
        }
        const verwendet = await Promise.all([
          gibtEs(tx, gegenstandPlaetze, eq(gegenstandPlaetze.gegenstandId, id)),
          gibtEs(tx, gegenstandVerbaut, eq(gegenstandVerbaut.gegenstandId, id)),
          gibtEs(tx, ausleihePositionen, eq(ausleihePositionen.gegenstandId, id)),
        ]);
        if (verwendet.some(Boolean)) throw new WarenKonflikt(verwendetMeldung('Gegenstand'));
        // The history belongs to the Gegenstand and goes with it.
        await tx.delete(gegenstandBewegungen).where(eq(gegenstandBewegungen.gegenstandId, id));
        await tx.delete(gegenstaende).where(eq(gegenstaende.id, id));
        return true;
      });
    },
    async gegenstandArchivieren(id, archiviert) {
      return db.transaction(async (tx) => {
        const [g] = await tx.select().from(gegenstaende).where(eq(gegenstaende.id, id));
        if (!g) return false;
        if (!archiviert && g.teilVon !== null) {
          const [eltern] = await tx
            .select()
            .from(gegenstaende)
            .where(eq(gegenstaende.id, g.teilVon));
          if (eltern?.archiviert) {
            throw new WarenKonflikt(
              'Der übergeordnete Gegenstand ist archiviert. Stelle ihn zuerst wieder her.',
            );
          }
        }
        if (!archiviert) {
          const [k] = await tx
            .select()
            .from(inventarKategorien)
            .where(eq(inventarKategorien.id, g.kategorieId));
          if (k?.archiviert) {
            throw new WarenKonflikt('Die Kategorie ist archiviert. Stelle sie zuerst wieder her.');
          }
        }
        await tx.update(gegenstaende).set({ archiviert }).where(eq(gegenstaende.id, id));
        // Archiving a parent archives its parts with it.
        if (archiviert) {
          await tx.update(gegenstaende).set({ archiviert }).where(eq(gegenstaende.teilVon, id));
        }
        return true;
      });
    },
    async bewegungen(gegenstandId) {
      if (!(await gibtEs(db, gegenstaende, eq(gegenstaende.id, gegenstandId)))) return undefined;
      const rows = await db
        .select()
        .from(gegenstandBewegungen)
        .where(eq(gegenstandBewegungen.gegenstandId, gegenstandId));
      const subs = [...new Set(rows.map((b) => b.erstelltVon))];
      const personen = subs.length
        ? await db.select().from(mitglieder).where(inListe(mitglieder.sub, subs))
        : [];
      return rows
        .map((b) => ({ ...b, ersteller: mitgliedVon(b.erstelltVon, personen) }))
        .sort(
          (a, b) =>
            b.datum.localeCompare(a.datum) || b.erstelltAm.getTime() - a.erstelltAm.getTime(),
        );
    },
    async bewegungBuchen(gegenstandId, daten, sub) {
      return db.transaction(async (tx) => {
        const [g] = await tx.select().from(gegenstaende).where(eq(gegenstaende.id, gegenstandId));
        if (!g) return undefined;
        if (g.archiviert) throw new WarenUngueltig('Der Gegenstand ist archiviert.');
        const plaetze = await tx
          .select()
          .from(gegenstandPlaetze)
          .where(eq(gegenstandPlaetze.gegenstandId, gegenstandId));
        const verbaut = await tx
          .select()
          .from(gegenstandVerbaut)
          .where(eq(gegenstandVerbaut.gegenstandId, gegenstandId));
        const gleich = (x: PlatzZiel, z: PlatzZiel) => zielKey(x) === zielKey(z);
        let ort: string | null = null;
        if (g.virtuell && (daten.art === 'zugang' ? daten.nach : daten.von.art !== 'ohnePlatz')) {
          throw new WarenUngueltig(virtuellFehler(g.name));
        }
        if (daten.art === 'zugang') {
          if (daten.nach) {
            await zieleExistieren(tx, [daten.nach]);
            ort = (await beschriftungLaden(tx)).platz(daten.nach);
            const da = plaetze.find((p) => gleich(p, daten.nach!));
            if (da) {
              await tx
                .update(gegenstandPlaetze)
                .set({ anzahl: da.anzahl + daten.anzahl })
                .where(eq(gegenstandPlaetze.id, da.id));
            } else {
              await tx.insert(gegenstandPlaetze).values({
                id: randomUUID(),
                gegenstandId,
                lagerortId: daten.nach.lagerortId,
                ifcoId: daten.nach.ifcoId,
                anzahl: daten.anzahl,
              });
            }
          }
        } else {
          if (daten.anzahl > g.anzahl) {
            throw new WarenUngueltig(`Von „${g.name}“ gibt es nur ${g.anzahl}.`);
          }
          const von = daten.von;
          if (von.art === 'ohnePlatz') {
            const frei = ohnePlatz({ anzahl: g.anzahl, plaetze, verbaut });
            if (daten.anzahl > frei) {
              throw new WarenUngueltig(
                `Ohne Platz ${frei === 1 ? 'ist nur 1 Stück' : `sind nur ${frei} Stück`}. Wähle den Platz, von dem sie weggehen.`,
              );
            }
          } else if (von.art === 'platz') {
            const da = plaetze.find((p) => gleich(p, von));
            ort = (await beschriftungLaden(tx)).platz(von);
            if (!da || da.anzahl < daten.anzahl) {
              throw new WarenUngueltig(
                `An „${ort}“ ${da ? `liegen nur ${da.anzahl}` : 'liegt nichts davon'}.`,
              );
            }
            const offen = await offenLaden(tx, eq(ausleihePositionen.gegenstandId, gegenstandId));
            const neu = plaetze
              .map((p) => alsMenge(gegenstandId, p))
              .map((p) => (gleich(p, von) ? { ...p, anzahl: p.anzahl - daten.anzahl } : p));
            const fehler = await fehlerMitNamen(tx, (b) => verliehenFehler(neu, offen, b));
            if (fehler) throw new WarenKonflikt(fehler);
            if (da.anzahl === daten.anzahl) {
              await tx.delete(gegenstandPlaetze).where(eq(gegenstandPlaetze.id, da.id));
            } else {
              await tx
                .update(gegenstandPlaetze)
                .set({ anzahl: da.anzahl - daten.anzahl })
                .where(eq(gegenstandPlaetze.id, da.id));
            }
          } else {
            const da = verbaut.find((v) => v.ort === von.ort);
            if (!da || da.anzahl < daten.anzahl) {
              throw new WarenUngueltig(
                `Fest verbaut „${von.ort}“ ${da ? `sind nur ${da.anzahl}` : 'gibt es nicht'}.`,
              );
            }
            ort = `fest verbaut: ${von.ort}`;
            if (da.anzahl === daten.anzahl) {
              await tx.delete(gegenstandVerbaut).where(eq(gegenstandVerbaut.id, da.id));
            } else {
              await tx
                .update(gegenstandVerbaut)
                .set({ anzahl: da.anzahl - daten.anzahl })
                .where(eq(gegenstandVerbaut.id, da.id));
            }
          }
        }
        const anzahl = g.anzahl + (daten.art === 'zugang' ? daten.anzahl : -daten.anzahl);
        await tx.update(gegenstaende).set({ anzahl }).where(eq(gegenstaende.id, gegenstandId));
        const id = randomUUID();
        await tx.insert(gegenstandBewegungen).values({
          id,
          gegenstandId,
          art: daten.art,
          grund: daten.grund,
          anzahl: daten.anzahl,
          datum: daten.datum,
          kommentar: daten.kommentar,
          ort,
          erstelltVon: sub,
        });
        return id;
      });
    },
    async bewegungLoeschen(gegenstandId, bewegungId) {
      return db.transaction(async (tx) => {
        const [b] = await tx
          .select()
          .from(gegenstandBewegungen)
          .where(
            and(
              eq(gegenstandBewegungen.id, bewegungId),
              eq(gegenstandBewegungen.gegenstandId, gegenstandId),
            ),
          );
        if (!b) return false;
        const [g] = await tx.select().from(gegenstaende).where(eq(gegenstaende.id, gegenstandId));
        if (!g) return false;
        if (g.archiviert) throw new WarenUngueltig('Der Gegenstand ist archiviert.');
        // A removed Abgang brings the pieces back without a Platz; a removed Zugang takes them away.
        const anzahl = g.anzahl + (b.art === 'zugang' ? -b.anzahl : b.anzahl);
        if (anzahl < 0) {
          throw new WarenKonflikt('Danach gäbe es weniger als 0 Stück. Lösche zuerst die Abgänge.');
        }
        if (b.art === 'zugang') {
          const [plaetze, verbaut] = await Promise.all([
            tx
              .select()
              .from(gegenstandPlaetze)
              .where(eq(gegenstandPlaetze.gegenstandId, gegenstandId)),
            tx
              .select()
              .from(gegenstandVerbaut)
              .where(eq(gegenstandVerbaut.gegenstandId, gegenstandId)),
          ]);
          const summe = [...plaetze, ...verbaut].reduce((s, p) => s + p.anzahl, 0);
          const fehler = sollZuKleinFehler(anzahl, g.anzahl, summe);
          if (fehler) throw new WarenKonflikt(fehler);
        }
        await tx.delete(gegenstandBewegungen).where(eq(gegenstandBewegungen.id, bewegungId));
        await tx.update(gegenstaende).set({ anzahl }).where(eq(gegenstaende.id, gegenstandId));
        return true;
      });
    },
    async gegenstandPlaetzeSetzen(id, plaetze, verbaut) {
      return db.transaction(async (tx) => {
        const [g] = await tx.select().from(gegenstaende).where(eq(gegenstaende.id, id));
        if (!g) return false;
        if (g.archiviert) throw new WarenUngueltig('Der Gegenstand ist archiviert.');
        if (g.virtuell && (plaetze.length > 0 || (verbaut?.length ?? 0) > 0)) {
          throw new WarenUngueltig(virtuellFehler(g.name));
        }
        const bisher = await tx
          .select()
          .from(gegenstandPlaetze)
          .where(eq(gegenstandPlaetze.gegenstandId, id));
        await zieleExistieren(tx, plaetze, bisher);
        const summe = (l: { anzahl: number }[]) => l.reduce((s, p) => s + p.anzahl, 0);
        const verbautBisher = summe(
          await tx.select().from(gegenstandVerbaut).where(eq(gegenstandVerbaut.gegenstandId, id)),
        );
        const zuViel = zuVielVerteiltFehler(
          g.name,
          g.anzahl,
          verbaut ? summe(verbaut) : verbautBisher,
          summe(bisher),
          summe(plaetze),
          verbautBisher,
        );
        if (zuViel) throw new WarenUngueltig(zuViel);
        const offen = await offenLaden(tx, eq(ausleihePositionen.gegenstandId, id));
        const neu = plaetze.map((p) => alsMenge(id, p));
        const fehler = await fehlerMitNamen(tx, (b) => verliehenFehler(neu, offen, b));
        if (fehler) throw new WarenKonflikt(fehler);
        await tx.delete(gegenstandPlaetze).where(eq(gegenstandPlaetze.gegenstandId, id));
        if (plaetze.length > 0) {
          await tx.insert(gegenstandPlaetze).values(
            plaetze.map((p) => ({
              id: randomUUID(),
              gegenstandId: id,
              lagerortId: p.lagerortId,
              ifcoId: p.ifcoId,
              anzahl: p.anzahl,
            })),
          );
        }
        if (verbaut) {
          await tx.delete(gegenstandVerbaut).where(eq(gegenstandVerbaut.gegenstandId, id));
          if (verbaut.length > 0) {
            await tx.insert(gegenstandVerbaut).values(
              verbaut.map((v) => ({
                id: randomUUID(),
                gegenstandId: id,
                ort: v.ort,
                anzahl: v.anzahl,
              })),
            );
          }
        }
        return true;
      });
    },

    // ----- IFCO-Typen
    async ifcoTypen(mitArchiv) {
      const rows = await db.select().from(ifcoTypen);
      return sortiert(
        rows.filter((t) => mitArchiv || !t.archiviert),
        (t) => t.name,
      );
    },
    async ifcoTypAnlegen(daten) {
      const id = randomUUID();
      await db.insert(ifcoTypen).values({ id, ...daten });
      return id;
    },
    async ifcoTypAktualisieren(id, daten) {
      return db.transaction(async (tx) => {
        const [bisher] = await tx.select().from(ifcoTypen).where(eq(ifcoTypen.id, id));
        if (!bisher) return false;
        if (bisher.grundflaeche !== daten.grundflaeche || bisher.hoeheCm !== daten.hoeheCm) {
          const stehend = await tx
            .select()
            .from(ifcos)
            .where(and(eq(ifcos.typId, id), eq(ifcos.archiviert, false)));
          const ortIds = [...new Set(stehend.flatMap((i) => (i.lagerortId ? [i.lagerortId] : [])))];
          const orte = ortIds.length
            ? await tx.select().from(lagerorte).where(inListe(lagerorte.id, ortIds))
            : [];
          for (const ort of orte) {
            const masse = ifcoPlatzMasse(ort);
            if (!masse) continue;
            const fehler = await ifcoPlatzPruefen(tx, ort, masse, {
              typen: new Map([[id, daten]]),
            });
            if (fehler) throw new WarenUngueltig(fehler);
          }
        }
        await tx.update(ifcoTypen).set(daten).where(eq(ifcoTypen.id, id));
        return true;
      });
    },
    async ifcoTypLoeschen(id) {
      return db.transaction(async (tx) => {
        if (!(await gibtEs(tx, ifcoTypen, eq(ifcoTypen.id, id)))) return false;
        if (await gibtEs(tx, ifcos, eq(ifcos.typId, id))) {
          throw new WarenKonflikt(verwendetMeldung('IFCO-Typ'));
        }
        await tx.delete(ifcoTypen).where(eq(ifcoTypen.id, id));
        return true;
      });
    },
    async ifcoTypArchivieren(id, archiviert) {
      return db.transaction(async (tx) => {
        if (!(await gibtEs(tx, ifcoTypen, eq(ifcoTypen.id, id)))) return false;
        await tx.update(ifcoTypen).set({ archiviert }).where(eq(ifcoTypen.id, id));
        return true;
      });
    },

    // ----- IFCOs
    async ifcos(mitArchiv) {
      const liste = await ifcosLaden(db);
      return sortiert(
        liste.filter((i) => mitArchiv || !i.archiviert),
        (i) => i.name,
      );
    },
    async ifcoHolen(id) {
      return (await ifcosLaden(db, id))[0];
    },
    async ifcoAnlegen({ inhalt = [], ...daten }) {
      return db.transaction(async (tx) => {
        if (daten.lagerortId !== null) {
          await zieleExistieren(tx, [{ lagerortId: daten.lagerortId, ifcoId: null }]);
        }
        if (daten.typId !== null) await typMussNutzbarSein(tx, daten.typId);
        await passtAufPlatz(tx, null, daten.name, daten.typId, daten.lagerortId);
        const id = randomUUID();
        await tx.insert(ifcos).values({ id, ...daten });
        if (inhalt.length > 0) await inhaltSetzen(tx, id, inhalt);
        return id;
      });
    },
    async ifcoAktualisieren(id, daten) {
      return db.transaction(async (tx) => {
        const [bisher] = await tx.select().from(ifcos).where(eq(ifcos.id, id));
        if (!bisher) return false;
        if (daten.lagerortId !== null && daten.lagerortId !== bisher.lagerortId) {
          await zieleExistieren(tx, [{ lagerortId: daten.lagerortId, ifcoId: null }]);
        }
        if (daten.typId !== null && daten.typId !== bisher.typId) {
          await typMussNutzbarSein(tx, daten.typId);
        }
        // An archived IFCO takes no space; it is checked again when it is restored.
        if (
          !bisher.archiviert &&
          (daten.lagerortId !== bisher.lagerortId || daten.typId !== bisher.typId)
        ) {
          await passtAufPlatz(tx, id, daten.name, daten.typId, daten.lagerortId);
        }
        await tx.update(ifcos).set(daten).where(eq(ifcos.id, id));
        return true;
      });
    },
    async ifcoLoeschen(id) {
      return db.transaction(async (tx) => {
        if (!(await gibtEs(tx, ifcos, eq(ifcos.id, id)))) return false;
        const verwendet = await Promise.all([
          gibtEs(tx, gegenstandPlaetze, eq(gegenstandPlaetze.ifcoId, id)),
          gibtEs(tx, ausleihePositionen, eq(ausleihePositionen.ifcoId, id)),
        ]);
        if (verwendet.some(Boolean)) throw new WarenKonflikt(verwendetMeldung('IFCO'));
        await tx.delete(aufraeumIfcos).where(eq(aufraeumIfcos.ifcoId, id));
        await tx.delete(ifcos).where(eq(ifcos.id, id));
        return true;
      });
    },
    async ifcoArchivieren(id, archiviert) {
      return db.transaction(async (tx) => {
        const [ifco] = await tx.select().from(ifcos).where(eq(ifcos.id, id));
        if (!ifco) return false;
        if (archiviert) {
          const offen = await offenLaden(tx, eq(ausleihePositionen.ifcoId, id));
          if (offen.length > 0) {
            throw new WarenKonflikt(
              `Aus der IFCO ist noch etwas verliehen oder vorgemerkt${blockiertVon(offen)}. Nimm es zuerst zurück.`,
            );
          }
          if (await gibtEs(tx, gegenstandPlaetze, eq(gegenstandPlaetze.ifcoId, id))) {
            throw new WarenKonflikt('Die IFCO ist nicht leer. Räume sie zuerst aus.');
          }
        } else if (ifco.lagerortId !== null) {
          const [ort] = await tx.select().from(lagerorte).where(eq(lagerorte.id, ifco.lagerortId));
          if (ort?.archiviert) {
            throw new WarenKonflikt('Der Lagerort ist archiviert. Stelle ihn zuerst wieder her.');
          }
          await passtAufPlatz(tx, id, ifco.name, ifco.typId, ifco.lagerortId);
        }
        await tx.update(ifcos).set({ archiviert }).where(eq(ifcos.id, id));
        return true;
      });
    },
    async ifcoPlatzSetzen(id, lagerortId) {
      return db.transaction(async (tx) => {
        const [ifco] = await tx.select().from(ifcos).where(eq(ifcos.id, id));
        if (!ifco) return false;
        if (ifco.archiviert) throw new WarenUngueltig('Die IFCO ist archiviert.');
        if (lagerortId !== null && lagerortId !== ifco.lagerortId) {
          await zieleExistieren(tx, [{ lagerortId, ifcoId: null }]);
          await passtAufPlatz(tx, id, ifco.name, ifco.typId, lagerortId);
        }
        await tx.update(ifcos).set({ lagerortId }).where(eq(ifcos.id, id));
        return true;
      });
    },
    async ifcoInhaltSetzen(id, positionen) {
      return db.transaction(async (tx) => {
        const [ifco] = await tx.select().from(ifcos).where(eq(ifcos.id, id));
        if (!ifco) return false;
        if (ifco.archiviert) throw new WarenUngueltig('Die IFCO ist archiviert.');
        await inhaltSetzen(tx, id, positionen);
        return true;
      });
    },

    // ----- Ausleihen
    async ausleihen(nurOffen) {
      const liste = await ausleihenLaden(db);
      return liste.filter((a) => !nurOffen || !a.erledigt);
    },
    async ausleiheHolen(id) {
      return (await ausleihenLaden(db, id))[0];
    },
    async ausleiheAnlegen(daten, sub) {
      return db.transaction(async (tx) => {
        await positionenPruefen(tx, daten.positionen, daten);
        await organisatorPruefen(tx, daten.organisiertVon);
        const id = randomUUID();
        await tx.insert(ausleihen).values({ id, ...kopfWerte(daten), erstelltVon: sub });
        await tx
          .insert(ausleihePositionen)
          .values(daten.positionen.map((p) => positionWerte(id, p)));
        return id;
      });
    },
    async ausleiheAktualisieren(id, { positionen, ...daten }) {
      return db.transaction(async (tx) => {
        if (!(await gibtEs(tx, ausleihen, eq(ausleihen.id, id)))) return false;
        await organisatorPruefen(tx, daten.organisiertVon);
        const alle = await tx
          .select()
          .from(ausleihePositionen)
          .where(eq(ausleihePositionen.ausleiheId, id));
        beginnVorRueckgabePruefen(new Date(daten.ausgeliehenAm), alle);
        const eigene = alle.filter((p) => p.zurueckAm === null);
        if (positionen) {
          beendetPruefen(alle);
          if (positionen.length === 0 && eigene.length === alle.length) {
            throw new WarenUngueltig('Bitte gib mindestens eine Position an.');
          }
          if (positionen.length > 0) {
            await positionenPruefen(tx, positionen, daten, { ohneAusleiheId: id });
          }
          if (eigene.length > 0) {
            await tx.delete(ausleihePositionen).where(
              inListe(
                ausleihePositionen.id,
                eigene.map((p) => p.id),
              ),
            );
          }
          if (positionen.length > 0) {
            await tx.insert(ausleihePositionen).values(positionen.map((p) => positionWerte(id, p)));
          }
        } else if (eigene.length > 0) {
          // The new period must still fit for the Ausleihe's own open positions (returned ones occupy nothing).
          await positionenPruefen(
            tx,
            eigene.map((p) => ({ ...p, ganzeIfco: undefined })),
            daten,
            { ohneAusleiheId: id, vollstaendig: false },
          );
        }
        await tx.update(ausleihen).set(kopfWerte(daten)).where(eq(ausleihen.id, id));
        return true;
      });
    },
    async ausleiheRueckgabe(id, positionIds, zurueckAm) {
      return db.transaction(async (tx) => {
        const [ausleihe] = await tx.select().from(ausleihen).where(eq(ausleihen.id, id));
        if (!ausleihe) return false;
        const rows = await tx
          .select()
          .from(ausleihePositionen)
          .where(
            and(eq(ausleihePositionen.ausleiheId, id), inListe(ausleihePositionen.id, positionIds)),
          );
        if (rows.length !== positionIds.length || rows.some((p) => p.zurueckAm !== null)) {
          throw new WarenUngueltig(
            'Eine Position gehört nicht zu dieser Ausleihe oder ist schon zurückgegeben.',
          );
        }
        const zeitpunkt = new Date(zurueckAm);
        if (zeitpunkt < ausleihe.ausgeliehenAm) {
          throw new WarenUngueltig('Die Rückgabe kann nicht vor der Ausleihe liegen.');
        }
        await tx
          .update(ausleihePositionen)
          .set({ zurueckAm: zeitpunkt })
          .where(inListe(ausleihePositionen.id, positionIds));
        return true;
      });
    },
    async ausleiheLoeschen(id) {
      return db.transaction(async (tx) => {
        if (!(await gibtEs(tx, ausleihen, eq(ausleihen.id, id)))) return false;
        await tx.delete(ausleihePositionen).where(eq(ausleihePositionen.ausleiheId, id));
        await tx.delete(ausleihen).where(eq(ausleihen.id, id));
        return true;
      });
    },

    // ----- Aufräumen
    async aufraeumen() {
      const aktion = await laufendeAktion(db);
      if (!aktion) return null;
      const fertig = await db
        .select()
        .from(aufraeumIfcos)
        .where(eq(aufraeumIfcos.aktionId, aktion.id));
      const subs = [...new Set([aktion.gestartetVon, ...fertig.map((f) => f.fertigVon)])];
      const personen = await db.select().from(mitglieder).where(inListe(mitglieder.sub, subs));
      return {
        id: aktion.id,
        gestartetAm: aktion.gestartetAm,
        gestartetVon: mitgliedVon(aktion.gestartetVon, personen),
        fertig: fertig.map((f) => ({
          ifcoId: f.ifcoId,
          fertigAm: f.fertigAm,
          von: mitgliedVon(f.fertigVon, personen),
        })),
      };
    },
    async aufraeumenStarten(sub) {
      return db.transaction(async (tx) => {
        await sperreBeruehren(tx, 'aufraeumaktion');
        if (await laufendeAktion(tx)) throw new WarenKonflikt('Es läuft schon eine Aufräumaktion.');
        const id = randomUUID();
        await tx.insert(aufraeumaktionen).values({ id, gestartetVon: sub });
        return id;
      });
    },
    async aufraeumenBeenden(sub) {
      return db.transaction(async (tx) => {
        const aktion = await laufendeAktion(tx);
        if (!aktion) return false;
        await tx
          .update(aufraeumaktionen)
          .set({ beendetAm: new Date(), beendetVon: sub })
          .where(eq(aufraeumaktionen.id, aktion.id));
        return true;
      });
    },
    async aufraeumIfcoSetzen(ifcoId, fertig, sub) {
      return db.transaction(async (tx) => {
        const [ifco] = await tx.select().from(ifcos).where(eq(ifcos.id, ifcoId));
        if (!ifco) return false;
        const aktion = await laufendeAktion(tx);
        if (!aktion) throw new WarenKonflikt('Es läuft gerade keine Aufräumaktion.');
        const hier = and(eq(aufraeumIfcos.aktionId, aktion.id), eq(aufraeumIfcos.ifcoId, ifcoId));
        if (!fertig) {
          await tx.delete(aufraeumIfcos).where(hier);
          return true;
        }
        if (ifco.archiviert) throw new WarenUngueltig('Die IFCO ist archiviert.');
        if (!(await gibtEs(tx, aufraeumIfcos, hier))) {
          await tx
            .insert(aufraeumIfcos)
            .values({ id: randomUUID(), aktionId: aktion.id, ifcoId, fertigVon: sub });
        }
        return true;
      });
    },
  };
}
