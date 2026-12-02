import { randomUUID } from 'node:crypto';
import { desc, eq, inArray } from 'drizzle-orm';
import {
  heuteBerlin,
  POSTEN_RECHTE,
  ueberlassungWirksam,
  type Bezeichnungen,
  type PostenRecht,
  type UeberlassungHinweis,
} from '@c4/shared';
import type { Db } from './db/client';
import {
  posten,
  postenBesetzungen,
  postenRechte,
  rechteUeberlassungen,
  rechteUeberlassungRechte,
} from './db/schema';

/** A Überlassung with the Besetzung and Posten it is bound to (all null for a direct grant). */
export interface UeberlassungDetail {
  id: string;
  empfaengerSub: string;
  besetzungId: string | null;
  start: string;
  ende: string | null;
  erstelltVonSub: string;
  erstelltAm: Date;
  rechte: PostenRecht[];
  /** The Besetzung of the giver; null for a direct grant or when it was deleted. */
  besetzung: { mitgliedSub: string; startDatum: string; endDatum: string | null } | null;
  /** The Posten of the Besetzung; null for a direct grant. */
  posten:
    | (Bezeichnungen & { id: string; name: string; archiviert: boolean; rechte: PostenRecht[] })
    | null;
}

export interface UeberlassungDaten {
  empfaengerSub: string;
  /** Besetzung of the giver; null = direct grant. */
  besetzungId: string | null;
  rechte: readonly PostenRecht[];
  start: string;
  ende: string | null;
  erstelltVonSub: string;
}

export interface UeberlassungAenderung {
  rechte: readonly PostenRecht[];
  start: string;
  ende: string | null;
}

export interface RechteUeberlassungenStore {
  anlegen(daten: UeberlassungDaten): Promise<string>;
  /** Changes rights and period; the Besetzung stays that of the original giver. False if unknown. */
  aendern(id: string, daten: UeberlassungAenderung): Promise<boolean>;
  /** Deletes the Überlassung with its rights. False if unknown. */
  loeschen(id: string): Promise<boolean>;
  laden(id: string): Promise<UeberlassungDetail | undefined>;
  /** Überlassungen from Besetzungen of this Posten (also ones that no longer apply), newest first. */
  fuerPosten(postenId: string): Promise<UeberlassungDetail[]>;
  /** Überlassungen to this member (from Posten and direct), newest first. */
  fuerMitglied(sub: string): Promise<UeberlassungDetail[]>;
  /** Rights the member holds through Überlassungen that apply on `heute`. */
  rechteVon(sub: string, heute?: string): Promise<PostenRecht[]>;
  /** Subs of the members who hold `recht` through a Überlassung that applies on `heute`. */
  empfaengerMitRecht(recht: PostenRecht, heute?: string): Promise<string[]>;
}

const istRecht = (r: string): r is PostenRecht => (POSTEN_RECHTE as readonly string[]).includes(r);

/** The rights of a Überlassung that apply on `heute`, and why not if they don't. */
export function wirkung(
  u: UeberlassungDetail,
  heute: string,
): { wirksameRechte: PostenRecht[]; hinweis: UeberlassungHinweis | null } {
  return ueberlassungWirksam(
    u,
    heute,
    u.besetzung && u.posten ? { ...u.besetzung, postenArchiviert: u.posten.archiviert } : undefined,
    u.posten?.rechte,
  );
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Deletes the Überlassungen (with their rights) that are bound to the given Besetzungen. */
export async function ueberlassungenDerBesetzungenLoeschen(
  tx: Pick<Tx, 'select' | 'delete'>,
  besetzungIds: readonly string[],
): Promise<void> {
  if (besetzungIds.length === 0) return;
  const ids = (
    await tx
      .select({ id: rechteUeberlassungen.id })
      .from(rechteUeberlassungen)
      .where(inArray(rechteUeberlassungen.besetzungId, [...besetzungIds]))
  ).map((r) => r.id);
  if (ids.length === 0) return;
  await tx
    .delete(rechteUeberlassungRechte)
    .where(inArray(rechteUeberlassungRechte.ueberlassungId, ids));
  await tx.delete(rechteUeberlassungen).where(inArray(rechteUeberlassungen.id, ids));
}

export function createRechteUeberlassungenStore(db: Db): RechteUeberlassungenStore {
  /** Adds the rights, Besetzung and Posten (with its current rights) to the Überlassung rows. */
  const anreichern = async (
    rows: (typeof rechteUeberlassungen.$inferSelect)[],
  ): Promise<UeberlassungDetail[]> => {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const besetzungIds = [...new Set(rows.flatMap((r) => (r.besetzungId ? [r.besetzungId] : [])))];
    const [rechteRows, besetzungRows] = await Promise.all([
      db
        .select()
        .from(rechteUeberlassungRechte)
        .where(inArray(rechteUeberlassungRechte.ueberlassungId, ids)),
      besetzungIds.length
        ? db.select().from(postenBesetzungen).where(inArray(postenBesetzungen.id, besetzungIds))
        : [],
    ]);
    const postenIds = [...new Set(besetzungRows.map((b) => b.postenId))];
    const [postenRows, postenRechteRows] = postenIds.length
      ? await Promise.all([
          db.select().from(posten).where(inArray(posten.id, postenIds)),
          db.select().from(postenRechte).where(inArray(postenRechte.postenId, postenIds)),
        ])
      : [[], []];
    return rows.map((r) => {
      const besetzung = besetzungRows.find((b) => b.id === r.besetzungId);
      const p = postenRows.find((x) => x.id === besetzung?.postenId);
      return {
        id: r.id,
        empfaengerSub: r.empfaengerSub,
        besetzungId: r.besetzungId,
        start: r.startDatum,
        ende: r.endDatum,
        erstelltVonSub: r.erstelltVonSub,
        erstelltAm: r.erstelltAm,
        rechte: rechteRows
          .filter((x) => x.ueberlassungId === r.id)
          .map((x) => x.recht)
          .filter(istRecht)
          .sort(),
        besetzung: besetzung
          ? {
              mitgliedSub: besetzung.mitgliedSub,
              startDatum: besetzung.startDatum,
              endDatum: besetzung.endDatum,
            }
          : null,
        posten: p
          ? {
              id: p.id,
              name: p.name,
              bezeichnungMaennlich: p.bezeichnungMaennlich,
              bezeichnungWeiblich: p.bezeichnungWeiblich,
              bezeichnungNeutral: p.bezeichnungNeutral,
              archiviert: p.archiviert,
              rechte: postenRechteRows
                .filter((x) => x.postenId === p.id)
                .map((x) => x.recht)
                .filter(istRecht),
            }
          : null,
      };
    });
  };

  const neuesteZuerst = (a: UeberlassungDetail, b: UeberlassungDetail) =>
    b.erstelltAm.getTime() - a.erstelltAm.getTime() || a.id.localeCompare(b.id);

  const rechteSchreiben = async (tx: Tx, id: string, rechte: readonly PostenRecht[]) => {
    await tx
      .delete(rechteUeberlassungRechte)
      .where(eq(rechteUeberlassungRechte.ueberlassungId, id));
    const einzigartig = [...new Set(rechte)];
    if (einzigartig.length > 0) {
      await tx
        .insert(rechteUeberlassungRechte)
        .values(einzigartig.map((recht) => ({ ueberlassungId: id, recht })));
    }
  };

  return {
    async anlegen(daten) {
      const id = randomUUID();
      await db.transaction(async (tx) => {
        await tx.insert(rechteUeberlassungen).values({
          id,
          empfaengerSub: daten.empfaengerSub,
          besetzungId: daten.besetzungId,
          startDatum: daten.start,
          endDatum: daten.ende,
          erstelltVonSub: daten.erstelltVonSub,
          erstelltAm: new Date(),
        });
        await rechteSchreiben(tx, id, daten.rechte);
      });
      return id;
    },
    async aendern(id, daten) {
      return db.transaction(async (tx) => {
        const rows = await tx
          .update(rechteUeberlassungen)
          .set({ startDatum: daten.start, endDatum: daten.ende })
          .where(eq(rechteUeberlassungen.id, id))
          .returning({ id: rechteUeberlassungen.id });
        if (rows.length === 0) return false;
        await rechteSchreiben(tx, id, daten.rechte);
        return true;
      });
    },
    async loeschen(id) {
      return db.transaction(async (tx) => {
        await tx
          .delete(rechteUeberlassungRechte)
          .where(eq(rechteUeberlassungRechte.ueberlassungId, id));
        const rows = await tx
          .delete(rechteUeberlassungen)
          .where(eq(rechteUeberlassungen.id, id))
          .returning({ id: rechteUeberlassungen.id });
        return rows.length > 0;
      });
    },
    async laden(id) {
      const rows = await db
        .select()
        .from(rechteUeberlassungen)
        .where(eq(rechteUeberlassungen.id, id));
      return (await anreichern(rows))[0];
    },
    async fuerPosten(postenId) {
      const rows = await db
        .select({ u: rechteUeberlassungen })
        .from(rechteUeberlassungen)
        .innerJoin(postenBesetzungen, eq(postenBesetzungen.id, rechteUeberlassungen.besetzungId))
        .where(eq(postenBesetzungen.postenId, postenId));
      return (await anreichern(rows.map((r) => r.u))).sort(neuesteZuerst);
    },
    async fuerMitglied(sub) {
      const rows = await db
        .select()
        .from(rechteUeberlassungen)
        .where(eq(rechteUeberlassungen.empfaengerSub, sub))
        .orderBy(desc(rechteUeberlassungen.erstelltAm));
      return (await anreichern(rows)).sort(neuesteZuerst);
    },
    async rechteVon(sub, heute = heuteBerlin()) {
      const rows = await db
        .select()
        .from(rechteUeberlassungen)
        .where(eq(rechteUeberlassungen.empfaengerSub, sub));
      const rechte = (await anreichern(rows)).flatMap((u) => wirkung(u, heute).wirksameRechte);
      return [...new Set(rechte)];
    },
    async empfaengerMitRecht(recht, heute = heuteBerlin()) {
      const rows = await db
        .select({ u: rechteUeberlassungen })
        .from(rechteUeberlassungen)
        .innerJoin(
          rechteUeberlassungRechte,
          eq(rechteUeberlassungRechte.ueberlassungId, rechteUeberlassungen.id),
        )
        .where(eq(rechteUeberlassungRechte.recht, recht));
      const subs = (await anreichern(rows.map((r) => r.u)))
        .filter((u) => wirkung(u, heute).wirksameRechte.includes(recht))
        .map((u) => u.empfaengerSub);
      return [...new Set(subs)];
    },
  };
}
