import { notifications } from '@mantine/notifications';
import { MutationCache, QueryCache, QueryClient, type Query } from '@tanstack/react-query';
import { ApiFehler } from './warenApi';

export const STANDARD_MUTATIONSFEHLER = 'Das hat nicht geklappt. Bitte versuch es noch einmal.';

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: {
      /** The page shows the load error itself (or a failure is expected): no global message. */
      eigeneFehlermeldung?: boolean;
    };
    mutationMeta: {
      /** The mutation shows its own error (notification, inline Alert, ...): no global message. */
      eigeneFehlermeldung?: boolean;
    };
  }
}

/** Message of the global error notification: the API's German text, otherwise the generic one. */
export function mutationFehlerMeldung(error: unknown): string {
  return error instanceof ApiFehler && error.message ? error.message : STANDARD_MUTATIONSFEHLER;
}

/** Shows the red notification unless the mutation opted out via `meta.eigeneFehlermeldung`. */
export function mutationFehlerBehandeln(
  error: unknown,
  meta: { eigeneFehlermeldung?: boolean } | undefined,
): void {
  if (meta?.eigeneFehlermeldung) return;
  notifications.show({ color: 'red', message: mutationFehlerMeldung(error) });
}

/** Optional last parameter of shared query hooks: the calling page shows the load error itself. */
export interface AbfrageOptionen {
  eigeneFehlermeldung?: boolean;
}

/**
 * `meta` for a hook with an `AbfrageOptionen` parameter. `standard` is the value without the
 * option: `false` for hooks most callers use without an error display (the global message
 * applies), `true` where the display is the norm and only the exceptions opt back in with `false`.
 */
export const abfrageMeta = (opts?: AbfrageOptionen, standard = false) => ({
  eigeneFehlermeldung: opts?.eigeneFehlermeldung ?? standard,
});

export const LADEFEHLER_ID = 'ladefehler';
export const LADEFEHLER_MELDUNG = 'Nicht alles konnte geladen werden. Bitte lade die Seite neu.';

/**
 * Shows one red "could not load" notification (fixed id, so many failing queries show only one)
 * unless the failure is expected or already visible:
 * - the query has data (background refetch, old data stays visible),
 * - 401/403/404 (expected or handled by the client),
 * - no observer (page left, prefetch/fetchQuery: the caller handles it),
 * - any observer sets `meta.eigeneFehlermeldung` (the page shows the error itself).
 * Checks `query.observers`, not `query.meta`, which only belongs to the last observer set.
 */
export function ladefehlerBehandeln(error: unknown, query: Query<unknown, unknown, unknown>): void {
  if (query.state.data !== undefined) return;
  if (error instanceof ApiFehler && [401, 403, 404].includes(error.status)) return;
  if (query.observers.length === 0) return;
  if (query.observers.some((o) => o.options.meta?.eigeneFehlermeldung)) return;
  notifications.show({ id: LADEFEHLER_ID, color: 'red', message: LADEFEHLER_MELDUNG });
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // No refetch on focus: returning to the PWA would refetch every active query at once and
      // exceed the Lambda concurrency (#90). Pages refetch on navigation (staleTime) and pull-to-refresh.
      queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false },
    },
    queryCache: new QueryCache({ onError: ladefehlerBehandeln }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) =>
        mutationFehlerBehandeln(error, mutation.meta),
    }),
  });
}
