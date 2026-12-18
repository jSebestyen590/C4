import { MAERKTE, type MarktId } from '@c4/shared';
import type { AngebotStore } from './angebote';
import type { MarktClient } from './angebote/gemeinsam';

export interface AngeboteJobDeps {
  /** The fetch function of each market. */
  clients: Record<MarktId, MarktClient>;
  store: Pick<AngebotStore, 'abrufStarten' | 'abrufErfolg' | 'abrufFehler'>;
}

export interface AngeboteJobErgebnis {
  /** Number of offers per market that was fetched successfully. */
  ok: Partial<Record<MarktId, number>>;
  /** Error message per failed market. */
  fehler: Partial<Record<MarktId, string>>;
}

/**
 * Fetches the offers of every active market, one after the other (docs/plans/angebote.md). A failing
 * market is recorded as a failed fetch and does not stop the others; the previous offers of a market stay
 * visible until its next successful fetch (the store replaces them only in `abrufErfolg`).
 */
export function angeboteAbrufen(deps: AngeboteJobDeps) {
  return async (): Promise<AngeboteJobErgebnis> => {
    const ergebnis: AngeboteJobErgebnis = { ok: {}, fehler: {} };
    for (const markt of MAERKTE.filter((m) => m.aktiv)) {
      const id = await deps.store.abrufStarten(markt.id);
      try {
        const liste = await deps.clients[markt.id]();
        if (liste.length === 0) {
          const meldung = 'Keine Angebote gefunden';
          await deps.store.abrufFehler(id, meldung);
          ergebnis.fehler[markt.id] = meldung;
          console.error(`Angebote ${markt.id}: ${meldung}`);
          continue;
        }
        await deps.store.abrufErfolg(id, liste);
        ergebnis.ok[markt.id] = liste.length;
        console.log(`Angebote ${markt.id}: ${liste.length} offers`);
      } catch (err) {
        const meldung = err instanceof Error ? err.message : String(err);
        console.error(`Angebote ${markt.id} failed`, meldung);
        ergebnis.fehler[markt.id] = meldung;
        try {
          await deps.store.abrufFehler(id, meldung);
        } catch (err2) {
          console.error(`Angebote ${markt.id}: could not record the failure`, err2);
        }
      }
    }
    return ergebnis;
  };
}
