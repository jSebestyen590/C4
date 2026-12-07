import { randomUUID } from 'node:crypto';
import { asc, and, eq } from 'drizzle-orm';
import type { AnleitungInhalt } from '@c4/shared';
import type { Db } from './db/client';
import {
  anleitungSchritte,
  anleitungen,
  type AnleitungRow,
  type AnleitungSchrittRow,
} from './db/schema';

// Anleitungen (see docs/anleitungen.md): title, description and ordered steps with rich text and images.

export interface AnleitungSchrittDaten {
  id: string;
  titel: string | null;
  inhalt: AnleitungInhalt;
  /** S3 keys in display order. */
  bilder: string[];
}

export interface AnleitungKopf {
  id: string;
  titel: string;
  beschreibung: string | null;
  erstelltVon: string;
  erstelltAm: Date;
  geaendertVon: string;
  geaendertAm: Date;
}

export interface AnleitungDaten extends AnleitungKopf {
  schritte: AnleitungSchrittDaten[];
}

/** A row of the overview: the head plus what the search needs from the steps. */
export interface AnleitungListeDaten extends AnleitungKopf {
  schrittTitel: string[];
  schrittAnzahl: number;
}

export interface AnleitungAnlegen {
  titel: string;
  beschreibung: string | null;
  sub: string;
}

export interface AnleitungErsetzen {
  titel: string;
  beschreibung: string | null;
  schritte: { titel: string | null; inhalt: AnleitungInhalt; bilder: string[] }[];
}

export type ErsetzenErgebnis = 'ok' | 'nicht_gefunden' | 'konflikt';

export interface AnleitungenStore {
  /** All Anleitungen sorted by title. */
  liste(): Promise<AnleitungListeDaten[]>;
  holen(id: string): Promise<AnleitungDaten | undefined>;
  /** Creates an Anleitung without steps; returns its id. */
  anlegen(daten: AnleitungAnlegen): Promise<string>;
  /**
   * Replaces title, description and all steps. `erwartetGeaendertAm` is the version the caller
   * loaded: if the stored `geaendertAm` differs, nothing changes (`konflikt`).
   */
  ersetzen(
    id: string,
    erwartetGeaendertAm: Date,
    daten: AnleitungErsetzen,
    sub: string,
  ): Promise<ErsetzenErgebnis>;
  /** Deletes the Anleitung with its steps; false when it does not exist. */
  loeschen(id: string): Promise<boolean>;
}

/** Sorting of the overview: by title, German collation. */
export const nachTitel = (a: { titel: string }, b: { titel: string }): number =>
  a.titel.localeCompare(b.titel, 'de');

const kopfVon = (r: AnleitungRow): AnleitungKopf => ({
  id: r.id,
  titel: r.titel,
  beschreibung: r.beschreibung,
  erstelltVon: r.erstelltVon,
  erstelltAm: r.erstelltAm,
  geaendertVon: r.geaendertVon,
  geaendertAm: r.geaendertAm,
});

const schrittVon = (r: AnleitungSchrittRow): AnleitungSchrittDaten => ({
  id: r.id,
  titel: r.titel,
  inhalt: JSON.parse(r.inhalt) as AnleitungInhalt,
  bilder: JSON.parse(r.bilder) as string[],
});

export function createAnleitungenStore(db: Db): AnleitungenStore {
  const schritteVon = (id: string) =>
    db
      .select()
      .from(anleitungSchritte)
      .where(eq(anleitungSchritte.anleitungId, id))
      .orderBy(asc(anleitungSchritte.position));

  return {
    async liste() {
      const [zeilen, schritte] = await Promise.all([
        db.select().from(anleitungen),
        db
          .select({
            anleitungId: anleitungSchritte.anleitungId,
            position: anleitungSchritte.position,
            titel: anleitungSchritte.titel,
          })
          .from(anleitungSchritte),
      ]);
      return zeilen
        .map((r) => {
          const eigene = schritte
            .filter((s) => s.anleitungId === r.id)
            .sort((a, b) => a.position - b.position);
          return {
            ...kopfVon(r),
            schrittTitel: eigene.flatMap((s) => (s.titel ? [s.titel] : [])),
            schrittAnzahl: eigene.length,
          };
        })
        .sort(nachTitel);
    },

    async holen(id) {
      const [r] = await db.select().from(anleitungen).where(eq(anleitungen.id, id));
      if (!r) return undefined;
      return { ...kopfVon(r), schritte: (await schritteVon(id)).map(schrittVon) };
    },

    async anlegen(daten) {
      const id = randomUUID();
      // Explicit timestamps (ms precision) so that `geaendertAm` survives the round trip through JSON.
      const jetzt = new Date();
      await db.insert(anleitungen).values({
        id,
        titel: daten.titel,
        beschreibung: daten.beschreibung,
        erstelltVon: daten.sub,
        erstelltAm: jetzt,
        geaendertVon: daten.sub,
        geaendertAm: jetzt,
      });
      return id;
    },

    async ersetzen(id, erwartetGeaendertAm, daten, sub) {
      return db.transaction(async (tx) => {
        const geaendert = await tx
          .update(anleitungen)
          .set({
            titel: daten.titel,
            beschreibung: daten.beschreibung,
            geaendertVon: sub,
            geaendertAm: new Date(),
          })
          .where(and(eq(anleitungen.id, id), eq(anleitungen.geaendertAm, erwartetGeaendertAm)))
          .returning({ id: anleitungen.id });
        if (geaendert.length === 0) {
          const [da] = await tx
            .select({ id: anleitungen.id })
            .from(anleitungen)
            .where(eq(anleitungen.id, id));
          return da ? 'konflikt' : 'nicht_gefunden';
        }
        await tx.delete(anleitungSchritte).where(eq(anleitungSchritte.anleitungId, id));
        if (daten.schritte.length > 0) {
          await tx.insert(anleitungSchritte).values(
            daten.schritte.map((s, position) => ({
              id: randomUUID(),
              anleitungId: id,
              position,
              titel: s.titel,
              inhalt: JSON.stringify(s.inhalt),
              bilder: JSON.stringify(s.bilder),
            })),
          );
        }
        return 'ok';
      });
    },

    async loeschen(id) {
      return db.transaction(async (tx) => {
        await tx.delete(anleitungSchritte).where(eq(anleitungSchritte.anleitungId, id));
        const weg = await tx
          .delete(anleitungen)
          .where(eq(anleitungen.id, id))
          .returning({ id: anleitungen.id });
        return weg.length > 0;
      });
    },
  };
}
