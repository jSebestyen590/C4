import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { ThemaAbschnitt, ThemaKurz, ThemaStatus } from '@c4/shared';
import type { Db } from './db/client';
import { themaKommentare, themen, type ThemaKommentarRow, type ThemaRow } from './db/schema';

// Themen (see docs/themen.md): topics members collect for the Sitzungen, with a flat list of comments.

export type ThemaDaten = ThemaRow;
export type ThemaKommentarDaten = ThemaKommentarRow;

/** A Thema as the pre-filling of a protocol needs it. */
export const alsThemaKurz = (t: ThemaDaten): ThemaKurz => ({
  id: t.id,
  titel: t.titel,
  beschreibung: t.beschreibung,
  erstelltVon: t.erstelltVon,
  abschnitt: t.abschnitt,
  erstelltAm: t.erstelltAm.toISOString(),
});

export interface ThemaAnlegen {
  titel: string;
  beschreibung: string;
  abschnitt: ThemaAbschnitt;
  erstelltVon: string;
}

export interface ThemaAenderung {
  titel: string;
  beschreibung: string;
  abschnitt: ThemaAbschnitt;
}

export type ThemaAendernErgebnis = 'ok' | 'nicht_gefunden' | 'geschlossen';
export type ThemaSchliessenErgebnis = 'ok' | 'nicht_gefunden' | 'bereits_geschlossen';

export interface ThemenStore {
  /** The Themen with the status (all without), oldest first. */
  liste(status?: ThemaStatus): Promise<ThemaDaten[]>;
  byId(id: string): Promise<ThemaDaten | undefined>;
  byIds(ids: readonly string[]): Promise<ThemaDaten[]>;
  anlegen(daten: ThemaAnlegen): Promise<string>;
  /** Changes an open Thema; a closed one stays as it is (`geschlossen`). */
  aendern(id: string, daten: ThemaAenderung, von: string): Promise<ThemaAendernErgebnis>;
  /** Closes an open Thema; `protokollId` null = outside a protocol. One conditional update, so closing twice is safe. */
  schliessen(id: string, von: string, protokollId: string | null): Promise<ThemaSchliessenErgebnis>;
  /** Reopens a Thema and clears who and when it was closed. False when it does not exist. */
  oeffnen(id: string, von: string): Promise<boolean>;
  /** Deletes the Thema with its comments. False when it does not exist. */
  loeschen(id: string): Promise<boolean>;
  /** Number of comments per Thema id (Themen without comments are missing). */
  kommentarAnzahlen(ids: readonly string[]): Promise<Map<string, number>>;
  /** The comments of a Thema, oldest first. */
  kommentare(themaId: string): Promise<ThemaKommentarDaten[]>;
  kommentarById(id: string): Promise<ThemaKommentarDaten | undefined>;
  kommentarAnlegen(themaId: string, von: string, text: string): Promise<string>;
  /** Changes the text and marks the comment as edited. False when it does not exist. */
  kommentarAendern(id: string, text: string): Promise<boolean>;
  kommentarLoeschen(id: string): Promise<boolean>;
}

export function createThemenStore(db: Db): ThemenStore {
  const holen = async (id: string): Promise<ThemaDaten | undefined> => {
    const [row] = await db.select().from(themen).where(eq(themen.id, id));
    return row;
  };

  return {
    async liste(status) {
      const rows = await db
        .select()
        .from(themen)
        .where(status ? eq(themen.status, status) : undefined)
        .orderBy(asc(themen.erstelltAm), asc(themen.id));
      return rows;
    },

    byId: holen,

    async byIds(ids) {
      if (ids.length === 0) return [];
      return db
        .select()
        .from(themen)
        .where(inArray(themen.id, [...ids]));
    },

    async anlegen(daten) {
      const id = randomUUID();
      await db.insert(themen).values({
        id,
        titel: daten.titel,
        beschreibung: daten.beschreibung,
        abschnitt: daten.abschnitt,
        erstelltVon: daten.erstelltVon,
      });
      return id;
    },

    async aendern(id, daten, von) {
      const rows = await db
        .update(themen)
        .set({ ...daten, geaendertVon: von, geaendertAm: new Date() })
        .where(and(eq(themen.id, id), eq(themen.status, 'offen')))
        .returning({ id: themen.id });
      if (rows.length > 0) return 'ok';
      return (await holen(id)) ? 'geschlossen' : 'nicht_gefunden';
    },

    async schliessen(id, von, protokollId) {
      const jetzt = new Date();
      const rows = await db
        .update(themen)
        .set({
          status: 'geschlossen',
          geschlossenVon: von,
          geschlossenAm: jetzt,
          geschlossenDurch: protokollId,
          geaendertVon: von,
          geaendertAm: jetzt,
        })
        .where(and(eq(themen.id, id), eq(themen.status, 'offen')))
        .returning({ id: themen.id });
      if (rows.length > 0) return 'ok';
      return (await holen(id)) ? 'bereits_geschlossen' : 'nicht_gefunden';
    },

    async oeffnen(id, von) {
      const rows = await db
        .update(themen)
        .set({
          status: 'offen',
          geschlossenVon: null,
          geschlossenAm: null,
          geschlossenDurch: null,
          geaendertVon: von,
          geaendertAm: new Date(),
        })
        .where(eq(themen.id, id))
        .returning({ id: themen.id });
      return rows.length > 0;
    },

    async loeschen(id) {
      return db.transaction(async (tx) => {
        await tx.delete(themaKommentare).where(eq(themaKommentare.themaId, id));
        const rows = await tx.delete(themen).where(eq(themen.id, id)).returning({ id: themen.id });
        return rows.length > 0;
      });
    },

    async kommentarAnzahlen(ids) {
      if (ids.length === 0) return new Map();
      const rows = await db
        .select({ themaId: themaKommentare.themaId, anzahl: sql<number>`count(*)::int` })
        .from(themaKommentare)
        .where(inArray(themaKommentare.themaId, [...ids]))
        .groupBy(themaKommentare.themaId);
      return new Map(rows.map((r) => [r.themaId, Number(r.anzahl)]));
    },

    async kommentare(themaId) {
      return db
        .select()
        .from(themaKommentare)
        .where(eq(themaKommentare.themaId, themaId))
        .orderBy(asc(themaKommentare.erstelltAm), asc(themaKommentare.id));
    },

    async kommentarById(id) {
      const [row] = await db.select().from(themaKommentare).where(eq(themaKommentare.id, id));
      return row;
    },

    async kommentarAnlegen(themaId, von, text) {
      const id = randomUUID();
      await db.insert(themaKommentare).values({ id, themaId, verfasstVon: von, text });
      return id;
    },

    async kommentarAendern(id, text) {
      const rows = await db
        .update(themaKommentare)
        .set({ text, geaendertAm: new Date() })
        .where(eq(themaKommentare.id, id))
        .returning({ id: themaKommentare.id });
      return rows.length > 0;
    },

    async kommentarLoeschen(id) {
      const rows = await db
        .delete(themaKommentare)
        .where(eq(themaKommentare.id, id))
        .returning({ id: themaKommentare.id });
      return rows.length > 0;
    },
  };
}
