import { randomUUID } from 'node:crypto';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import type { FeedbackArt, FeedbackEintragTyp, FeedbackStatus } from '@c4/shared';
import type { Db } from './db/client';
import { feedback, feedbackEintraege } from './db/schema';

// Feedback (see docs/feedback.md): reports and ideas of members with a thread of comments and status events.

export interface FeedbackDaten {
  id: string;
  art: FeedbackArt;
  titel: string;
  text: string;
  seite: string | null;
  geraet: string | null;
  bildKey: string | null;
  /** Cognito sub */
  erstelltVon: string;
  erstelltAm: Date;
  bearbeitetAm: Date | null;
  status: FeedbackStatus;
  abgeschlossenVon: string | null;
  abgeschlossenAm: Date | null;
  letzteAktivitaet: Date;
}

export interface FeedbackEintragDaten {
  id: string;
  feedbackId: string;
  typ: FeedbackEintragTyp;
  /** Cognito sub */
  autor: string;
  text: string | null;
  erstelltAm: Date;
  bearbeitetAm: Date | null;
}

export interface FeedbackListenEintrag extends FeedbackDaten {
  anzahlKommentare: number;
}

export interface FeedbackAnlegenDaten {
  art: FeedbackArt;
  titel: string;
  text: string;
  seite: string | null;
  geraet: string | null;
  bildKey: string | null;
  erstelltVon: string;
}

export interface FeedbackAenderungDaten {
  art: FeedbackArt;
  titel: string;
  text: string;
  bildKey: string | null;
}

export interface FeedbackStore {
  /** Feedbacks in the status, newest activity first, with the number of comments. */
  liste(status: FeedbackStatus): Promise<FeedbackListenEintrag[]>;
  /** The Feedback with its thread (oldest entry first). */
  byId(
    id: string,
  ): Promise<{ feedback: FeedbackDaten; eintraege: FeedbackEintragDaten[] } | undefined>;
  anlegen(daten: FeedbackAnlegenDaten): Promise<string>;
  /** Sets `bearbeitetAm`; false when the Feedback does not exist. */
  aendern(id: string, daten: FeedbackAenderungDaten): Promise<boolean>;
  /** Deletes the Feedback and its thread; false when it does not exist. */
  loeschen(id: string): Promise<boolean>;
  /** Appends a comment and bumps `letzteAktivitaet`; returns the entry id. */
  kommentarAnlegen(feedbackId: string, autor: string, text: string): Promise<string>;
  /** Changes the text of a comment and sets `bearbeitetAm`; false when it does not exist. */
  kommentarAendern(eintragId: string, text: string): Promise<boolean>;
  kommentarLoeschen(eintragId: string): Promise<boolean>;
  /** Closes or reopens: sets the status, appends the event entry (optional comment as text), bumps `letzteAktivitaet`. */
  statusSetzen(
    id: string,
    status: FeedbackStatus,
    autor: string,
    kommentar: string | null,
  ): Promise<boolean>;
}

export function createFeedbackStore(db: Db): FeedbackStore {
  const eintrag = (r: typeof feedbackEintraege.$inferSelect): FeedbackEintragDaten => r;
  return {
    async liste(status) {
      const rows = await db
        .select()
        .from(feedback)
        .where(eq(feedback.status, status))
        .orderBy(desc(feedback.letzteAktivitaet));
      if (rows.length === 0) return [];
      const zahlen = await db
        .select({ feedbackId: feedbackEintraege.feedbackId, n: sql<number>`count(*)::int` })
        .from(feedbackEintraege)
        .where(
          sql`${inArray(
            feedbackEintraege.feedbackId,
            rows.map((r) => r.id),
          )} and ${feedbackEintraege.typ} = 'kommentar'`,
        )
        .groupBy(feedbackEintraege.feedbackId);
      const nachId = new Map(zahlen.map((z) => [z.feedbackId, z.n]));
      return rows.map((r) => ({ ...r, anzahlKommentare: nachId.get(r.id) ?? 0 }));
    },

    async byId(id) {
      const [row] = await db.select().from(feedback).where(eq(feedback.id, id));
      if (!row) return undefined;
      const eintraege = await db
        .select()
        .from(feedbackEintraege)
        .where(eq(feedbackEintraege.feedbackId, id))
        .orderBy(feedbackEintraege.erstelltAm);
      return { feedback: row, eintraege: eintraege.map(eintrag) };
    },

    async anlegen(daten) {
      const id = randomUUID();
      await db.insert(feedback).values({ id, ...daten });
      return id;
    },

    async aendern(id, daten) {
      const rows = await db
        .update(feedback)
        .set({ ...daten, bearbeitetAm: new Date() })
        .where(eq(feedback.id, id))
        .returning({ id: feedback.id });
      return rows.length > 0;
    },

    async loeschen(id) {
      return db.transaction(async (tx) => {
        await tx.delete(feedbackEintraege).where(eq(feedbackEintraege.feedbackId, id));
        const rows = await tx
          .delete(feedback)
          .where(eq(feedback.id, id))
          .returning({ id: feedback.id });
        return rows.length > 0;
      });
    },

    async kommentarAnlegen(feedbackId, autor, text) {
      const id = randomUUID();
      await db.transaction(async (tx) => {
        await tx
          .insert(feedbackEintraege)
          .values({ id, feedbackId, typ: 'kommentar', autor, text });
        await tx
          .update(feedback)
          .set({ letzteAktivitaet: new Date() })
          .where(eq(feedback.id, feedbackId));
      });
      return id;
    },

    async kommentarAendern(eintragId, text) {
      const rows = await db
        .update(feedbackEintraege)
        .set({ text, bearbeitetAm: new Date() })
        .where(eq(feedbackEintraege.id, eintragId))
        .returning({ id: feedbackEintraege.id });
      return rows.length > 0;
    },

    async kommentarLoeschen(eintragId) {
      const rows = await db
        .delete(feedbackEintraege)
        .where(eq(feedbackEintraege.id, eintragId))
        .returning({ id: feedbackEintraege.id });
      return rows.length > 0;
    },

    async statusSetzen(id, status, autor, kommentar) {
      return db.transaction(async (tx) => {
        const jetzt = new Date();
        const rows = await tx
          .update(feedback)
          .set({
            status,
            abgeschlossenVon: status === 'abgeschlossen' ? autor : null,
            abgeschlossenAm: status === 'abgeschlossen' ? jetzt : null,
            letzteAktivitaet: jetzt,
          })
          .where(eq(feedback.id, id))
          .returning({ id: feedback.id });
        if (rows.length === 0) return false;
        await tx.insert(feedbackEintraege).values({
          id: randomUUID(),
          feedbackId: id,
          typ: status === 'abgeschlossen' ? 'abgeschlossen' : 'wiedergeoeffnet',
          autor,
          text: kommentar,
          erstelltAm: jetzt,
        });
        return true;
      });
    },
  };
}
