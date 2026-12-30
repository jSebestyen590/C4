import { schulungsExportZeile } from '@c4/shared';
import type { Finanzarchiv } from './finanzarchiv';
import { datumBerlin } from './finanzenBelege';
import type { SchulungenStore } from './schulungen';

/**
 * Daily export of the Schulungen chain (docs/schulungen.md): all entries since the last export as
 * canonical JSON lines to `schulungen/export/<date>-<von>-<bis>.jsonl` (skipped without new
 * entries) and the chain head to `schulungen/anker/<date>-<bis>.json`, same bucket as the
 * Finanzarchiv. The sequence range in the key makes a retry on the same day idempotent.
 */
export async function schulungExport(
  deps: {
    store: Pick<SchulungenStore, 'kettenDaten' | 'letzterExportSeq' | 'exportEintragen'>;
    archiv: Pick<Finanzarchiv, 'exportSchreiben'>;
  },
  jetzt: Date,
): Promise<{ neu: number; bisSeq: number }> {
  const datum = datumBerlin(jetzt);
  const vonSeq = await deps.store.letzterExportSeq();
  const { eintraege, zaehler } = await deps.store.kettenDaten(vonSeq);
  const letzte = eintraege.at(-1);
  const bisSeq = letzte?.seq ?? zaehler.wert;
  const kopfHash = letzte?.hash ?? zaehler.letzterHash;
  if (eintraege.length > 0)
    await deps.archiv.exportSchreiben(
      `schulungen/export/${datum}-${vonSeq + 1}-${bisSeq}.jsonl`,
      eintraege.map((e) => schulungsExportZeile(e) + '\n').join(''),
    );
  const erstelltAm = jetzt.toISOString();
  const schluessel = `schulungen/anker/${datum}-${bisSeq}.json`;
  await deps.archiv.exportSchreiben(
    schluessel,
    JSON.stringify({ bis_seq: bisSeq, kopf_hash: kopfHash, erstellt_am: erstelltAm }),
  );
  await deps.store.exportEintragen({ bisSeq, kopfHash, schluessel, erstelltAm: jetzt });
  return { neu: eintraege.length, bisSeq };
}

/**
 * Runs the Finanzen and the Schulungen export as two independent steps: a failure of one does not
 * stop the other. When at least one failed, it throws afterwards (both messages), so the Lambda
 * error stays visible (async retries are off; a rerun the same day writes the same keys).
 */
export async function exporteAusfuehren(schritte: {
  finanzen: () => Promise<{ neu: number; bisSeq: number }>;
  schulungen: () => Promise<{ neu: number; bisSeq: number }>;
}): Promise<{
  ok: true;
  finanzen: { neu: number; bisSeq: number };
  schulungen: { neu: number; bisSeq: number };
}> {
  const lauf = async (name: string, f: () => Promise<{ neu: number; bisSeq: number }>) => {
    try {
      return await f();
    } catch (err) {
      console.error(`Export ${name} failed`, err);
      return { fehler: err instanceof Error ? err.message : String(err) };
    }
  };
  const finanzen = await lauf('Finanzen', schritte.finanzen);
  const schulungen = await lauf('Schulungen', schritte.schulungen);
  if ('fehler' in finanzen || 'fehler' in schulungen) {
    const meldungen = [
      'fehler' in finanzen ? `Finanzen: ${finanzen.fehler}` : null,
      'fehler' in schulungen ? `Schulungen: ${schulungen.fehler}` : null,
    ].filter((m) => m !== null);
    throw new Error(`Export fehlgeschlagen. ${meldungen.join('; ')}`);
  }
  return { ok: true, finanzen, schulungen };
}
