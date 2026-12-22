import { describe, expect, it, vi } from 'vitest';
import { GENESIS_HASH, pruefeSchulungsKette } from '@c4/shared';
import { exporteAusfuehren, schulungExport } from './schulungExport';
import { createFakeSchulungenStore } from './schulungen.fake';

const archivFake = () => {
  const dateien = new Map<string, string>();
  return {
    dateien,
    archiv: {
      exportSchreiben: async (k: string, inhalt: string | Uint8Array) => {
        dateien.set(k, String(inhalt));
      },
    },
  };
};

async function aufbau() {
  const events = new Map([
    [
      'e1',
      { id: 'e1', beginn: new Date('2026-12-01T17:00:00Z'), abgesagt: false, titel: 'Hygiene' },
    ],
  ]);
  const f = createFakeSchulungenStore({ events, aktive: () => ['a', 'b'], posten: new Map() });
  const id = await f.store.anlegen({ name: 'Hygiene', beschreibung: null, gueltigkeitMonate: 24 });
  const terminId = f.terminAnlegen(id, 'e1', 4);
  return { ...f, terminId };
}

describe('schulungExport', () => {
  it('writes only an anchor without entries', async () => {
    const { store, exporte } = await aufbau();
    const { archiv, dateien } = archivFake();
    await schulungExport({ store, archiv }, new Date('2027-01-05T02:00:00Z'));
    expect([...dateien.keys()]).toEqual(['schulungen/anker/2027-01-05-0.json']);
    expect(JSON.parse(dateien.get('schulungen/anker/2027-01-05-0.json')!)).toMatchObject({
      bis_seq: 0,
      kopf_hash: GENESIS_HASH,
    });
    expect(exporte).toHaveLength(1);
  });

  it('exports only entries since the last export, checkable against the chain', async () => {
    const f = await aufbau();
    const { archiv, dateien } = archivFake();
    await f.store.abschliessen(f.terminId, { teilnehmende: ['a', 'b'] }, 'a', new Date());
    await f.store.antworten(f.terminId, 'a', true);
    const r1 = await schulungExport({ store: f.store, archiv }, new Date('2027-01-05T02:00:00Z'));
    expect(r1).toEqual({ neu: 2, bisSeq: 2 });
    expect(dateien.get('schulungen/export/2027-01-05-0-2.jsonl')!.trim().split('\n')).toHaveLength(
      2,
    );
    await f.store.antworten(f.terminId, 'b', false);
    const r2 = await schulungExport({ store: f.store, archiv }, new Date('2027-01-06T02:00:00Z'));
    expect(r2).toEqual({ neu: 1, bisSeq: 3 });
    expect(dateien.get('schulungen/export/2027-01-06-2-3.jsonl')!.trim().split('\n')).toHaveLength(
      1,
    );
    // nothing new: only the anchor
    await schulungExport({ store: f.store, archiv }, new Date('2027-01-07T02:00:00Z'));
    expect(dateien.has('schulungen/export/2027-01-07-3-3.jsonl')).toBe(false);
    expect(f.exporte.map((e) => e.bisSeq)).toEqual([2, 3, 3]);
    // the written objects pass the chain check
    const objekte = [...dateien].map(([schluessel, text]) => ({ schluessel, versionen: [text] }));
    const ergebnis = await pruefeSchulungsKette(
      f.eintraege,
      { wert: 3, letzterHash: f.eintraege[2]!.hash },
      { objekte },
    );
    expect(ergebnis).toMatchObject({ fehler: [], exporte: 2, anker: 3, nichtExportiert: 0 });
  });
  it('retries on the same day with the same keys and passes the chain check', async () => {
    const f = await aufbau();
    const { archiv, dateien } = archivFake();
    await f.store.abschliessen(f.terminId, { teilnehmende: ['a', 'b'] }, 'a', new Date());
    vi.spyOn(f.store, 'exportEintragen').mockRejectedValueOnce(new Error('DB weg'));
    await expect(
      schulungExport({ store: f.store, archiv }, new Date('2027-01-05T02:00:00Z')),
    ).rejects.toThrow();
    const exportAlt = dateien.get('schulungen/export/2027-01-05-0-1.jsonl');
    await schulungExport({ store: f.store, archiv }, new Date('2027-01-05T02:05:00Z'));
    expect([...dateien.keys()].sort()).toEqual([
      'schulungen/anker/2027-01-05-1.json',
      'schulungen/export/2027-01-05-0-1.jsonl',
    ]);
    expect(dateien.get('schulungen/export/2027-01-05-0-1.jsonl')).toBe(exportAlt);
  });
});

describe('exporteAusfuehren', () => {
  const gut = async () => ({ neu: 1, bisSeq: 2 });
  const schlecht = async () => {
    throw new Error('S3 weg');
  };

  it('reports both results', async () => {
    expect(await exporteAusfuehren({ finanzen: gut, schulungen: gut })).toEqual({
      ok: true,
      finanzen: { neu: 1, bisSeq: 2 },
      schulungen: { neu: 1, bisSeq: 2 },
    });
  });

  it('runs both steps, then throws with both messages when one failed', async () => {
    let schulungenLief = false;
    await expect(
      exporteAusfuehren({
        finanzen: schlecht,
        schulungen: async () => {
          schulungenLief = true;
          return { neu: 0, bisSeq: 0 };
        },
      }),
    ).rejects.toThrow('Finanzen: S3 weg');
    expect(schulungenLief).toBe(true);
    await expect(exporteAusfuehren({ finanzen: schlecht, schulungen: schlecht })).rejects.toThrow(
      /Finanzen: S3 weg; Schulungen: S3 weg/,
    );
  });
});
