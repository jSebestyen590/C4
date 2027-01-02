import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, ilike, isNull, ne, or, sql } from 'drizzle-orm';
import {
  MAERKTE,
  titelNorm,
  type AbrufStandDto,
  type AngebotDto,
  type GebindePreis,
  type Inhalt,
  type StandardGebinde,
  type GrundpreisEinheit,
  type MarktId,
  type MerklisteEintragDto,
  type ZuordnungArt,
  type ZuordnungDto,
  type ZuordnungEingabe,
} from '@c4/shared';
import type { Db } from './db/client';
import {
  angebotAbrufe,
  angebotMerkliste,
  angebotZuordnungen,
  angebote,
  gebinde,
  wareAliase,
  wareGebinde,
  waren,
  type AngebotAbrufRow,
  type AngebotRow,
  type AngebotZuordnungRow,
  type GebindeRow,
} from './db/schema';

// Angebote der Märkte (docs/plans/angebote.md). A fetch writes its rows under a new `abruf_id`, then marks
// the fetch `ok`, and only then deletes the rows of older fetches of that market: readers always see the
// newest `ok` fetch per market, so there is no gap and a failure leaves the old data in place.

/**
 * The l/kg contents of a Ware's Gebinde: a Basisgebinde directly, an Obergebinde via its Untergebinde; Stk
 * and archived Gebinde are ignored. Without duplicates, sorted.
 */
export function wareInhalte(
  gebindeIds: readonly string[],
  alle: readonly Pick<GebindeRow, 'id' | 'menge' | 'einheit' | 'unterGebindeId' | 'archiviert'>[],
): Inhalt[] {
  const index = new Map(alle.map((g) => [g.id, g]));
  const ergebnis: Inhalt[] = [];
  for (const id of gebindeIds) {
    const g = index.get(id);
    if (!g || g.archiviert) continue;
    const basis = g.unterGebindeId ? index.get(g.unterGebindeId) : g;
    if (!basis || basis.menge === null || (basis.einheit !== 'l' && basis.einheit !== 'kg'))
      continue;
    const einheit = basis.einheit;
    if (!ergebnis.some((i) => i.einheit === einheit && i.menge === basis.menge)) {
      ergebnis.push({ menge: basis.menge, einheit });
    }
  }
  return ergebnis.sort((a, b) => a.einheit.localeCompare(b.einheit) || a.menge - b.menge);
}

/**
 * The standard Gebinde of a Ware as `anzahl` x single content: an Obergebinde gives `unterAnzahl` x the
 * content of its Untergebinde, a Basisgebinde 1 x its content. Only l/kg; Stk, a missing or archived
 * Gebinde give null.
 */
export function wareStandardGebinde(
  standardGebindeId: string | null,
  alle: readonly Pick<
    GebindeRow,
    | 'id'
    | 'menge'
    | 'einheit'
    | 'verpackungseinheit'
    | 'unterGebindeId'
    | 'unterAnzahl'
    | 'archiviert'
  >[],
): StandardGebinde | null {
  if (!standardGebindeId) return null;
  const index = new Map(alle.map((g) => [g.id, g]));
  const g = index.get(standardGebindeId);
  if (!g || g.archiviert) return null;
  const basis = g.unterGebindeId ? index.get(g.unterGebindeId) : g;
  if (!basis || basis.menge === null || (basis.einheit !== 'l' && basis.einheit !== 'kg')) {
    return null;
  }
  const anzahl = g.unterGebindeId ? g.unterAnzahl : 1;
  if (!anzahl || anzahl < 1) return null;
  return {
    anzahl,
    inhalt: { menge: basis.menge, einheit: basis.einheit },
    verpackungseinheit: g.verpackungseinheit,
  };
}

/** Rows per transaction; DSQL allows at most 3,000 changed rows per transaction. */
export const ANGEBOTE_BATCH = 500;
/** A `laeuft` fetch older than this counts as crashed. */
export const ABRUF_LAUF_MAX_MS = 15 * 60 * 1000;
/** Most hits of the free search. */
export const SUCHE_MAX = 100;

/** An offer as the market clients deliver it (before it gets an id and the normalised title). */
export interface AngebotEingabe {
  marktArtikelId: string;
  titel: string;
  marke: string | null;
  mengeText: string | null;
  preisCent: number;
  stattPreisCent: number | null;
  grundpreisCent: number | null;
  grundpreisEinheit: GrundpreisEinheit | null;
  /** Price with app (only when lower than `preisCent`) and its Grundpreis. */
  appPreisCent: number | null;
  appGrundpreisCent: number | null;
  gebindePreise: GebindePreis[];
  gueltigVon: string | null;
  gueltigBis: string | null;
  ean: string | null;
}

export interface AngebotStore {
  /** Starts a fetch for a market (status `laeuft`) and returns its id. */
  abrufStarten(markt: MarktId): Promise<string>;
  /** A fetch that started less than 15 minutes ago and is still running, if any (blocks a second start). */
  laufenderAbruf(): Promise<AngebotAbrufRow | undefined>;
  /** Marks the fetch failed and removes the rows it may have written; older data stays visible. */
  abrufFehler(id: string, fehler: string): Promise<void>;
  /** Writes the offers (batches), marks the fetch `ok`, then deletes the older rows of that market. */
  abrufErfolg(id: string, liste: readonly AngebotEingabe[]): Promise<void>;
  /** Latest fetch and latest successful fetch of each active market. */
  stand(): Promise<AbrufStandDto[]>;
  /** All offers of the newest `ok` fetch of each market. */
  aktuelleAngebote(): Promise<AngebotDto[]>;
  /** Free search over the current offers: every word must be in the normalised title; expired offers (`gueltigBis` before `heute`) are left out before the cut to at most 100 hits. */
  suche(q: string, maerkte: readonly MarktId[], heute: string): Promise<AngebotDto[]>;
  /** All active Waren with their override (search terms, opt-out) and assignments, by name. */
  merkliste(): Promise<MerklisteEintragDto[]>;
  /** Sets the search terms and the opt-out (`vergleichen`) of a Ware. False for an unknown Ware. */
  merklisteSetzen(
    wareId: string,
    suchbegriffe: readonly string[],
    vergleichen: boolean,
    von: string,
  ): Promise<boolean>;
  /** Sets only `vergleichen` of several Waren in one go. False (nothing written) if one Ware is unknown or archived. */
  vergleichenSetzen(
    aenderungen: readonly { wareId: string; vergleichen: boolean }[],
    von: string,
  ): Promise<boolean>;
  /** Sets (or changes the `art` of) an assignment. Undefined for an unknown Ware. */
  zuordnungAnlegen(eingabe: ZuordnungEingabe, von: string): Promise<ZuordnungDto | undefined>;
  /** False for an unknown assignment. */
  zuordnungLoeschen(id: string): Promise<boolean>;
}

// ----- Pure helpers (shared with the fake)

/** Splits a list into chunks of at most `groesse`. */
export function inBatches<T>(liste: readonly T[], groesse = ANGEBOTE_BATCH): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < liste.length; i += groesse) chunks.push(liste.slice(i, i + groesse));
  return chunks;
}

export const angebotZeile = (abrufId: string, markt: MarktId, a: AngebotEingabe): AngebotRow => ({
  id: randomUUID(),
  abrufId,
  markt,
  marktArtikelId: a.marktArtikelId,
  titel: a.titel,
  titelNorm: titelNorm(a.titel),
  marke: a.marke,
  mengeText: a.mengeText,
  preisCent: a.preisCent,
  stattPreisCent: a.stattPreisCent,
  grundpreisCent: a.grundpreisCent,
  grundpreisEinheit: a.grundpreisEinheit,
  appPreisCent: a.appPreisCent,
  appGrundpreisCent: a.appGrundpreisCent,
  gebindePreise: JSON.stringify(a.gebindePreise),
  gueltigVon: a.gueltigVon,
  gueltigBis: a.gueltigBis,
  bildUrl: null,
  ean: a.ean,
});

export const angebotDto = (r: AngebotRow): AngebotDto => ({
  id: r.id,
  markt: r.markt,
  marktArtikelId: r.marktArtikelId,
  titel: r.titel,
  marke: r.marke,
  mengeText: r.mengeText,
  preisCent: r.preisCent,
  stattPreisCent: r.stattPreisCent,
  grundpreisCent: r.grundpreisCent,
  grundpreisEinheit: r.grundpreisEinheit,
  appPreisCent: r.appPreisCent,
  appGrundpreisCent: r.appGrundpreisCent,
  gebindePreise: JSON.parse(r.gebindePreise) as GebindePreis[],
  gueltigVon: r.gueltigVon,
  gueltigBis: r.gueltigBis,
  ean: r.ean,
});

export const zuordnungDto = (r: AngebotZuordnungRow): ZuordnungDto => ({
  id: r.id,
  wareId: r.wareId,
  markt: r.markt,
  marktArtikelId: r.marktArtikelId,
  art: r.art,
  titel: r.titel,
  angelegtAm: r.angelegtAm.toISOString(),
});

export const suchbegriffeLesen = (text: string): string[] => JSON.parse(text) as string[];

/** The words of a free search (normalised); none means no search. */
export const suchWoerter = (q: string): string[] => titelNorm(q).split(' ').filter(Boolean);

/** The newest fetch of each market that is `ok`. */
export function neuesteOk(abrufe: readonly AngebotAbrufRow[]): Map<MarktId, AngebotAbrufRow> {
  const jeMarkt = new Map<MarktId, AngebotAbrufRow>();
  for (const a of abrufe) {
    if (a.status !== 'ok') continue;
    const bisher = jeMarkt.get(a.markt);
    if (!bisher || a.gestartetAm >= bisher.gestartetAm) jeMarkt.set(a.markt, a);
  }
  return jeMarkt;
}

/** The Stand of every active market from the list of all fetches. */
export function standVon(abrufe: readonly AngebotAbrufRow[]): AbrufStandDto[] {
  return MAERKTE.filter((m) => m.aktiv).map((m) => {
    const eigene = abrufe.filter((a) => a.markt === m.id);
    const letzter = eigene.reduce<AngebotAbrufRow | undefined>(
      (x, a) => (!x || a.gestartetAm >= x.gestartetAm ? a : x),
      undefined,
    );
    const erfolg = neuesteOk(eigene).get(m.id);
    return {
      markt: m.id,
      letzter: letzter
        ? {
            status: letzter.status,
            zeit: (letzter.beendetAm ?? letzter.gestartetAm).toISOString(),
            anzahl: letzter.anzahl,
            fehler: letzter.fehler,
          }
        : null,
      letzterErfolgAm: erfolg ? (erfolg.beendetAm ?? erfolg.gestartetAm).toISOString() : null,
    };
  });
}

/** Whether a `laeuft` fetch is still considered running. */
export const laeuftNoch = (a: AngebotAbrufRow, jetzt: Date): boolean =>
  a.status === 'laeuft' && jetzt.getTime() - a.gestartetAm.getTime() < ABRUF_LAUF_MAX_MS;

export const nachName = (a: MerklisteEintragDto, b: MerklisteEintragDto): number =>
  a.ware.name.localeCompare(b.ware.name, 'de');

// ----- Store

type Q = Pick<Db, 'select'>;

export function createAngebotStore(db: Db, jetzt: () => Date = () => new Date()): AngebotStore {
  const aktuelleAbrufIds = async (q: Q, maerkte: readonly MarktId[]): Promise<string[]> => {
    const ids = await Promise.all(
      maerkte.map(async (markt) => {
        const [r] = await q
          .select({ id: angebotAbrufe.id })
          .from(angebotAbrufe)
          .where(and(eq(angebotAbrufe.markt, markt), eq(angebotAbrufe.status, 'ok')))
          .orderBy(desc(angebotAbrufe.gestartetAm))
          .limit(1);
        return r?.id;
      }),
    );
    return ids.filter((id): id is string => id !== undefined);
  };

  /** Deletes the offers matching `bedingung` in batches (one transaction each). */
  const zeilenLoeschen = async (bedingung: ReturnType<typeof eq>): Promise<void> => {
    for (;;) {
      const ids = await db
        .select({ id: angebote.id })
        .from(angebote)
        .where(bedingung)
        .limit(ANGEBOTE_BATCH);
      if (ids.length === 0) return;
      await db.transaction((tx) =>
        tx.delete(angebote).where(
          inArray(
            angebote.id,
            ids.map((r) => r.id),
          ),
        ),
      );
    }
  };

  const abrufHolen = async (id: string) => {
    const [abruf] = await db.select().from(angebotAbrufe).where(eq(angebotAbrufe.id, id));
    return abruf;
  };

  return {
    async abrufStarten(markt) {
      const id = randomUUID();
      await db.insert(angebotAbrufe).values({ id, markt, gestartetAm: jetzt(), status: 'laeuft' });
      return id;
    },
    async laufenderAbruf() {
      const rows = await db.select().from(angebotAbrufe).where(eq(angebotAbrufe.status, 'laeuft'));
      return rows.find((r) => laeuftNoch(r, jetzt()));
    },
    async abrufFehler(id, fehler) {
      await zeilenLoeschen(eq(angebote.abrufId, id));
      await db
        .update(angebotAbrufe)
        .set({ status: 'fehler', beendetAm: jetzt(), fehler })
        .where(eq(angebotAbrufe.id, id));
    },
    async abrufErfolg(id, liste) {
      const abruf = await abrufHolen(id);
      if (!abruf) throw new Error('Abruf nicht gefunden');
      for (const chunk of inBatches(liste)) {
        await db.transaction((tx) =>
          tx.insert(angebote).values(chunk.map((a) => angebotZeile(id, abruf.markt, a))),
        );
      }
      await db
        .update(angebotAbrufe)
        .set({ status: 'ok', beendetAm: jetzt(), anzahl: liste.length, fehler: null })
        .where(eq(angebotAbrufe.id, id));
      await zeilenLoeschen(and(eq(angebote.markt, abruf.markt), ne(angebote.abrufId, id))!);
    },
    async stand() {
      return standVon(await db.select().from(angebotAbrufe));
    },
    async aktuelleAngebote() {
      const maerkte = MAERKTE.filter((m) => m.aktiv).map((m) => m.id);
      const ids = await aktuelleAbrufIds(db, maerkte);
      if (ids.length === 0) return [];
      const rows = await db.select().from(angebote).where(inArray(angebote.abrufId, ids));
      return rows.map(angebotDto);
    },
    async suche(q, maerkte, heute) {
      const woerter = suchWoerter(q);
      if (woerter.length === 0 || maerkte.length === 0) return [];
      const ids = await aktuelleAbrufIds(db, maerkte);
      if (ids.length === 0) return [];
      const rows = await db
        .select()
        .from(angebote)
        .where(
          and(
            inArray(angebote.abrufId, ids),
            or(isNull(angebote.gueltigBis), gte(angebote.gueltigBis, heute)),
            ...woerter.map((w) => ilike(angebote.titelNorm, `%${w}%`)),
          ),
        )
        .orderBy(asc(sql`coalesce(${angebote.appPreisCent}, ${angebote.preisCent})`))
        .limit(SUCHE_MAX);
      return rows.map(angebotDto);
    },
    async merkliste() {
      const eintraege = await db
        .select({
          id: waren.id,
          name: waren.name,
          archiviert: waren.archiviert,
          standardGebindeId: waren.standardGebindeId,
          suchbegriffe: angebotMerkliste.suchbegriffe,
          vergleichen: angebotMerkliste.vergleichen,
        })
        .from(waren)
        .leftJoin(angebotMerkliste, eq(angebotMerkliste.wareId, waren.id))
        .where(eq(waren.archiviert, false));
      if (eintraege.length === 0) return [];
      const ids = eintraege.map((e) => e.id);
      const [aliase, zuordnungen, wareGebindeRows] = await Promise.all([
        db.select().from(wareAliase).where(inArray(wareAliase.wareId, ids)),
        db.select().from(angebotZuordnungen).where(inArray(angebotZuordnungen.wareId, ids)),
        db.select().from(wareGebinde).where(inArray(wareGebinde.wareId, ids)),
      ]);
      const gebindeIds = [
        ...new Set([
          ...wareGebindeRows.map((r) => r.gebindeId),
          ...eintraege.flatMap((e) => (e.standardGebindeId ? [e.standardGebindeId] : [])),
        ]),
      ];
      const gebindeRows =
        gebindeIds.length === 0
          ? []
          : await db.select().from(gebinde).where(inArray(gebinde.id, gebindeIds));
      // An Obergebinde shows the content of its Untergebinde (which is not necessarily one of the Ware's).
      const untenIds = [
        ...new Set(gebindeRows.flatMap((g) => (g.unterGebindeId ? [g.unterGebindeId] : []))),
      ].filter((id) => !gebindeIds.includes(id));
      const untenRows =
        untenIds.length === 0
          ? []
          : await db.select().from(gebinde).where(inArray(gebinde.id, untenIds));
      const alleGebinde = [...gebindeRows, ...untenRows];
      const jeWare = <T extends { wareId: string }>(rows: readonly T[]) => {
        const map = new Map<string, T[]>();
        for (const r of rows) {
          const liste = map.get(r.wareId);
          if (liste) liste.push(r);
          else map.set(r.wareId, [r]);
        }
        return map;
      };
      const aliaseJeWare = jeWare(aliase);
      const gebindeJeWare = jeWare(wareGebindeRows);
      const zuordnungenJeWare = jeWare(zuordnungen);
      return eintraege
        .map((e) => ({
          ware: {
            id: e.id,
            name: e.name,
            aliase: (aliaseJeWare.get(e.id) ?? []).map((a) => a.alias).sort(),
            archiviert: e.archiviert,
            inhalte: wareInhalte(
              (gebindeJeWare.get(e.id) ?? []).map((r) => r.gebindeId),
              alleGebinde,
            ),
            standardGebinde: wareStandardGebinde(e.standardGebindeId, alleGebinde),
          },
          suchbegriffe: suchbegriffeLesen(e.suchbegriffe ?? '[]'),
          vergleichen: e.vergleichen !== false,
          zuordnungen: [...(zuordnungenJeWare.get(e.id) ?? [])]
            .sort((a, b) => a.angelegtAm.getTime() - b.angelegtAm.getTime())
            .map(zuordnungDto),
        }))
        .sort(nachName);
    },
    async merklisteSetzen(wareId, suchbegriffe, vergleichen, von) {
      return db.transaction(async (tx) => {
        const [ware] = await tx.select({ id: waren.id }).from(waren).where(eq(waren.id, wareId));
        if (!ware) return false;
        const text = JSON.stringify(suchbegriffe);
        const geaendert = await tx
          .update(angebotMerkliste)
          .set({ suchbegriffe: text, vergleichen })
          .where(eq(angebotMerkliste.wareId, wareId))
          .returning({ id: angebotMerkliste.wareId });
        if (geaendert.length === 0) {
          await tx.insert(angebotMerkliste).values({
            wareId,
            suchbegriffe: text,
            vergleichen,
            angelegtAm: jetzt(),
            angelegtVon: von,
          });
        }
        return true;
      });
    },
    async vergleichenSetzen(aenderungen, von) {
      return db.transaction(async (tx) => {
        const ids = [...new Set(aenderungen.map((a) => a.wareId))];
        const vorhanden = await tx
          .select({ id: waren.id, archiviert: waren.archiviert })
          .from(waren)
          .where(inArray(waren.id, ids));
        if (vorhanden.length !== ids.length || vorhanden.some((w) => w.archiviert)) return false;
        for (const a of aenderungen) {
          const geaendert = await tx
            .update(angebotMerkliste)
            .set({ vergleichen: a.vergleichen })
            .where(eq(angebotMerkliste.wareId, a.wareId))
            .returning({ id: angebotMerkliste.wareId });
          if (geaendert.length === 0) {
            await tx.insert(angebotMerkliste).values({
              wareId: a.wareId,
              suchbegriffe: '[]',
              vergleichen: a.vergleichen,
              angelegtAm: jetzt(),
              angelegtVon: von,
            });
          }
        }
        return true;
      });
    },
    async zuordnungAnlegen(eingabe, von) {
      return db.transaction(async (tx) => {
        const [ware] = await tx
          .select({ id: waren.id })
          .from(waren)
          .where(eq(waren.id, eingabe.wareId));
        if (!ware) return undefined;
        const gleiche = and(
          eq(angebotZuordnungen.wareId, eingabe.wareId),
          eq(angebotZuordnungen.markt, eingabe.markt),
          eq(angebotZuordnungen.marktArtikelId, eingabe.marktArtikelId),
        );
        const [vorhanden] = await tx.select().from(angebotZuordnungen).where(gleiche);
        if (vorhanden) {
          const [neu] = await tx
            .update(angebotZuordnungen)
            .set({ art: eingabe.art as ZuordnungArt, titel: eingabe.titel })
            .where(eq(angebotZuordnungen.id, vorhanden.id))
            .returning();
          return zuordnungDto(neu!);
        }
        const [neu] = await tx
          .insert(angebotZuordnungen)
          .values({
            id: randomUUID(),
            wareId: eingabe.wareId,
            markt: eingabe.markt,
            marktArtikelId: eingabe.marktArtikelId,
            art: eingabe.art,
            titel: eingabe.titel,
            angelegtAm: jetzt(),
            angelegtVon: von,
          })
          .returning();
        return zuordnungDto(neu!);
      });
    },
    async zuordnungLoeschen(id) {
      const weg = await db
        .delete(angebotZuordnungen)
        .where(eq(angebotZuordnungen.id, id))
        .returning({ id: angebotZuordnungen.id });
      return weg.length > 0;
    },
  };
}
