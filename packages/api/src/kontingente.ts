import { randomUUID } from 'node:crypto';
import { asc, eq, inArray } from 'drizzle-orm';
import {
  formatEuro,
  kontingentAbschlussBetragCent,
  KONTINGENT_FRIST_FEHLER,
  kassenzaehlungOffen,
  kontingentStand,
  type KontingentAbschlussEingabe,
  type KontingentArt,
  type KontingentEingabe,
  type KontingentEintragEingabe,
  type KontingentStand,
  type KontingentStornoEingabe,
  type KontingentUebersichtStatus,
} from '@c4/shared';
import type { Db } from './db/client';
import { sperreBeruehren } from './db/sperren';
import {
  eventKategorien,
  events,
  finRechnungen,
  kontingentAbschluesse,
  kontingentBetraege,
  kontingentEintraege,
  kontingentRechnungsentwuerfe,
  kontingentEntwurfGestellt,
  kontingentEntwurfVerworfen,
  kontingentTasten,
  kontingente,
  type KontingentAbschlussRow,
  type KontingentBetragRow,
  type KontingentEintragRow,
  type KontingentRechnungsentwurfRow,
  type KontingentRow,
  type KontingentTasteRow,
} from './db/schema';
import { mitWiederholung } from './db/wiederholung';

// Getränke-Kontingente (see docs/kontingente.md): sub-ledger without journal bookings. Everything
// is only ever inserted (a correction is a Storno row) except the list of preset amounts. DSQL has
// no row locks, so check-then-insert steps touch a `sperren` key first (see `db/sperren.ts`).

/** The input is invalid in the current state (maps to 400). */
export class KontingentUngueltig extends Error {}
/** The change collides with existing data (maps to 409); `details` go into the response body. */
export class KontingentKonflikt extends Error {
  constructor(
    message: string,
    readonly details?: { restCent?: number; betragCent?: number },
  ) {
    super(message);
  }
}

export interface KontingentEventInfo {
  id: string;
  /** The Kategorie's name when the event has no title. */
  titel: string;
  beginn: Date;
  ende: Date;
  abgesagt: boolean;
}

export type KontingentStandRow = KontingentStand<KontingentAbschlussRow>;

/** A Rechnung issued from the noted draft. */
export interface KontingentRechnung {
  id: string;
  nummer: string;
}

/** What became of the noted Rechnungsentwurf: still an open draft, or already an issued Rechnung. */
export interface KontingentEntwurf {
  /** Null once the Rechnung is issued. */
  entwurfId: string | null;
  rechnung: KontingentRechnung | null;
}

export interface KontingentMitStand {
  row: KontingentRow;
  stand: KontingentStandRow;
  /** Open Rechnungsentwurf of the valid Abschluss; null if none or already issued. */
  rechnungsentwurfId: string | null;
  /** Rechnung issued from the draft of the valid Abschluss. */
  rechnung: KontingentRechnung | null;
  /** How many Rechnungen of the valid Abschluss were reversed by a Stornorechnung. */
  stornierteRechnungen: number;
}

export interface KontingentDetail extends KontingentMitStand {
  /** Chronological, Storno rows included. */
  eintraege: KontingentEintragRow[];
  abschluesse: KontingentAbschlussRow[];
  /** Rechnungsentwurf (open or issued) per Abschluss id. */
  entwuerfe: Map<string, KontingentEntwurf>;
  event: KontingentEventInfo;
  /** The chosen amount buttons in display order. */
  tasten: KontingentTasteRow[];
}

export interface KontingentUebersichtZeile extends KontingentMitStand {
  event: KontingentEventInfo;
}

export interface KontingentErgebnis {
  id: string;
  wiederholt?: boolean;
}

export interface KontingentStoreBetrag {
  bezeichnung: string | null;
  betragCent: number;
}

export interface KontingentStore {
  betraege(): Promise<KontingentBetragRow[]>;
  /** Replaces the whole list in one transaction; the order of `liste` is the position. */
  betraegeErsetzen(liste: readonly KontingentStoreBetrag[]): Promise<void>;
  /**
   * Replaces the amount buttons of an open Kontingent. Every button must be in the current list or already
   * in the Kontingent. Undefined for an unknown Kontingent; throws KontingentKonflikt (closed) / KontingentUngueltig.
   */
  tastenErsetzen(
    kontingentId: string,
    tasten: readonly KontingentStoreBetrag[],
  ): Promise<{ id: string } | undefined>;
  /** The Kontingente of an event, oldest first. */
  fuerEvent(eventId: string): Promise<KontingentMitStand[]>;
  /** Whether the event has any Kontingent (blocks deleting the event). */
  eventHatKontingente(eventId: string): Promise<boolean>;
  kontingent(id: string): Promise<KontingentDetail | undefined>;
  /**
   * Creates the Kontingent (with the first Einzahlung of a Vorauszahlung). Throws KontingentUngueltig for an
   * unknown event, KontingentKonflikt for a cancelled one.
   */
  anlegen(eingabe: KontingentEingabe, sub: string): Promise<KontingentErgebnis>;
  /** Undefined for an unknown Kontingent. Throws KontingentKonflikt (closed, beyond the Rest) / KontingentUngueltig. */
  eintragAnlegen(
    kontingentId: string,
    eingabe: KontingentEintragEingabe,
    sub: string,
  ): Promise<KontingentErgebnis | undefined>;
  /** Undefined for an unknown entry. */
  eintragStornieren(
    eintragId: string,
    eingabe: KontingentStornoEingabe,
    sub: string,
  ): Promise<KontingentErgebnis | undefined>;
  /** Undefined for an unknown Kontingent. */
  abschliessen(
    kontingentId: string,
    eingabe: KontingentAbschlussEingabe,
    sub: string,
  ): Promise<KontingentErgebnis | undefined>;
  /** Undefined for an unknown Abschluss. */
  abschlussStornieren(
    abschlussId: string,
    eingabe: KontingentStornoEingabe,
    sub: string,
  ): Promise<KontingentErgebnis | undefined>;
  /** All Kontingente of all events, newest event first. */
  uebersicht(status: KontingentUebersichtStatus): Promise<KontingentUebersichtZeile[]>;
  /** Notes the draft of the valid Per-Rechnung Abschluss. Throws KontingentKonflikt when it is not valid or has one. */
  rechnungsentwurfVermerken(
    kontingentId: string,
    abschlussId: string,
    entwurfId: string,
    sub: string,
  ): Promise<void>;
  /** A Rechnungsentwurf was discarded: its Vermerk no longer counts (no-op without Vermerk). */
  rechnungsentwurfVerworfen(entwurfId: string, sub: string): Promise<void>;
}

export const KONTINGENT_ABGESCHLOSSEN =
  'Das Kontingent ist abgeschlossen. Hebe den Abschluss zuerst auf.';
export const KONTINGENT_EVENT_ABGESAGT =
  'Das Event ist abgesagt. Es lässt sich kein Kontingent mehr anlegen.';
export const KONTINGENT_TASTE_FEHLT =
  'Mindestens ein Betrag steht nicht mehr in den Vorgaben der Finanzen. Bitte lade die Seite neu.';
export const KONTINGENT_EVENT_FEHLT = 'Das Event gibt es nicht.';
export const KONTINGENT_STAND_GEAENDERT =
  'Der Stand hat sich geändert. Bitte prüfe den Betrag und versuche es noch einmal.';
export const EINTRAG_SCHON_STORNIERT = 'Der Eintrag ist bereits storniert.';
export const ABSCHLUSS_SCHON_STORNIERT = 'Der Abschluss ist bereits aufgehoben.';
export const STORNO_NICHT_STORNIERBAR = 'Ein Storno kann nicht storniert werden.';
export const KONTINGENT_HAT_ENTWURF =
  'Zu diesem Abschluss gibt es schon einen Rechnungsentwurf. Der Abschluss lässt sich nicht mehr aufheben.';
export const KONTINGENT_HAT_RECHNUNG =
  'Zu diesem Abschluss ist schon eine Rechnung gestellt. Der Abschluss lässt sich nicht mehr aufheben.';
export const KONTINGENT_SCHON_ENTWURF = 'Zu diesem Abschluss gibt es schon einen Rechnungsentwurf.';
export const KONTINGENT_SCHON_GESTELLT = 'Zu diesem Abschluss ist schon eine Rechnung gestellt.';
export const KONTINGENT_RECHNUNG_NULL =
  'Über 0,00 € gibt es keine Rechnung. Schließe das Kontingent mit „Bar bezahlt“ ab.';
export const KONTINGENT_ABSCHLUSS_NICHT_RECHNUNG =
  'Das Kontingent ist nicht „per Rechnung“ abgeschlossen.';

const ueberzug = (restCent: number) =>
  new KontingentKonflikt(
    restCent > 0
      ? `Es sind nur noch ${formatEuro(restCent)} übrig.`
      : 'Die Vorauszahlung ist aufgebraucht.',
    { restCent },
  );

// ----- Pure checks and rows (shared with the fake)

/** The Stand of loaded rows. */
export const standVon = (
  eintraege: readonly KontingentEintragRow[],
  abschluesse: readonly KontingentAbschlussRow[],
): KontingentStandRow => kontingentStand(eintraege, abschluesse);

/** Checks a new entry; throws when it is not allowed now. */
export function eintragPruefen(
  art: KontingentArt,
  eingabe: Pick<KontingentEintragEingabe, 'typ' | 'betragCent'>,
  stand: KontingentStandRow,
): void {
  if (stand.abschluss) throw new KontingentKonflikt(KONTINGENT_ABGESCHLOSSEN);
  if (art === 'nachtraeglich' && eingabe.typ === 'einzahlung') {
    throw new KontingentUngueltig('Ein nachträgliches Kontingent hat keine Einzahlung.');
  }
  if (
    art === 'vorauszahlung' &&
    eingabe.typ === 'verbrauch' &&
    eingabe.betragCent > stand.restCent
  ) {
    throw ueberzug(stand.restCent);
  }
}

/** Checks the reversal of an entry (`original` is the entry, `eintraege` all entries of the Kontingent). */
export function eintragStornoPruefen(
  art: KontingentArt,
  original: KontingentEintragRow,
  eintraege: readonly KontingentEintragRow[],
  stand: KontingentStandRow,
): void {
  if (original.stornoVon !== null) throw new KontingentKonflikt(STORNO_NICHT_STORNIERBAR);
  if (eintraege.some((e) => e.stornoVon === original.id)) {
    throw new KontingentKonflikt(EINTRAG_SCHON_STORNIERT);
  }
  if (stand.abschluss) throw new KontingentKonflikt(KONTINGENT_ABGESCHLOSSEN);
  // Reversing an Einzahlung must not take the Rest below 0.
  if (
    art === 'vorauszahlung' &&
    original.typ === 'einzahlung' &&
    stand.restCent - original.betragCent < 0
  ) {
    throw ueberzug(stand.restCent);
  }
}

/** Checks an Abschluss and returns the amount it carries. */
export function abschlussPruefen(
  art: KontingentArt,
  eingabe: Pick<KontingentAbschlussEingabe, 'art' | 'erwartetCent'>,
  stand: KontingentStandRow,
): number {
  if (stand.abschluss) throw new KontingentKonflikt(KONTINGENT_ABGESCHLOSSEN);
  const betragCent = kontingentAbschlussBetragCent(art, eingabe.art, stand);
  if (betragCent === null)
    throw new KontingentUngueltig('Diese Art des Abschlusses passt nicht zum Kontingent.');
  if (betragCent !== eingabe.erwartetCent) {
    throw new KontingentKonflikt(KONTINGENT_STAND_GEAENDERT, {
      restCent: stand.restCent,
      betragCent,
    });
  }
  if (eingabe.art === 'rechnung' && betragCent === 0) {
    throw new KontingentUngueltig(KONTINGENT_RECHNUNG_NULL);
  }
  return betragCent;
}

/** Checks the reversal of an Abschluss. */
export function abschlussStornoPruefen(
  original: KontingentAbschlussRow,
  abschluesse: readonly KontingentAbschlussRow[],
  entwuerfe: ReadonlyMap<string, KontingentEntwurf>,
): void {
  if (original.stornoVon !== null) throw new KontingentKonflikt(STORNO_NICHT_STORNIERBAR);
  if (abschluesse.some((a) => a.stornoVon === original.id)) {
    throw new KontingentKonflikt(ABSCHLUSS_SCHON_STORNIERT);
  }
  const entwurf = entwuerfe.get(original.id);
  if (entwurf) {
    throw new KontingentKonflikt(
      entwurf.rechnung ? KONTINGENT_HAT_RECHNUNG : KONTINGENT_HAT_ENTWURF,
    );
  }
}

export const kontingentZeile = (
  eingabe: KontingentEingabe,
  sub: string,
  jetzt: Date,
): KontingentRow => ({
  id: randomUUID(),
  eventId: eingabe.eventId,
  art: eingabe.art,
  mitgliedSub: eingabe.mitgliedSub,
  externName: eingabe.externName,
  notiz: eingabe.notiz,
  idempotenzSchluessel: eingabe.idempotenzSchluessel,
  erstelltVon: sub,
  erstelltAm: jetzt,
});

export const tastenZeilen = (
  kontingentId: string,
  tasten: readonly KontingentStoreBetrag[],
): KontingentTasteRow[] =>
  tasten.map((t, position) => ({
    id: randomUUID(),
    kontingentId,
    bezeichnung: t.bezeichnung,
    betragCent: t.betragCent,
    position,
  }));

export const eintragZeile = (
  kontingentId: string,
  eingabe: KontingentEintragEingabe,
  sub: string,
  jetzt: Date,
): KontingentEintragRow => ({
  id: randomUUID(),
  kontingentId,
  typ: eingabe.typ,
  betragCent: eingabe.betragCent,
  formel: eingabe.formel,
  stornoVon: null,
  stornoBegruendung: null,
  idempotenzSchluessel: eingabe.idempotenzSchluessel,
  erstelltVon: sub,
  erstelltAm: jetzt,
});

export const eintragStornoZeile = (
  original: KontingentEintragRow,
  eingabe: KontingentStornoEingabe,
  sub: string,
  jetzt: Date,
): KontingentEintragRow => ({
  id: randomUUID(),
  kontingentId: original.kontingentId,
  typ: original.typ,
  betragCent: -original.betragCent,
  formel: original.formel,
  stornoVon: original.id,
  stornoBegruendung: eingabe.begruendung,
  idempotenzSchluessel: eingabe.idempotenzSchluessel,
  erstelltVon: sub,
  erstelltAm: jetzt,
});

export const abschlussZeile = (
  kontingentId: string,
  eingabe: KontingentAbschlussEingabe,
  betragCent: number,
  sub: string,
  jetzt: Date,
): KontingentAbschlussRow => ({
  id: randomUUID(),
  kontingentId,
  art: eingabe.art,
  betragCent,
  notiz: eingabe.notiz,
  stornoVon: null,
  stornoBegruendung: null,
  idempotenzSchluessel: eingabe.idempotenzSchluessel,
  erstelltVon: sub,
  erstelltAm: jetzt,
});

export const abschlussStornoZeile = (
  original: KontingentAbschlussRow,
  eingabe: KontingentStornoEingabe,
  sub: string,
  jetzt: Date,
): KontingentAbschlussRow => ({
  id: randomUUID(),
  kontingentId: original.kontingentId,
  art: original.art,
  betragCent: -original.betragCent,
  notiz: original.notiz,
  stornoVon: original.id,
  stornoBegruendung: eingabe.begruendung,
  idempotenzSchluessel: eingabe.idempotenzSchluessel,
  erstelltVon: sub,
  erstelltAm: jetzt,
});

/** The noted drafts per Abschluss id (shared with the fake); `gestellt` by Vermerk id. */
export function entwurfMap(
  vermerke: readonly KontingentRechnungsentwurfRow[],
  gestellt: readonly (KontingentRechnung & { vermerkId: string })[],
): Map<string, KontingentEntwurf> {
  return new Map(
    vermerke.map((v) => {
      const r = gestellt.find((g) => g.vermerkId === v.id);
      return [
        v.abschlussId,
        r
          ? { entwurfId: null, rechnung: { id: r.id, nummer: r.nummer } }
          : { entwurfId: v.entwurfId, rechnung: null },
      ];
    }),
  );
}

/** Combines a Kontingent with its rows (shared with the fake). */
export function mitStand(
  row: KontingentRow,
  eintraege: readonly KontingentEintragRow[],
  abschluesse: readonly KontingentAbschlussRow[],
  entwuerfe: ReadonlyMap<string, KontingentEntwurf>,
  storniert: readonly Pick<KontingentRechnungsentwurfRow, 'abschlussId'>[],
): KontingentMitStand {
  const stand = standVon(eintraege, abschluesse);
  const entwurf = stand.abschluss ? entwuerfe.get(stand.abschluss.id) : undefined;
  return {
    row,
    stand,
    rechnungsentwurfId: entwurf?.entwurfId ?? null,
    rechnung: entwurf?.rechnung ?? null,
    stornierteRechnungen: storniert.filter((v) => v.abschlussId === stand.abschluss?.id).length,
  };
}

/** Whether a Kontingent belongs to the list of `status` (shared with the fake). */
export const passtZuStatus = (z: KontingentMitStand, status: KontingentUebersichtStatus): boolean =>
  status === 'alle' ||
  (status === 'offen' ? z.stand.abschluss === null : z.stand.abschluss?.art === 'rechnung');

export const nachEventDatum = (
  a: KontingentUebersichtZeile,
  b: KontingentUebersichtZeile,
): number =>
  b.event.beginn.getTime() - a.event.beginn.getTime() ||
  a.row.erstelltAm.getTime() - b.row.erstelltAm.getTime();

const tasteKey = (t: KontingentStoreBetrag): string => `${t.bezeichnung ?? ''}|${t.betragCent}`;

/** Throws KontingentUngueltig unless every button is in the pool or already in the Kontingent (shared with the fake). */
export function tastenPruefen(
  pool: readonly KontingentStoreBetrag[],
  vorhanden: readonly KontingentStoreBetrag[],
  gewaehlt: readonly KontingentStoreBetrag[],
): void {
  const erlaubt = new Set([...pool, ...vorhanden].map(tasteKey));
  if (gewaehlt.some((t) => !erlaubt.has(tasteKey(t)))) {
    throw new KontingentUngueltig(KONTINGENT_TASTE_FEHLT);
  }
}

const VERSUCHE = 8;
const WARTEN_MS = 50;

type Q = Pick<Db, 'select'>;

export function createKontingentStore(db: Db): KontingentStore {
  const eventInfo = async (q: Q, ids: string[]): Promise<Map<string, KontingentEventInfo>> => {
    if (ids.length === 0) return new Map();
    const rows = await q
      .select({
        id: events.id,
        titel: events.titel,
        kategorie: eventKategorien.name,
        beginn: events.beginn,
        ende: events.ende,
        abgesagt: events.abgesagt,
      })
      .from(events)
      .innerJoin(eventKategorien, eq(eventKategorien.id, events.kategorieId))
      .where(inArray(events.id, ids));
    return new Map(
      rows.map((r) => [
        r.id,
        {
          id: r.id,
          titel: r.titel || r.kategorie,
          beginn: r.beginn,
          ende: r.ende,
          abgesagt: r.abgesagt,
        },
      ]),
    );
  };

  /** All rows belonging to the given Kontingente, grouped. */
  const zeilenLaden = async (q: Q, rows: KontingentRow[]) => {
    const ids = rows.map((r) => r.id);
    const leer = { eintraege: [], abschluesse: [], entwuerfe: [], gestellt: [], storniert: [] };
    if (ids.length === 0) return leer;
    const [eintraege, abschluesse, entwuerfe] = await Promise.all([
      q
        .select()
        .from(kontingentEintraege)
        .where(inArray(kontingentEintraege.kontingentId, ids))
        .orderBy(asc(kontingentEintraege.erstelltAm), asc(kontingentEintraege.id)),
      q
        .select()
        .from(kontingentAbschluesse)
        .where(inArray(kontingentAbschluesse.kontingentId, ids))
        .orderBy(asc(kontingentAbschluesse.erstelltAm), asc(kontingentAbschluesse.id)),
      q
        .select()
        .from(kontingentRechnungsentwuerfe)
        .where(inArray(kontingentRechnungsentwuerfe.kontingentId, ids)),
    ]);
    // A Vermerk of a discarded draft no longer counts.
    const verworfen =
      entwuerfe.length === 0
        ? []
        : await q
            .select({ vermerkId: kontingentEntwurfVerworfen.vermerkId })
            .from(kontingentEntwurfVerworfen)
            .where(
              inArray(
                kontingentEntwurfVerworfen.vermerkId,
                entwuerfe.map((e) => e.id),
              ),
            );
    const weg = new Set(verworfen.map((v) => v.vermerkId));
    const gestellt =
      entwuerfe.length === 0
        ? []
        : await q
            .select({
              vermerkId: kontingentEntwurfGestellt.vermerkId,
              id: finRechnungen.id,
              nummer: finRechnungen.nummer,
            })
            .from(kontingentEntwurfGestellt)
            .innerJoin(finRechnungen, eq(finRechnungen.id, kontingentEntwurfGestellt.rechnungId))
            .where(
              inArray(
                kontingentEntwurfGestellt.vermerkId,
                entwuerfe.map((e) => e.id),
              ),
            );
    // Nor does one whose Rechnung was reversed by a Stornorechnung.
    const stornos =
      gestellt.length === 0
        ? []
        : await q
            .select({ stornoVon: finRechnungen.stornoVon })
            .from(finRechnungen)
            .where(
              inArray(
                finRechnungen.stornoVon,
                gestellt.map((g) => g.id),
              ),
            );
    const stornierteIds = new Set(stornos.map((s) => s.stornoVon));
    const stornierteVermerke = new Set(
      gestellt.filter((g) => stornierteIds.has(g.id)).map((g) => g.vermerkId),
    );
    return {
      eintraege,
      abschluesse,
      entwuerfe: entwuerfe.filter((e) => !weg.has(e.id) && !stornierteVermerke.has(e.id)),
      gestellt,
      storniert: entwuerfe.filter((e) => stornierteVermerke.has(e.id)),
    };
  };

  const zusammenbauen = async (q: Q, rows: KontingentRow[]): Promise<KontingentMitStand[]> => {
    const z = await zeilenLaden(q, rows);
    const entwuerfe = entwurfMap(z.entwuerfe, z.gestellt);
    return rows.map((row) =>
      mitStand(
        row,
        z.eintraege.filter((e) => e.kontingentId === row.id),
        z.abschluesse.filter((a) => a.kontingentId === row.id),
        entwuerfe,
        z.storniert,
      ),
    );
  };

  /** Current rows of one Kontingent inside a transaction. */
  const laden = async (tx: Q, id: string) => {
    const [row] = await tx.select().from(kontingente).where(eq(kontingente.id, id));
    if (!row) return undefined;
    const z = await zeilenLaden(tx, [row]);
    return { row, ...z, stand: standVon(z.eintraege, z.abschluesse) };
  };

  return {
    betraege() {
      return db.select().from(kontingentBetraege).orderBy(asc(kontingentBetraege.position));
    },

    betraegeErsetzen: (liste) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            await tx.delete(kontingentBetraege);
            if (liste.length === 0) return;
            const jetzt = new Date();
            await tx.insert(kontingentBetraege).values(
              liste.map((b, position) => ({
                id: randomUUID(),
                bezeichnung: b.bezeichnung,
                betragCent: b.betragCent,
                position,
                erstelltAm: jetzt,
              })),
            );
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    tastenErsetzen: (kontingentId, tasten) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            await sperreBeruehren(tx, `kontingent:${kontingentId}`);
            const k = await laden(tx, kontingentId);
            if (!k) return undefined;
            if (k.stand.abschluss) throw new KontingentKonflikt(KONTINGENT_ABGESCHLOSSEN);
            const [pool, vorhanden] = await Promise.all([
              tx.select().from(kontingentBetraege),
              tx
                .select()
                .from(kontingentTasten)
                .where(eq(kontingentTasten.kontingentId, kontingentId)),
            ]);
            tastenPruefen(pool, vorhanden, tasten);
            await tx
              .delete(kontingentTasten)
              .where(eq(kontingentTasten.kontingentId, kontingentId));
            if (tasten.length > 0) {
              await tx.insert(kontingentTasten).values(tastenZeilen(kontingentId, tasten));
            }
            return { id: kontingentId };
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    async fuerEvent(eventId) {
      const rows = await db
        .select()
        .from(kontingente)
        .where(eq(kontingente.eventId, eventId))
        .orderBy(asc(kontingente.erstelltAm), asc(kontingente.id));
      return zusammenbauen(db, rows);
    },

    async eventHatKontingente(eventId) {
      const rows = await db
        .select({ id: kontingente.id })
        .from(kontingente)
        .where(eq(kontingente.eventId, eventId))
        .limit(1);
      return rows.length > 0;
    },

    async kontingent(id) {
      const geladen = await laden(db, id);
      if (!geladen) return undefined;
      const event = (await eventInfo(db, [geladen.row.eventId])).get(geladen.row.eventId);
      if (!event) return undefined;
      const entwuerfe = entwurfMap(geladen.entwuerfe, geladen.gestellt);
      const tasten = await db
        .select()
        .from(kontingentTasten)
        .where(eq(kontingentTasten.kontingentId, id))
        .orderBy(asc(kontingentTasten.position));
      return {
        ...mitStand(
          geladen.row,
          geladen.eintraege,
          geladen.abschluesse,
          entwuerfe,
          geladen.storniert,
        ),
        tasten,
        eintraege: geladen.eintraege,
        abschluesse: geladen.abschluesse,
        entwuerfe,
        event,
      };
    },

    anlegen: (eingabe, sub) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            await sperreBeruehren(tx, `kontingent:neu:${eingabe.idempotenzSchluessel}`);
            const [schon] = await tx
              .select({ id: kontingente.id })
              .from(kontingente)
              .where(eq(kontingente.idempotenzSchluessel, eingabe.idempotenzSchluessel));
            if (schon) return { id: schon.id, wiederholt: true };
            const event = (await eventInfo(tx, [eingabe.eventId])).get(eingabe.eventId);
            if (!event) throw new KontingentUngueltig(KONTINGENT_EVENT_FEHLT);
            if (event.abgesagt) throw new KontingentKonflikt(KONTINGENT_EVENT_ABGESAGT);
            if (!kassenzaehlungOffen(event.ende, Date.now()))
              throw new KontingentKonflikt(KONTINGENT_FRIST_FEHLER);
            const pool = await tx.select().from(kontingentBetraege);
            tastenPruefen(pool, [], eingabe.tasten);
            const jetzt = new Date();
            const row = kontingentZeile(eingabe, sub, jetzt);
            await tx.insert(kontingente).values(row);
            if (eingabe.tasten.length > 0) {
              await tx.insert(kontingentTasten).values(tastenZeilen(row.id, eingabe.tasten));
            }
            if (eingabe.einzahlungCent !== null) {
              await tx.insert(kontingentEintraege).values(
                eintragZeile(
                  row.id,
                  {
                    idempotenzSchluessel: `${eingabe.idempotenzSchluessel}:einzahlung`,
                    typ: 'einzahlung',
                    betragCent: eingabe.einzahlungCent,
                    formel: null,
                  },
                  sub,
                  jetzt,
                ),
              );
            }
            return { id: row.id };
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    eintragAnlegen: (kontingentId, eingabe, sub) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            await sperreBeruehren(tx, `kontingent:${kontingentId}`);
            const [schon] = await tx
              .select({ id: kontingentEintraege.id })
              .from(kontingentEintraege)
              .where(eq(kontingentEintraege.idempotenzSchluessel, eingabe.idempotenzSchluessel));
            if (schon) return { id: schon.id, wiederholt: true };
            const k = await laden(tx, kontingentId);
            if (!k) return undefined;
            eintragPruefen(k.row.art, eingabe, k.stand);
            const neu = eintragZeile(kontingentId, eingabe, sub, new Date());
            await tx.insert(kontingentEintraege).values(neu);
            return { id: neu.id };
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    eintragStornieren: (eintragId, eingabe, sub) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            const [original] = await tx
              .select()
              .from(kontingentEintraege)
              .where(eq(kontingentEintraege.id, eintragId));
            await sperreBeruehren(
              tx,
              `kontingent:${original?.kontingentId ?? `eintrag:${eintragId}`}`,
            );
            const [schon] = await tx
              .select({ id: kontingentEintraege.id })
              .from(kontingentEintraege)
              .where(eq(kontingentEintraege.idempotenzSchluessel, eingabe.idempotenzSchluessel));
            if (schon) return { id: schon.id, wiederholt: true };
            if (!original) return undefined;
            const k = await laden(tx, original.kontingentId);
            if (!k) return undefined;
            eintragStornoPruefen(k.row.art, original, k.eintraege, k.stand);
            const neu = eintragStornoZeile(original, eingabe, sub, new Date());
            await tx.insert(kontingentEintraege).values(neu);
            return { id: neu.id };
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    abschliessen: (kontingentId, eingabe, sub) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            await sperreBeruehren(tx, `kontingent:${kontingentId}`);
            const [schon] = await tx
              .select({ id: kontingentAbschluesse.id })
              .from(kontingentAbschluesse)
              .where(eq(kontingentAbschluesse.idempotenzSchluessel, eingabe.idempotenzSchluessel));
            if (schon) return { id: schon.id, wiederholt: true };
            const k = await laden(tx, kontingentId);
            if (!k) return undefined;
            const betragCent = abschlussPruefen(k.row.art, eingabe, k.stand);
            const neu = abschlussZeile(kontingentId, eingabe, betragCent, sub, new Date());
            await tx.insert(kontingentAbschluesse).values(neu);
            return { id: neu.id };
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    abschlussStornieren: (abschlussId, eingabe, sub) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            const [original] = await tx
              .select()
              .from(kontingentAbschluesse)
              .where(eq(kontingentAbschluesse.id, abschlussId));
            await sperreBeruehren(
              tx,
              `kontingent:${original?.kontingentId ?? `abschluss:${abschlussId}`}`,
            );
            const [schon] = await tx
              .select({ id: kontingentAbschluesse.id })
              .from(kontingentAbschluesse)
              .where(eq(kontingentAbschluesse.idempotenzSchluessel, eingabe.idempotenzSchluessel));
            if (schon) return { id: schon.id, wiederholt: true };
            if (!original) return undefined;
            const k = await laden(tx, original.kontingentId);
            if (!k) return undefined;
            abschlussStornoPruefen(original, k.abschluesse, entwurfMap(k.entwuerfe, k.gestellt));
            const neu = abschlussStornoZeile(original, eingabe, sub, new Date());
            await tx.insert(kontingentAbschluesse).values(neu);
            return { id: neu.id };
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    async uebersicht(status) {
      const rows = await db.select().from(kontingente);
      const [liste, infos] = await Promise.all([
        zusammenbauen(db, rows),
        eventInfo(db, [...new Set(rows.map((r) => r.eventId))]),
      ]);
      return liste
        .filter((z) => passtZuStatus(z, status))
        .flatMap((z) => {
          const event = infos.get(z.row.eventId);
          return event ? [{ ...z, event }] : [];
        })
        .sort(nachEventDatum);
    },

    rechnungsentwurfVermerken: (kontingentId, abschlussId, entwurfId, sub) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            await sperreBeruehren(tx, `kontingent:${kontingentId}`);
            const k = await laden(tx, kontingentId);
            if (
              !k ||
              k.stand.abschluss?.id !== abschlussId ||
              k.stand.abschluss.art !== 'rechnung'
            ) {
              throw new KontingentKonflikt(KONTINGENT_ABSCHLUSS_NICHT_RECHNUNG);
            }
            const vorhanden = entwurfMap(k.entwuerfe, k.gestellt).get(abschlussId);
            if (vorhanden) {
              throw new KontingentKonflikt(
                vorhanden.rechnung ? KONTINGENT_SCHON_GESTELLT : KONTINGENT_SCHON_ENTWURF,
              );
            }
            const zeile: KontingentRechnungsentwurfRow = {
              id: randomUUID(),
              kontingentId,
              abschlussId,
              entwurfId,
              erstelltVon: sub,
              erstelltAm: new Date(),
            };
            await tx.insert(kontingentRechnungsentwuerfe).values(zeile);
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),

    rechnungsentwurfVerworfen: (entwurfId, sub) =>
      mitWiederholung(
        () =>
          db.transaction(async (tx) => {
            const vermerke = await tx
              .select()
              .from(kontingentRechnungsentwuerfe)
              .where(eq(kontingentRechnungsentwuerfe.entwurfId, entwurfId));
            const vermerk = vermerke[0];
            if (!vermerk) return;
            await sperreBeruehren(tx, `kontingent:${vermerk.kontingentId}`);
            const [schon] = await tx
              .select({ id: kontingentEntwurfVerworfen.id })
              .from(kontingentEntwurfVerworfen)
              .where(eq(kontingentEntwurfVerworfen.vermerkId, vermerk.id));
            if (schon) return;
            await tx.insert(kontingentEntwurfVerworfen).values({
              id: randomUUID(),
              vermerkId: vermerk.id,
              verworfenVon: sub,
              verworfenAm: new Date(),
            });
          }),
        VERSUCHE,
        undefined,
        WARTEN_MS,
      ),
  };
}
