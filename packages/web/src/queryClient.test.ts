import { QueryObserver } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const zeigen = vi.fn();
vi.mock('@mantine/notifications', () => ({ notifications: { show: (o: unknown) => zeigen(o) } }));

import {
  createQueryClient,
  LADEFEHLER_ID,
  LADEFEHLER_MELDUNG,
  mutationFehlerBehandeln,
  mutationFehlerMeldung,
  STANDARD_MUTATIONSFEHLER,
} from './queryClient';
import { ApiFehler } from './warenApi';

beforeEach(() => zeigen.mockClear());

describe('mutationFehlerMeldung', () => {
  it('uses the API message of an ApiFehler', () => {
    expect(mutationFehlerMeldung(new ApiFehler(409, 'Schon vergeben.'))).toBe('Schon vergeben.');
  });
  it('falls back for other errors and empty messages', () => {
    expect(mutationFehlerMeldung(new Error('Request failed (500)'))).toBe(STANDARD_MUTATIONSFEHLER);
    expect(mutationFehlerMeldung(new ApiFehler(500, ''))).toBe(STANDARD_MUTATIONSFEHLER);
    expect(mutationFehlerMeldung('x')).toBe(STANDARD_MUTATIONSFEHLER);
  });
});

describe('mutationFehlerBehandeln', () => {
  it('shows a red notification', () => {
    mutationFehlerBehandeln(new ApiFehler(400, 'Nein.'), undefined);
    expect(zeigen).toHaveBeenCalledWith({ color: 'red', message: 'Nein.' });
  });
  it('stays silent when the mutation shows its own error', () => {
    mutationFehlerBehandeln(new Error('x'), { eigeneFehlermeldung: true });
    expect(zeigen).not.toHaveBeenCalled();
  });
});

describe('createQueryClient', () => {
  it('sets the default staleTime and handles mutation errors globally', async () => {
    const client = createQueryClient();
    expect(client.getDefaultOptions().queries?.staleTime).toBe(30_000);
    await client
      .getMutationCache()
      .build(client, { mutationFn: () => Promise.reject(new ApiFehler(400, 'Ups.')) })
      .execute(undefined)
      .catch(() => undefined);
    expect(zeigen).toHaveBeenCalledWith({ color: 'red', message: 'Ups.' });
    zeigen.mockClear();
    await client
      .getMutationCache()
      .build(client, {
        mutationFn: () => Promise.reject(new Error('x')),
        meta: { eigeneFehlermeldung: true },
      })
      .execute(undefined)
      .catch(() => undefined);
    expect(zeigen).not.toHaveBeenCalled();
  });
});

describe('Ladefehler (QueryCache)', () => {
  async function laden(
    optionen: {
      fehler?: unknown;
      meta?: boolean;
      vorhandeneDaten?: boolean;
      beobachten?: boolean;
    }[],
    fehler: unknown = new Error('x'),
    daten?: unknown,
  ) {
    const client = createQueryClient();
    const key = ['t'];
    if (daten !== undefined) client.setQueryData(key, daten);
    const observer = optionen.map(
      (o) =>
        new QueryObserver(client, {
          queryKey: key,
          queryFn: () => Promise.reject(fehler),
          meta: o.meta ? { eigeneFehlermeldung: true } : undefined,
          staleTime: 0,
        }),
    );
    const abos = observer.map((o) => o.subscribe(() => undefined));
    await vi.waitFor(() =>
      expect(client.getQueryState(key)?.status === 'error' || daten !== undefined).toBe(true),
    );
    await new Promise((r) => setTimeout(r, 10));
    abos.forEach((a) => a());
    client.clear();
  }

  it('shows one notification with a fixed id', async () => {
    await laden([{}, {}]);
    expect(zeigen).toHaveBeenCalledTimes(1);
    expect(zeigen).toHaveBeenCalledWith({
      id: LADEFEHLER_ID,
      color: 'red',
      message: LADEFEHLER_MELDUNG,
    });
  });
  it('stays silent when any observer shows its own error', async () => {
    await laden([{}, { meta: true }]);
    expect(zeigen).not.toHaveBeenCalled();
  });
  it('stays silent for 401, 403 and 404', async () => {
    for (const s of [401, 403, 404]) await laden([{}], new ApiFehler(s, 'x'));
    expect(zeigen).not.toHaveBeenCalled();
  });
  it('reports other API errors', async () => {
    await laden([{}], new ApiFehler(500, 'x'));
    expect(zeigen).toHaveBeenCalledTimes(1);
  });
  it('stays silent when the query still has data (background refetch)', async () => {
    await laden([{}], new Error('x'), 'alt');
    expect(zeigen).not.toHaveBeenCalled();
  });
  it('stays silent without observers (prefetch/fetchQuery)', async () => {
    const client = createQueryClient();
    await client
      .fetchQuery({ queryKey: ['p'], queryFn: () => Promise.reject(new Error('x')) })
      .catch(() => undefined);
    expect(zeigen).not.toHaveBeenCalled();
  });
});
