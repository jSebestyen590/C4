import { useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  PrivatpartyDetailDto,
  PrivatpartyListeDto,
  PrivatpartyMailStatusDto,
  PrivatpartyPersonDetailDto,
  PrivatpartyPersonDto,
  PrivatpartyStatus,
  PrivatpartyTerminDto,
} from '@c4/shared';
import { datumAnzeigen, privatpartyZeitText } from '@c4/shared';
import { unwrap, useApi } from './api';
import { kalenderKeys } from './kalenderDaten';
import { umfrageKeys } from './umfrageDaten';
import { abfrageMeta, type AbfrageOptionen } from './queryClient';

/** Every Privatparty query lives under this key, so one invalidation refreshes the whole area. */
export const privatpartyKeys = {
  alle: ['privatpartys'] as const,
  liste: (status: PrivatpartyFilter) => ['privatpartys', 'liste', status] as const,
  detail: (id: string | undefined) => ['privatpartys', 'detail', id] as const,
  personen: ['privatpartys', 'personen'] as const,
  person: (id: string | undefined) => ['privatpartys', 'person', id] as const,
  mailStatus: ['privatpartys', 'mail-status'] as const,
};

export const privatpartysInvalidieren = (qc: QueryClient) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: privatpartyKeys.alle }),
    // Accepting creates and cancelling deletes events; the poll is created and ended.
    qc.invalidateQueries({ queryKey: kalenderKeys.alle }),
    qc.invalidateQueries({ queryKey: umfrageKeys.alle }),
  ]);

export const privatpartyLink = (id: string) => `/privatpartys/${encodeURIComponent(id)}`;
export const privatpartyPersonLink = (id: string) =>
  `/privatpartys/personen/${encodeURIComponent(id)}`;

/** The list filter; "alle" shows every status. */
export type PrivatpartyFilter = PrivatpartyStatus | 'alle';

export function usePrivatpartys(status: PrivatpartyFilter, opts?: AbfrageOptionen) {
  const api = useApi();
  return useQuery({
    meta: abfrageMeta(opts),
    queryKey: privatpartyKeys.liste(status),
    queryFn: async () =>
      (await unwrap(await api.privatpartys.$get({ query: { status } }))) as PrivatpartyListeDto[],
  });
}

export function usePrivatparty(id: string | undefined) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: privatpartyKeys.detail(id),
    enabled: !!id,
    queryFn: async () =>
      (await unwrap(
        await api.privatpartys[':id'].$get({ param: { id: id! } }),
      )) as PrivatpartyDetailDto,
  });
}

export function usePrivatpartyPersonen(opts?: AbfrageOptionen) {
  const api = useApi();
  return useQuery({
    meta: abfrageMeta(opts),
    queryKey: privatpartyKeys.personen,
    queryFn: async () =>
      (await unwrap(await api.privatpartys.personen.$get())) as PrivatpartyPersonDto[],
  });
}

export function usePrivatpartyPerson(id: string | undefined, opts?: AbfrageOptionen) {
  const api = useApi();
  return useQuery({
    meta: abfrageMeta(opts),
    queryKey: privatpartyKeys.person(id),
    enabled: !!id,
    queryFn: async () =>
      (await unwrap(
        await api.privatpartys.personen[':id'].$get({ param: { id: id! } }),
      )) as PrivatpartyPersonDetailDto,
  });
}

const wochentagFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' });

/** "Sa, 14.03.2026" for a date `YYYY-MM-DD`. */
export const wunschTagText = (datum: string): string =>
  `${wochentagFormat.format(new Date(`${datum}T12:00:00Z`)).replace('.', '')}, ${datumAnzeigen(datum)}`;

/** "Sa, 14.03.2026, 19:00–02:00" */
export const wunschTerminText = (t: Pick<PrivatpartyTerminDto, 'datum' | 'beginn' | 'ende'>) =>
  `${wunschTagText(t.datum)}, ${privatpartyZeitText(t)}`;

export function usePrivatpartyMailStatus() {
  const api = useApi();
  return useQuery({
    queryKey: privatpartyKeys.mailStatus,
    queryFn: async () =>
      (await unwrap(await api.privatpartys['mail-status'].$get())) as PrivatpartyMailStatusDto,
  });
}
