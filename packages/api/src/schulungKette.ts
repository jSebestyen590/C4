import { randomUUID } from 'node:crypto';
import {
  istAbschlussTyp,
  pruefeSchulungsKette,
  schulungsEintragHash,
  type KettenSchulungsEintrag,
  type SchulungEintragInhalt,
  type SchulungEintragTyp,
  type SchulungsArchivDaten,
  type SchulungsKettenErgebnis,
} from '@c4/shared';
import { asc, eq, gt, sql } from 'drizzle-orm';
import type { Db } from './db/client';
import { schulungEintraege, schulungZaehler } from './db/schema';

// Hash chain of the Schulungen (docs/schulungen.md): append, load, verify. Entries are only ever
// inserted; the counter row `kette` is the only row that is updated (UPDATE ... RETURNING makes
// parallel appends conflict, `db.transaction` retries them, see db/wiederholung.ts).

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Anything that can read: the database or a transaction. */
export type KetteQ = Pick<Db, 'select'>;

const KETTE_SEITE = 500;

export interface EintragEntwurf {
  typ: SchulungEintragTyp;
  terminId: string;
  /** `abschluss`/`nachtrag`: the Abschluss facts; `bestaetigung`/`ablehnung`: `{ sub }`. */
  inhalt: SchulungEintragInhalt;
  erstelltVon: string;
}

/** Builds the next entry (hash included) from the counter state. Pure. */
export async function eintragErzeugen(
  zaehler: { wert: number; letzterHash: string },
  entwurf: EintragEntwurf,
  jetzt: Date,
  id: string = randomUUID(),
): Promise<KettenSchulungsEintrag> {
  const roh = {
    seq: zaehler.wert,
    id,
    typ: entwurf.typ,
    terminId: entwurf.terminId,
    inhalt:
      istAbschlussTyp(entwurf.typ) && 'teilnehmende' in entwurf.inhalt
        ? { ...entwurf.inhalt, teilnehmende: [...entwurf.inhalt.teilnehmende].sort() }
        : entwurf.inhalt,
    erstelltVon: entwurf.erstelltVon,
    erstelltAm: jetzt.toISOString(),
  };
  return {
    ...roh,
    prevHash: zaehler.letzterHash,
    hash: await schulungsEintragHash(zaehler.letzterHash, roh),
  };
}

/**
 * Appends an entry inside the caller's transaction (which also does the factual checks): bumps the
 * counter (UPDATE ... RETURNING, so a parallel append conflicts), inserts the entry and stores its
 * hash in the counter.
 */
export async function eintragAnhaengen(
  tx: Tx,
  entwurf: EintragEntwurf,
  jetzt: Date = new Date(),
): Promise<{ seq: number; id: string; hash: string }> {
  const [zaehler] = await tx
    .update(schulungZaehler)
    .set({ wert: sql`${schulungZaehler.wert} + 1` })
    .where(eq(schulungZaehler.name, 'kette'))
    .returning({ wert: schulungZaehler.wert, letzterHash: schulungZaehler.letzterHash });
  if (!zaehler) throw new Error('Der Schulungs-Zähler fehlt (Migration 0293).');
  const e = await eintragErzeugen(zaehler, entwurf, jetzt);
  await tx.insert(schulungEintraege).values({
    seq: e.seq,
    id: e.id,
    typ: e.typ,
    terminId: e.terminId,
    inhalt: JSON.stringify(e.inhalt),
    erstelltVon: e.erstelltVon,
    erstelltAm: new Date(e.erstelltAm),
    prevHash: e.prevHash,
    hash: e.hash,
  });
  await tx
    .update(schulungZaehler)
    .set({ letzterHash: e.hash })
    .where(eq(schulungZaehler.name, 'kette'));
  return { seq: e.seq, id: e.id, hash: e.hash };
}

/** Maps a stored row to a chain entry (`inhalt` is JSON text). */
export function zeileZuEintrag(z: typeof schulungEintraege.$inferSelect): KettenSchulungsEintrag {
  return {
    seq: z.seq,
    id: z.id,
    typ: z.typ,
    terminId: z.terminId,
    inhalt: JSON.parse(z.inhalt) as SchulungEintragInhalt,
    erstelltVon: z.erstelltVon,
    erstelltAm: z.erstelltAm.toISOString(),
    prevHash: z.prevHash,
    hash: z.hash,
  };
}

/** All entries ordered by `seq`, optionally only those after `nachSeq` (default: all). */
export async function eintraegeLaden(q: KetteQ, nachSeq = 0): Promise<KettenSchulungsEintrag[]> {
  const aus: KettenSchulungsEintrag[] = [];
  for (let nach = nachSeq; ;) {
    const seite = await q
      .select()
      .from(schulungEintraege)
      .where(gt(schulungEintraege.seq, nach))
      .orderBy(asc(schulungEintraege.seq))
      .limit(KETTE_SEITE);
    if (seite.length === 0) break;
    aus.push(...seite.map(zeileZuEintrag));
    nach = seite[seite.length - 1]!.seq;
  }
  return aus;
}

/** The entries of one Termin ordered by `seq`. */
export async function eintraegeJeTermin(
  q: KetteQ,
  terminId: string,
): Promise<KettenSchulungsEintrag[]> {
  const zeilen = await q
    .select()
    .from(schulungEintraege)
    .where(eq(schulungEintraege.terminId, terminId))
    .orderBy(asc(schulungEintraege.seq));
  return zeilen.map(zeileZuEintrag);
}

/** The chain (after `nachSeq`) and the counter row, read from one snapshot. */
export async function ketteLaden(
  db: Db,
  nachSeq = 0,
): Promise<{
  eintraege: KettenSchulungsEintrag[];
  zaehler: { wert: number; letzterHash: string };
}> {
  return db.transaction(async (tx) => {
    const eintraege = await eintraegeLaden(tx, nachSeq);
    const [z] = await tx.select().from(schulungZaehler).where(eq(schulungZaehler.name, 'kette'));
    return { eintraege, zaehler: { wert: z?.wert ?? 0, letzterHash: z?.letzterHash ?? '' } };
  });
}

/** Verifies the chain in the database against the counter and, if given, the archive. */
export async function kettePruefen(
  db: Db,
  archiv: SchulungsArchivDaten | null = null,
): Promise<SchulungsKettenErgebnis> {
  const { eintraege, zaehler } = await ketteLaden(db);
  return pruefeSchulungsKette(eintraege, zaehler, archiv);
}
