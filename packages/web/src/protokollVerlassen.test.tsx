// @vitest-environment jsdom
import { act, useEffect, type RefObject } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProtokollDokument, ProtokollKopf } from '@c4/shared';
import { AUTOSAVE_WIEDERHOLUNG_MS, useProtokollAutosave } from './useProtokollAutosave';
import { SPERRE_HERZSCHLAG_MS, useProtokollSperre } from './useProtokollSperre';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Fake server: saving only works while the lock is held, like the real API.
const server = {
  gehalten: false,
  version: 1,
  gespeichert: null as unknown,
  log: [] as string[],
  /** When set, `speichern` waits for it. */
  haelt: null as Promise<void> | null,
  /** Number of upcoming saves that fail with a network error. */
  fehler: 0,
};
const nehmen = vi.fn(async () => {
  server.log.push('nehmen');
  server.gehalten = true;
  return { art: 'ok' as const };
});
const loesen = vi.fn(async () => {
  server.log.push('loesen');
  server.gehalten = false;
});
const speichern = vi.fn(async (_id: string, daten: { inhalt: unknown; version: number }) => {
  server.log.push('speichern');
  if (server.haelt) await server.haelt;
  if (server.fehler > 0) {
    server.fehler -= 1;
    throw new Error('netz');
  }
  if (!server.gehalten) return { art: 'gesperrt' as const, von: null, eigene: false };
  server.version += 1;
  server.gespeichert = daten.inhalt;
  return { art: 'ok' as const, version: server.version };
});
vi.mock('./protokollDaten', () => ({
  useProtokollSperreApi: () => ({ nehmen, loesen }),
  useProtokollSpeichern: () => speichern,
}));

const inhalt = { typ: 'doc', inhalt: [] } as unknown as ProtokollDokument;
const geaendert = { typ: 'doc', inhalt: ['neu'] } as unknown as ProtokollDokument;
const kopf = {} as ProtokollKopf;
const beiFrei = vi.fn(async () => {
  server.log.push('beiFrei');
});

type Api = ReturnType<typeof useProtokollAutosave>;
const aktuell: { api: Api | null } = { api: null };

type Verlassen = RefObject<(() => Promise<void>) | null>;
function Kind({ vorLoesenRef }: Readonly<{ vorLoesenRef: Verlassen }>) {
  const h = useProtokollAutosave({ id: 'p1', version: 1, inhalt, kopf, aktiv: true });
  useEffect(() => {
    aktuell.api = h;
    vorLoesenRef.current = h.verlassen;
  });
  return null;
}
function Seite({
  id = 'p1',
  aktiv = true,
  vorLoesenRef,
}: Readonly<{ id?: string; aktiv?: boolean; vorLoesenRef: Verlassen }>) {
  const sperre = useProtokollSperre({ id, aktiv, beiFrei, vorLoesenRef });
  return sperre.zustand.art === 'eigen' ? <Kind vorLoesenRef={vorLoesenRef} /> : null;
}

let root: ReturnType<typeof createRoot>;
const vorLoesenRef: Verlassen = { current: null };
const rendern = () => act(() => root.render(<Seite vorLoesenRef={vorLoesenRef} />));
const verlassen = () => act(() => root.unmount());
const warte = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const aendern = () => act(() => aktuell.api!.aendern({ inhalt: geaendert }));

beforeEach(async () => {
  vi.useFakeTimers();
  Object.assign(server, {
    gehalten: false,
    version: 1,
    gespeichert: null,
    log: [],
    haelt: null,
    fehler: 0,
  });
  nehmen.mockClear();
  loesen.mockClear();
  speichern.mockClear();
  beiFrei.mockClear();
  vorLoesenRef.current = null;
  root = createRoot(document.createElement('div'));
  await rendern();
  await warte(0);
  server.log.length = 0;
  nehmen.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Protokoll verlassen', () => {
  it('saves the last change before the lock is released', async () => {
    await aendern();
    await verlassen();
    await warte(0);
    expect(server.gespeichert).toBe(geaendert);
    expect(server.gehalten).toBe(false);
    expect(server.log).toEqual(['speichern', 'loesen']);
  });

  it('waits for a running save before releasing', async () => {
    let fertig!: () => void;
    server.haelt = new Promise((r) => (fertig = r));
    await aendern();
    await warte(2000);
    expect(speichern).toHaveBeenCalledTimes(1);
    await verlassen();
    await warte(0);
    expect(loesen).not.toHaveBeenCalled();
    fertig();
    await warte(0);
    expect(server.log).toEqual(['speichern', 'loesen']);
    expect(server.gespeichert).toBe(geaendert);
  });

  it('retries a failed save before releasing', async () => {
    server.fehler = 1;
    await aendern();
    await verlassen();
    await warte(0);
    expect(loesen).not.toHaveBeenCalled();
    await warte(AUTOSAVE_WIEDERHOLUNG_MS[0]);
    expect(server.gespeichert).toBe(geaendert);
    expect(server.log).toEqual(['speichern', 'speichern', 'loesen']);
  });

  it('gives up after the last retry and still releases', async () => {
    server.fehler = 99;
    await aendern();
    await verlassen();
    await warte(AUTOSAVE_WIEDERHOLUNG_MS.reduce((a, b) => a + b, 0));
    expect(speichern).toHaveBeenCalledTimes(1 + AUTOSAVE_WIEDERHOLUNG_MS.length);
    expect(server.log.at(-1)).toBe('loesen');
  });

  it('releases at once without saving when nothing changed', async () => {
    await verlassen();
    await warte(0);
    expect(speichern).not.toHaveBeenCalled();
    expect(server.log).toEqual(['loesen']);
  });

  it('on a quick return waits for the leaving save, then takes the lock and reloads', async () => {
    let fertig!: () => void;
    server.haelt = new Promise((r) => (fertig = r));
    await aendern();
    await warte(2000);
    // Same protocol again: unmount and mount a fresh page.
    await verlassen();
    root = createRoot(document.createElement('div'));
    await rendern();
    await warte(0);
    expect(nehmen).not.toHaveBeenCalled();
    fertig();
    await warte(0);
    expect(server.log).toEqual(['speichern', 'loesen', 'nehmen', 'beiFrei']);
    expect(server.gehalten).toBe(true);
  });

  it('reloads once when the page became active only after the leaving save ended', async () => {
    let fertig!: () => void;
    server.haelt = new Promise((r) => (fertig = r));
    await aendern();
    await warte(2000);
    await verlassen();
    root = createRoot(document.createElement('div'));
    await act(() => root.render(<Seite aktiv={false} vorLoesenRef={vorLoesenRef} />));
    fertig();
    await warte(0);
    expect(server.log).toEqual(['speichern', 'loesen']);
    await act(() => root.render(<Seite aktiv vorLoesenRef={vorLoesenRef} />));
    await warte(0);
    expect(server.log).toEqual(['speichern', 'loesen', 'nehmen', 'beiFrei']);
    await warte(SPERRE_HERZSCHLAG_MS);
    expect(beiFrei).toHaveBeenCalledTimes(1);
  });

  it('still reloads when the first take after a quick return fails', async () => {
    let fertig!: () => void;
    server.haelt = new Promise((r) => (fertig = r));
    await aendern();
    await warte(2000);
    await verlassen();
    root = createRoot(document.createElement('div'));
    nehmen.mockRejectedValueOnce(new Error('netz'));
    await rendern();
    fertig();
    await warte(0);
    expect(beiFrei).not.toHaveBeenCalled();
    await warte(SPERRE_HERZSCHLAG_MS);
    expect(beiFrei).toHaveBeenCalledTimes(1);
    expect(server.gehalten).toBe(true);
    await warte(SPERRE_HERZSCHLAG_MS);
    expect(beiFrei).toHaveBeenCalledTimes(1);
  });
});
