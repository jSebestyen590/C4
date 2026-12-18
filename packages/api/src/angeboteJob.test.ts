import { describe, expect, it, vi } from 'vitest';
import { MARKT_IDS, type MarktId } from '@c4/shared';
import { angeboteAbrufen } from './angeboteJob';
import { createFakeAngebotStore } from './angebote.fake';
import type { AngebotEingabe } from './angebote';
import type { MarktClient } from './angebote/gemeinsam';

const eingabe = (n: number): AngebotEingabe => ({
  marktArtikelId: String(n),
  titel: `Artikel ${n}`,
  marke: null,
  mengeText: null,
  preisCent: 100,
  stattPreisCent: null,
  grundpreisCent: null,
  grundpreisEinheit: null,
  appPreisCent: null,
  appGrundpreisCent: null,
  gebindePreise: [],
  gueltigVon: null,
  gueltigBis: null,
  ean: null,
});

const clients = (ueberschreibe: Partial<Record<MarktId, MarktClient>> = {}) =>
  Object.fromEntries(
    MARKT_IDS.map((id) => [id, ueberschreibe[id] ?? (async () => [eingabe(1), eingabe(2)])]),
  ) as Record<MarktId, MarktClient>;

describe('angeboteAbrufen', () => {
  it('fetches every market and stores the offers', async () => {
    const store = createFakeAngebotStore();
    const r = await angeboteAbrufen({ clients: clients(), store })();
    expect(r.ok).toEqual({ selgros: 2, globus: 2, kaufland: 2, hit: 2 });
    expect(r.fehler).toEqual({});
    expect(await store.aktuelleAngebote()).toHaveLength(8);
    expect(await store.laufenderAbruf()).toBeUndefined();
  });

  it('records a failing market and still runs the others', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = createFakeAngebotStore();
    const r = await angeboteAbrufen({
      clients: clients({
        globus: async () => {
          throw new Error('Globus answered 503');
        },
      }),
      store,
    })();
    expect(r.fehler).toEqual({ globus: 'Globus answered 503' });
    expect(Object.keys(r.ok)).toEqual(['selgros', 'kaufland', 'hit']);
    const stand = await store.stand();
    expect(stand.find((s) => s.markt === 'globus')?.letzter).toMatchObject({
      status: 'fehler',
      fehler: 'Globus answered 503',
    });
    expect(stand.find((s) => s.markt === 'hit')?.letzter?.status).toBe('ok');
    expect(await store.laufenderAbruf()).toBeUndefined();
  });

  it('treats 0 offers as a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = createFakeAngebotStore();
    const r = await angeboteAbrufen({ clients: clients({ hit: async () => [] }), store })();
    expect(r.fehler).toEqual({ hit: 'Keine Angebote gefunden' });
    const stand = await store.stand();
    expect(stand.find((s) => s.markt === 'hit')?.letzter).toMatchObject({
      status: 'fehler',
      fehler: 'Keine Angebote gefunden',
    });
  });

  it('keeps the old offers until a fetch succeeds', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = createFakeAngebotStore();
    await angeboteAbrufen({ clients: clients(), store })();
    await angeboteAbrufen({
      clients: clients({
        selgros: async () => {
          throw new Error('kaputt');
        },
        hit: async () => [],
      }),
      store,
    })();
    const angebote = await store.aktuelleAngebote();
    expect(angebote.filter((a) => a.markt === 'selgros')).toHaveLength(2);
    expect(angebote.filter((a) => a.markt === 'hit')).toHaveLength(2);
    // A later success replaces them.
    await angeboteAbrufen({ clients: clients({ hit: async () => [eingabe(9)] }), store })();
    const neu = await store.aktuelleAngebote();
    expect(neu.filter((a) => a.markt === 'hit').map((a) => a.marktArtikelId)).toEqual(['9']);
  });
});
