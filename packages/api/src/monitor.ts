import { randomBytes, randomUUID } from 'node:crypto';
import { and, asc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import {
  monitorQrStilSchema,
  type MonitorModus,
  type MonitorQrLogo,
  type MonitorQrStil,
} from '@c4/shared';
import type { Db } from './db/client';
import { sperreBeruehren } from './db/sperren';
import {
  monitore,
  monitorPlaene,
  monitorPlanEintraege,
  monitorRessourcen,
  monitorTypen,
} from './db/schema';
import type { PlaylistEintrag } from './monitorPlaylist';

// Monitor (see docs/monitor.md): resources, types, plans and monitors. Aurora DSQL has no foreign
// keys, so the store deletes dependent rows itself and keeps names unique (case-insensitive).

export const monitorTokenErzeugen = (): string => randomBytes(32).toString('base64url');

/** Another type / plan / monitor already has this name. */
export class MonitorNameDoppelt extends Error {}

/** The `last seen` time of a monitor is written at most once per this many seconds. */
export const GESEHEN_ABSTAND_S = 60;

export interface MonitorTypDaten {
  id: string;
  name: string;
  archiviertAm: Date | null;
}

export interface MonitorRessourceDaten {
  id: string;
  titel: string;
  typId: string;
  art: 'bild' | 'qr';
  bildKey: string | null;
  qrInhalt: string | null;
  qrBildFormat: number | null;
  qrLogo: MonitorQrLogo | null;
  qrLogoKey: string | null;
  qrStil: MonitorQrStil | null;
  startAm: Date | null;
  ablaufAm: Date | null;
  erstelltVon: string;
  erstelltAm: Date;
  geaendertAm: Date;
}

/** Everything of a resource the user edits (`art` stays fixed after creating). */
export type MonitorRessourceSchreiben = Omit<
  MonitorRessourceDaten,
  'id' | 'erstelltVon' | 'erstelltAm' | 'geaendertAm'
>;

export interface MonitorPlanDaten {
  id: string;
  name: string;
  modus: MonitorModus;
  standardDauerS: number;
  anzahlEintraege: number;
}

export type MonitorPlanEintragDaten = PlaylistEintrag;

export interface MonitorPlanSchreiben {
  name: string;
  modus: MonitorModus;
  standardDauerS: number;
  eintraege: MonitorPlanEintragDaten[];
}

export interface MonitorDaten {
  id: string;
  name: string;
  seitenverhaeltnisBreite: number;
  seitenverhaeltnisHoehe: number;
  planId: string | null;
  token: string;
  zuletztGesehenAm: Date | null;
  erstelltAm: Date;
}

export interface MonitorSchreiben {
  name: string;
  seitenverhaeltnisBreite: number;
  seitenverhaeltnisHoehe: number;
  planId: string | null;
}

export interface MonitorStore {
  typen(): Promise<MonitorTypDaten[]>;
  /** Throws `MonitorNameDoppelt`. */
  typAnlegen(name: string): Promise<MonitorTypDaten>;
  /** Throws `MonitorNameDoppelt`; undefined when the type does not exist. */
  typAendern(
    id: string,
    aenderung: { name?: string; archiviert?: boolean },
  ): Promise<MonitorTypDaten | undefined>;

  ressourcen(): Promise<MonitorRessourceDaten[]>;
  ressource(id: string): Promise<MonitorRessourceDaten | undefined>;
  ressourceAnlegen(daten: MonitorRessourceSchreiben, sub: string): Promise<string>;
  /** False when the resource does not exist. */
  ressourceAendern(id: string, daten: MonitorRessourceSchreiben): Promise<boolean>;
  /** Deletes the resource and its plan entries; false when it does not exist. */
  ressourceLoeschen(id: string): Promise<boolean>;

  plaene(): Promise<MonitorPlanDaten[]>;
  plan(
    id: string,
  ): Promise<{ plan: MonitorPlanDaten; eintraege: MonitorPlanEintragDaten[] } | undefined>;
  /** Throws `MonitorNameDoppelt`. */
  planAnlegen(daten: MonitorPlanSchreiben): Promise<string>;
  /** Throws `MonitorNameDoppelt`; false when the plan does not exist. */
  planAendern(id: string, daten: MonitorPlanSchreiben): Promise<boolean>;
  /** Deletes the plan and its entries and detaches its monitors; false when it does not exist. */
  planLoeschen(id: string): Promise<boolean>;

  monitore(): Promise<MonitorDaten[]>;
  monitor(id: string): Promise<MonitorDaten | undefined>;
  /** Throws `MonitorNameDoppelt`. */
  monitorAnlegen(daten: MonitorSchreiben, token: string): Promise<string>;
  /** Throws `MonitorNameDoppelt`; false when the monitor does not exist. */
  monitorAendern(id: string, daten: MonitorSchreiben): Promise<boolean>;
  monitorLoeschen(id: string): Promise<boolean>;
  /** Replaces the token; false when the monitor does not exist. */
  tokenErneuern(id: string, token: string): Promise<boolean>;
  /** The monitor of a token hash. */
  monitorPerToken(token: string): Promise<MonitorDaten | undefined>;
  /** Marks the monitor as seen now, written at most once per `GESEHEN_ABSTAND_S`. */
  gesehen(id: string, jetzt: Date): Promise<void>;
}

const stilLesen = (text: string | null): MonitorQrStil | null => {
  if (!text) return null;
  const r = monitorQrStilSchema.safeParse(JSON.parse(text));
  return r.success ? r.data : null;
};

export function createMonitorStore(db: Db): MonitorStore {
  const gleicherName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const ressource = (r: typeof monitorRessourcen.$inferSelect): MonitorRessourceDaten => ({
    ...r,
    qrStil: stilLesen(r.qrStil),
  });
  const monitorDaten = (r: typeof monitore.$inferSelect): MonitorDaten => ({
    id: r.id,
    name: r.name,
    seitenverhaeltnisBreite: r.seitenverhaeltnisBreite,
    seitenverhaeltnisHoehe: r.seitenverhaeltnisHoehe,
    planId: r.planId,
    token: r.token,
    zuletztGesehenAm: r.zuletztGesehenAm,
    erstelltAm: r.erstelltAm,
  });
  const eintraegeSchreiben = async (
    tx: Pick<Db, 'insert'>,
    planId: string,
    eintraege: MonitorPlanEintragDaten[],
  ) => {
    if (eintraege.length === 0) return;
    await tx.insert(monitorPlanEintraege).values(
      eintraege.map((e, position) => ({
        planId,
        position,
        ressourceId: e.ressourceId,
        typId: e.ressourceId ? null : e.typId,
        dauerS: e.dauerS,
      })),
    );
  };
  const ressourceWerte = (d: MonitorRessourceSchreiben) => ({
    ...d,
    qrStil: d.qrStil ? JSON.stringify(d.qrStil) : null,
  });

  return {
    async typen() {
      const rows = await db.select().from(monitorTypen).orderBy(asc(monitorTypen.name));
      return rows.map(({ id, name, archiviertAm }) => ({ id, name, archiviertAm }));
    },

    async typAnlegen(name) {
      return db.transaction(async (tx) => {
        await sperreBeruehren(tx, `monitor-typ-name:${name.toLowerCase()}`);
        const alle = await tx.select({ name: monitorTypen.name }).from(monitorTypen);
        if (alle.some((t) => gleicherName(t.name, name))) throw new MonitorNameDoppelt();
        const id = randomUUID();
        await tx.insert(monitorTypen).values({ id, name });
        return { id, name, archiviertAm: null };
      });
    },

    async typAendern(id, aenderung) {
      return db.transaction(async (tx) => {
        if (aenderung.name !== undefined) {
          await sperreBeruehren(tx, `monitor-typ-name:${aenderung.name.toLowerCase()}`);
        }
        const alle = await tx.select().from(monitorTypen);
        const alt = alle.find((t) => t.id === id);
        if (!alt) return undefined;
        const name = aenderung.name ?? alt.name;
        if (alle.some((t) => t.id !== id && gleicherName(t.name, name))) {
          throw new MonitorNameDoppelt();
        }
        const archiviertAm =
          aenderung.archiviert === undefined
            ? alt.archiviertAm
            : aenderung.archiviert
              ? (alt.archiviertAm ?? new Date())
              : null;
        await tx.update(monitorTypen).set({ name, archiviertAm }).where(eq(monitorTypen.id, id));
        return { id, name, archiviertAm };
      });
    },

    async ressourcen() {
      const rows = await db
        .select()
        .from(monitorRessourcen)
        .orderBy(asc(monitorRessourcen.erstelltAm), asc(monitorRessourcen.id));
      return rows.map(ressource);
    },

    async ressource(id) {
      const [row] = await db.select().from(monitorRessourcen).where(eq(monitorRessourcen.id, id));
      return row && ressource(row);
    },

    async ressourceAnlegen(daten, sub) {
      const id = randomUUID();
      await db.insert(monitorRessourcen).values({ id, ...ressourceWerte(daten), erstelltVon: sub });
      return id;
    },

    async ressourceAendern(id, daten) {
      const rows = await db
        .update(monitorRessourcen)
        .set({ ...ressourceWerte(daten), geaendertAm: new Date() })
        .where(eq(monitorRessourcen.id, id))
        .returning({ id: monitorRessourcen.id });
      return rows.length > 0;
    },

    async ressourceLoeschen(id) {
      return db.transaction(async (tx) => {
        await tx.delete(monitorPlanEintraege).where(eq(monitorPlanEintraege.ressourceId, id));
        const rows = await tx
          .delete(monitorRessourcen)
          .where(eq(monitorRessourcen.id, id))
          .returning({ id: monitorRessourcen.id });
        return rows.length > 0;
      });
    },

    async plaene() {
      const [plaene, zahlen] = await Promise.all([
        db.select().from(monitorPlaene).orderBy(asc(monitorPlaene.name)),
        db
          .select({ planId: monitorPlanEintraege.planId, n: sql<number>`count(*)::int` })
          .from(monitorPlanEintraege)
          .groupBy(monitorPlanEintraege.planId),
      ]);
      const nachId = new Map(zahlen.map((z) => [z.planId, z.n]));
      return plaene.map((p) => ({
        id: p.id,
        name: p.name,
        modus: p.modus,
        standardDauerS: p.standardDauerS,
        anzahlEintraege: nachId.get(p.id) ?? 0,
      }));
    },

    async plan(id) {
      const [p] = await db.select().from(monitorPlaene).where(eq(monitorPlaene.id, id));
      if (!p) return undefined;
      const rows = await db
        .select()
        .from(monitorPlanEintraege)
        .where(eq(monitorPlanEintraege.planId, id))
        .orderBy(asc(monitorPlanEintraege.position));
      return {
        plan: {
          id: p.id,
          name: p.name,
          modus: p.modus,
          standardDauerS: p.standardDauerS,
          anzahlEintraege: rows.length,
        },
        eintraege: rows.map((r) => ({
          typId: r.typId,
          ressourceId: r.ressourceId,
          dauerS: r.dauerS,
        })),
      };
    },

    async planAnlegen(daten) {
      return db.transaction(async (tx) => {
        await sperreBeruehren(tx, `monitor-plan-name:${daten.name.toLowerCase()}`);
        const namen = await tx.select({ name: monitorPlaene.name }).from(monitorPlaene);
        if (namen.some((p) => gleicherName(p.name, daten.name))) throw new MonitorNameDoppelt();
        const id = randomUUID();
        await tx.insert(monitorPlaene).values({
          id,
          name: daten.name,
          modus: daten.modus,
          standardDauerS: daten.standardDauerS,
        });
        await eintraegeSchreiben(tx, id, daten.eintraege);
        return id;
      });
    },

    async planAendern(id, daten) {
      return db.transaction(async (tx) => {
        await sperreBeruehren(tx, `monitor-plan-name:${daten.name.toLowerCase()}`);
        const alle = await tx
          .select({ id: monitorPlaene.id, name: monitorPlaene.name })
          .from(monitorPlaene);
        if (!alle.some((p) => p.id === id)) return false;
        if (alle.some((p) => p.id !== id && gleicherName(p.name, daten.name))) {
          throw new MonitorNameDoppelt();
        }
        await tx
          .update(monitorPlaene)
          .set({
            name: daten.name,
            modus: daten.modus,
            standardDauerS: daten.standardDauerS,
            geaendertAm: new Date(),
          })
          .where(eq(monitorPlaene.id, id));
        await tx.delete(monitorPlanEintraege).where(eq(monitorPlanEintraege.planId, id));
        await eintraegeSchreiben(tx, id, daten.eintraege);
        return true;
      });
    },

    async planLoeschen(id) {
      return db.transaction(async (tx) => {
        await tx.delete(monitorPlanEintraege).where(eq(monitorPlanEintraege.planId, id));
        await tx.update(monitore).set({ planId: null }).where(eq(monitore.planId, id));
        const rows = await tx
          .delete(monitorPlaene)
          .where(eq(monitorPlaene.id, id))
          .returning({ id: monitorPlaene.id });
        return rows.length > 0;
      });
    },

    async monitore() {
      const rows = await db.select().from(monitore).orderBy(asc(monitore.name));
      return rows.map(monitorDaten);
    },

    async monitor(id) {
      const [row] = await db.select().from(monitore).where(eq(monitore.id, id));
      return row && monitorDaten(row);
    },

    async monitorAnlegen(daten, token) {
      return db.transaction(async (tx) => {
        await sperreBeruehren(tx, `monitor-name:${daten.name.toLowerCase()}`);
        const namen = await tx.select({ name: monitore.name }).from(monitore);
        if (namen.some((m) => gleicherName(m.name, daten.name))) throw new MonitorNameDoppelt();
        const id = randomUUID();
        await tx.insert(monitore).values({ id, ...daten, token });
        return id;
      });
    },

    async monitorAendern(id, daten) {
      return db.transaction(async (tx) => {
        await sperreBeruehren(tx, `monitor-name:${daten.name.toLowerCase()}`);
        const alle = await tx.select({ id: monitore.id, name: monitore.name }).from(monitore);
        if (!alle.some((m) => m.id === id)) return false;
        if (alle.some((m) => m.id !== id && gleicherName(m.name, daten.name))) {
          throw new MonitorNameDoppelt();
        }
        await tx.update(monitore).set(daten).where(eq(monitore.id, id));
        return true;
      });
    },

    async monitorLoeschen(id) {
      const rows = await db
        .delete(monitore)
        .where(eq(monitore.id, id))
        .returning({ id: monitore.id });
      return rows.length > 0;
    },

    async tokenErneuern(id, token) {
      const rows = await db
        .update(monitore)
        .set({ token })
        .where(eq(monitore.id, id))
        .returning({ id: monitore.id });
      return rows.length > 0;
    },

    async monitorPerToken(token) {
      const [row] = await db.select().from(monitore).where(eq(monitore.token, token));
      return row && monitorDaten(row);
    },

    async gesehen(id, jetzt) {
      const grenze = new Date(jetzt.getTime() - GESEHEN_ABSTAND_S * 1000);
      await db
        .update(monitore)
        .set({ zuletztGesehenAm: jetzt })
        .where(
          and(
            eq(monitore.id, id),
            or(isNull(monitore.zuletztGesehenAm), lt(monitore.zuletztGesehenAm, grenze)),
          ),
        );
    },
  };
}
