import { eq, isNull, lt, or } from 'drizzle-orm';
import type { Db } from './db/client';
import { mailAbruf } from './db/schema';
import { istKonflikt } from './db/wiederholung';

// State and lease of a mail job (table `mail_abruf`, one row per job). The Party-Mail has its own methods in
// `PrivatpartysStore` (row `partymail`); the Rechnungs-Mail uses this store with the row `rechnungsmail`.

export interface MailAbrufStatus {
  letzterAbruf: Date | null;
  fehler: string | null;
}

export interface MailAbrufStore {
  status(): Promise<MailAbrufStatus>;
  statusSetzen(stand: Partial<MailAbrufStatus>): Promise<void>;
  /**
   * Claims the run (lease until `bis`) with a single conditional write, also on the very first run when the row
   * does not exist yet. False when another run holds an unexpired lease.
   */
  belegen(jetzt: Date, bis: Date): Promise<boolean>;
  /** Releases the lease. */
  freigeben(): Promise<void>;
}

export const RECHNUNGSMAIL_ABRUF_ID = 'rechnungsmail';

export function createMailAbrufStore(db: Db, id: string): MailAbrufStore {
  return {
    async status() {
      const [row] = await db.select().from(mailAbruf).where(eq(mailAbruf.id, id));
      return { letzterAbruf: row?.letzterAbruf ?? null, fehler: row?.fehler ?? null };
    },
    async statusSetzen(stand) {
      const werte = {
        ...(stand.letzterAbruf !== undefined && { letzterAbruf: stand.letzterAbruf }),
        ...(stand.fehler !== undefined && { fehler: stand.fehler }),
      };
      await db
        .insert(mailAbruf)
        .values({ id, ...werte })
        .onConflictDoUpdate({ target: mailAbruf.id, set: werte });
    },
    async belegen(jetzt, bis) {
      // 40001 means another run claimed the row at the same moment: treat it as "already running".
      try {
        const rows = await db
          .insert(mailAbruf)
          .values({ id, laeuftBis: bis })
          .onConflictDoUpdate({
            target: mailAbruf.id,
            set: { laeuftBis: bis },
            setWhere: or(isNull(mailAbruf.laeuftBis), lt(mailAbruf.laeuftBis, jetzt)),
          })
          .returning({ id: mailAbruf.id });
        return rows.length > 0;
      } catch (err) {
        if (istKonflikt(err)) return false;
        throw err;
      }
    },
    async freigeben() {
      await db.update(mailAbruf).set({ laeuftBis: null }).where(eq(mailAbruf.id, id));
    },
  };
}

/** In-memory store for tests; `zustand.belegtBis` simulates a run that holds the lease. */
export function createFakeMailAbrufStore() {
  const zustand = {
    status: { letzterAbruf: null, fehler: null } as MailAbrufStatus,
    belegtBis: null as Date | null,
  };
  const store: MailAbrufStore = {
    async status() {
      return { ...zustand.status };
    },
    async statusSetzen(stand) {
      zustand.status = { ...zustand.status, ...stand };
    },
    async belegen(jetzt, bis) {
      if (zustand.belegtBis && zustand.belegtBis > jetzt) return false;
      zustand.belegtBis = bis;
      return true;
    },
    async freigeben() {
      zustand.belegtBis = null;
    },
  };
  return { store, zustand };
}
