import { useQuery } from '@tanstack/react-query';
import type {
  KontingentArt,
  KontingentAbschlussArt,
  KontingentBetragDto,
  KontingentDetailDto,
  KontingentDto,
  KontingentKonfliktDto,
  KontingentUebersichtDto,
  KontingentUebersichtStatus,
} from '@c4/shared';
import { unwrap, useApi } from './api';
import { ApiFehler } from './warenApi';
import { abfrageMeta, type AbfrageOptionen } from './queryClient';

export const kontingentKeys = {
  alle: ['kontingente'] as const,
  liste: (eventId: string | undefined) => ['kontingente', 'liste', eventId] as const,
  detail: (id: string | undefined) => ['kontingente', 'detail', id] as const,
  betraege: ['kontingente', 'betraege'] as const,
  uebersicht: (status: string) => ['kontingente', 'uebersicht', status] as const,
};

export const kontingentPfad = (eventId: string, id: string) =>
  `/kalender/events/${encodeURIComponent(eventId)}/kontingente/${encodeURIComponent(id)}`;

export const KONTINGENT_ART_LABEL: Record<KontingentArt, string> = {
  vorauszahlung: 'Vorauszahlung',
  nachtraeglich: 'Nachträglich',
};

export const KONTINGENT_ABSCHLUSS_LABEL: Record<KontingentAbschlussArt, string> = {
  rest_ausgezahlt: 'Rest ausgezahlt',
  bar_bezahlt: 'Bar bezahlt',
  rechnung: 'Per Rechnung',
};

/** A 409 of the Kontingent API with its hints (`restCent`, `betragCent`). */
export class KontingentKonflikt extends ApiFehler {
  readonly restCent?: number;
  readonly betragCent?: number;
  constructor(meldung: string, hinweise: KontingentKonfliktDto) {
    super(409, meldung);
    this.restCent = hinweise.restCent;
    this.betragCent = hinweise.betragCent;
  }
}

/** Parses the JSON body; a 409 becomes a `KontingentKonflikt`, other errors an `ApiFehler`. */
export async function kontingentJson<T>(res: {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}): Promise<T> {
  if (res.ok) return (await res.json()) as T;
  let body: KontingentKonfliktDto | null = null;
  try {
    body = (await res.json()) as KontingentKonfliktDto | null;
  } catch {
    // Keep the generic message.
  }
  const meldung =
    typeof body?.error === 'string'
      ? body.error
      : 'Das hat nicht geklappt. Bitte versuch es noch einmal.';
  if (res.status === 409 && body) throw new KontingentKonflikt(meldung, body);
  throw new ApiFehler(res.status, meldung);
}

export function useKontingente(eventId: string | undefined, enabled = true) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: kontingentKeys.liste(eventId),
    enabled: enabled && !!eventId,
    queryFn: async (): Promise<KontingentDto[]> =>
      unwrap(await api.kontingente.$get({ query: { eventId: eventId ?? '' } })),
  });
}

/** Reload interval of the Kontingent page, so a second device sees the current Rest. */
export const KONTINGENT_NEULADEN_MS = 10_000;

/**
 * Interval for `useKontingent`: none while own taps are still on their way (`pausiert`, the reload
 * would overwrite the Stand with an older value) and none after a valid Abschluss.
 */
export function kontingentNeuladenIntervall(
  daten: { stand: { abschluss: unknown } } | undefined,
  pausiert: boolean,
): number | false {
  if (pausiert || daten?.stand.abschluss) return false;
  return KONTINGENT_NEULADEN_MS;
}

/**
 * One Kontingent with its Stand. Reloads itself every 10 s while the page is visible and on window
 * focus (only this query; global default is off), paused while `pausiert` (own taps queued).
 */
export function useKontingent(id: string | undefined, pausiert = false) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: kontingentKeys.detail(id),
    enabled: !!id,
    refetchInterval: (query) => kontingentNeuladenIntervall(query.state.data, pausiert),
    // 'always': the global staleTime (30 s) would otherwise skip the reload on return.
    refetchOnWindowFocus: pausiert ? false : 'always',
    queryFn: async (): Promise<KontingentDetailDto> =>
      unwrap(await api.kontingente[':id'].$get({ param: { id: id ?? '' } })),
  });
}

export function useKontingentBetraege(opts?: AbfrageOptionen) {
  const api = useApi();
  return useQuery({
    meta: abfrageMeta(opts),
    queryKey: kontingentKeys.betraege,
    queryFn: async (): Promise<KontingentBetragDto[]> =>
      unwrap(await api['kontingent-betraege'].$get()),
  });
}

/** All Kontingente of all events for Finanzen, filtered by status. */
export function useKontingentUebersicht(status: KontingentUebersichtStatus) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: kontingentKeys.uebersicht(status),
    queryFn: async (): Promise<KontingentUebersichtDto[]> =>
      unwrap(await api.finanzen.kontingente.$get({ query: { status } })),
  });
}

/**
 * What the Stand of a Kontingent shows: for a Vorauszahlung the Rest, but after a valid Abschluss
 * „Rest ausgezahlt“ the Rest is 0 and the paid-out amount is named separately.
 */
export function kontingentStandAnzeige(k: {
  art: KontingentArt;
  stand: {
    restCent: number;
    verbrauchtCent: number;
    abschluss: { art: KontingentAbschlussArt; betragCent: number } | null;
  };
}): { label: 'Rest' | 'Summe'; cent: number; ausgezahltCent: number | null } {
  if (k.art !== 'vorauszahlung')
    return { label: 'Summe', cent: k.stand.verbrauchtCent, ausgezahltCent: null };
  const a = k.stand.abschluss;
  if (a?.art === 'rest_ausgezahlt') return { label: 'Rest', cent: 0, ausgezahltCent: a.betragCent };
  return { label: 'Rest', cent: k.stand.restCent, ausgezahltCent: null };
}
