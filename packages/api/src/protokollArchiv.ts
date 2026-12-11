import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { and, asc, desc, eq, lte, or } from 'drizzle-orm';
import type { ProtokollArchivAendern } from '@c4/shared';
import type { Db } from './db/client';
import {
  protokollArchiv,
  protokollArchivSeiten,
  type ProtokollArchivRow,
  type ProtokollArchivSeiteRow,
} from './db/schema';
import { istEindeutigVerletzt } from './kalender';
import type { Ueberschrift } from './pdfGliederung';

// Archived minutes: old PDFs with the extracted text per page (see docs/plans/protokoll-suche.md).
// The rows are written by the import script; the app only reads, corrects and deletes them.

export type ProtokollArchivEintrag = ProtokollArchivRow;
export type ProtokollArchivSeite = ProtokollArchivSeiteRow;

/** A new archive entry (the store sets the timestamps and `geaendertVon` = null). */
export type ProtokollArchivNeu = Omit<
  ProtokollArchivRow,
  'id' | 'erstelltAm' | 'geaendertAm' | 'geaendertVon' | 'seiten'
> & { id?: string };

/** A PDF with this SHA-256 is already archived. */
export class ProtokollArchivExistiert extends Error {}

export interface ProtokollArchivStore {
  /** All entries, newest first. */
  alle(): Promise<ProtokollArchivEintrag[]>;
  holen(id: string): Promise<ProtokollArchivEintrag | undefined>;
  /** The text of every page of every entry (for building the search index). */
  seitenAlle(): Promise<ProtokollArchivSeite[]>;
  /** The text of the given pages (primary key lookup, for the excerpts of the search). */
  seitenHolen(paare: { archivId: string; seite: number }[]): Promise<ProtokollArchivSeite[]>;
  /**
   * Headings of the pages `1..bisSeite` of each entry (one query, without the page texts); pages
   * without derived headings are left out.
   */
  ueberschriftenHolen(
    paare: { archivId: string; bisSeite: number }[],
  ): Promise<{ archivId: string; seite: number; ueberschriften: Ueberschrift[] }[]>;
  /** Corrects date, kind and title; undefined when the entry does not exist. */
  aendern(
    id: string,
    daten: ProtokollArchivAendern,
    sub: string,
  ): Promise<ProtokollArchivEintrag | undefined>;
  /** Deletes the entry and its pages; returns it (for its file), undefined when it does not exist. */
  loeschen(id: string): Promise<ProtokollArchivEintrag | undefined>;
  /**
   * Import only: stores the entry with the text of its pages (`seitenTexte[0]` is page 1; `seiten`
   * follows from it; `ueberschriften[i]` = headings of page i + 1). Throws `ProtokollArchivExistiert` for a known SHA-256.
   */
  anlegen(
    eintrag: ProtokollArchivNeu,
    seitenTexte: string[],
    ueberschriften?: Ueberschrift[][],
  ): Promise<ProtokollArchivEintrag>;
}

/** Rows per statement: keeps one insert or delete well below the DSQL limits. */
const BATCH = 100;

export function createProtokollArchivStore(db: Db): ProtokollArchivStore {
  return {
    alle: () =>
      db
        .select()
        .from(protokollArchiv)
        .orderBy(desc(protokollArchiv.datum), asc(protokollArchiv.titel)),
    async holen(id) {
      const [row] = await db.select().from(protokollArchiv).where(eq(protokollArchiv.id, id));
      return row;
    },
    seitenAlle: () =>
      db
        .select()
        .from(protokollArchivSeiten)
        .orderBy(asc(protokollArchivSeiten.archivId), asc(protokollArchivSeiten.seite)),
    async seitenHolen(paare) {
      const ids = [...new Set(paare.map((p) => p.archivId))];
      if (ids.length === 0) return [];
      // One lookup per entry by (archiv_id, seite) range: the pages of one entry are few.
      const ergebnis: ProtokollArchivSeite[] = [];
      for (const archivId of ids) {
        const gesucht = new Set(paare.filter((p) => p.archivId === archivId).map((p) => p.seite));
        const rows = await db
          .select()
          .from(protokollArchivSeiten)
          .where(eq(protokollArchivSeiten.archivId, archivId));
        ergebnis.push(...rows.filter((r) => gesucht.has(r.seite)));
      }
      return ergebnis;
    },
    async ueberschriftenHolen(paare) {
      if (paare.length === 0) return [];
      const rows = await db
        .select({
          archivId: protokollArchivSeiten.archivId,
          seite: protokollArchivSeiten.seite,
          ueberschriften: protokollArchivSeiten.ueberschriften,
        })
        .from(protokollArchivSeiten)
        .where(
          or(
            ...paare.map((p) =>
              and(
                eq(protokollArchivSeiten.archivId, p.archivId),
                lte(protokollArchivSeiten.seite, p.bisSeite),
              ),
            ),
          ),
        )
        .orderBy(asc(protokollArchivSeiten.archivId), asc(protokollArchivSeiten.seite));
      return rows.flatMap((r) =>
        r.ueberschriften
          ? [
              {
                archivId: r.archivId,
                seite: r.seite,
                ueberschriften: JSON.parse(r.ueberschriften) as Ueberschrift[],
              },
            ]
          : [],
      );
    },
    async aendern(id, daten, sub) {
      const [row] = await db
        .update(protokollArchiv)
        .set({ ...daten, geaendertVon: sub, geaendertAm: new Date() })
        .where(eq(protokollArchiv.id, id))
        .returning();
      return row;
    },
    async loeschen(id) {
      const [row] = await db.delete(protokollArchiv).where(eq(protokollArchiv.id, id)).returning();
      if (!row) return undefined;
      await db.delete(protokollArchivSeiten).where(eq(protokollArchivSeiten.archivId, id));
      return row;
    },
    async anlegen(eintrag, seitenTexte, ueberschriften) {
      const [vorhanden] = await db
        .select({ id: protokollArchiv.id })
        .from(protokollArchiv)
        .where(eq(protokollArchiv.sha256, eintrag.sha256));
      if (vorhanden) throw new ProtokollArchivExistiert();
      const id = eintrag.id ?? randomUUID();
      // Pages first, the entry last: the entry only shows up once its pages are complete.
      for (let i = 0; i < seitenTexte.length; i += BATCH) {
        await db.insert(protokollArchivSeiten).values(
          seitenTexte.slice(i, i + BATCH).map((text, k) => ({
            archivId: id,
            seite: i + k + 1,
            text,
            ueberschriften: ueberschriften?.[i + k]?.length
              ? JSON.stringify(ueberschriften[i + k])
              : null,
          })),
        );
      }
      const jetzt = new Date();
      try {
        const [row] = await db
          .insert(protokollArchiv)
          .values({
            ...eintrag,
            id,
            seiten: seitenTexte.length,
            erstelltAm: jetzt,
            geaendertVon: null,
            geaendertAm: jetzt,
          })
          .returning();
        return row!;
      } catch (e) {
        await db.delete(protokollArchivSeiten).where(eq(protokollArchivSeiten.archivId, id));
        if (istEindeutigVerletzt(e)) throw new ProtokollArchivExistiert();
        throw e;
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Files (S3)
// ---------------------------------------------------------------------------------------------

const ANZEIGE_GUELTIG_S = 3600;

/** Object key of an archived PDF (in the profile picture bucket). */
export const protokollArchivSchluessel = (sha256: string): string =>
  `protokollarchiv/${sha256}.pdf`;

/** `Content-Disposition` that shows the PDF inline under its original name (RFC 5987). */
export const pdfInlineDisposition = (dateiname: string): string =>
  `inline; filename*=UTF-8''${encodeURIComponent(dateiname).replace(
    /['()*]/g,
    (z) => `%${z.charCodeAt(0).toString(16).toUpperCase()}`,
  )}`;

export interface ProtokollArchivDateien {
  /** Presigned GET for the PDF (an hour), shown inline. */
  anzeigeUrl(key: string, dateiname: string): Promise<string>;
  loeschen(key: string): Promise<void>;
  /** Import only. */
  hochladen(key: string, bytes: Uint8Array): Promise<void>;
}

export function createProtokollArchivDateien(
  bucket: string,
  region: string,
): ProtokollArchivDateien {
  const s3 = new S3Client({ region });
  return {
    anzeigeUrl: (key, dateiname) =>
      getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentType: 'application/pdf',
          ResponseContentDisposition: pdfInlineDisposition(dateiname),
        }),
        { expiresIn: ANZEIGE_GUELTIG_S },
      ),
    async loeschen(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async hochladen(key, bytes) {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: bytes,
          ContentType: 'application/pdf',
        }),
      );
    },
  };
}
