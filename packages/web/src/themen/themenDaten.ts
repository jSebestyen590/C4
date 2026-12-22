import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type {
  ThemaDetailDto,
  ThemaEingabe,
  ThemaKommentarEingabe,
  ThemaListeDto,
  ThemaStatus,
} from '@c4/shared';
import { unwrap, useApi } from '../api';
import { pruefen } from '../warenApi';

/** Every Themen query lives under this key, so one invalidation refreshes lists, details and drawers. */
export const themenKeys = {
  alle: ['themen'] as const,
  liste: (status: ThemaStatus) => ['themen', 'liste', status] as const,
  detail: (id: string) => ['themen', 'detail', id] as const,
};

export const themenInvalidieren = (qc: QueryClient) =>
  qc.invalidateQueries({ queryKey: themenKeys.alle });

export function useThemenListe(status: ThemaStatus) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: themenKeys.liste(status),
    queryFn: async () =>
      (await unwrap(await api.themen.$get({ query: { status } }))) as ThemaListeDto[],
  });
}

/**
 * All Themen, open and closed (undefined until both lists are loaded). The protocol needs both: an
 * "Eingereichtes Thema" block may refer to a Thema that was closed (or deleted) in the meantime.
 */
export function useThemenAlle(): readonly ThemaListeDto[] | undefined {
  const offen = useThemenListe('offen').data;
  const geschlossen = useThemenListe('geschlossen').data;
  return useMemo(
    () => (offen && geschlossen ? [...offen, ...geschlossen] : undefined),
    [offen, geschlossen],
  );
}

export function useThema(id: string | undefined) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: themenKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: async () =>
      (await unwrap(await api.themen[':id'].$get({ param: { id: id ?? '' } }))) as ThemaDetailDto,
  });
}

/** Submits (without `id`) or edits a Thema; resolves with the saved Thema. */
export function useThemaSpeichern(id?: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (daten: ThemaEingabe): Promise<ThemaDetailDto> =>
      (await unwrap(
        id
          ? await api.themen[':id'].$put({ param: { id }, json: daten })
          : await api.themen.$post({ json: daten }),
      )) as ThemaDetailDto,
    onSuccess: () => themenInvalidieren(qc),
  });
}

/** Closes, reopens or deletes a Thema. */
export function useThemaAktion(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  const nachher = () => themenInvalidieren(qc);
  return {
    schliessen: useMutation({
      mutationFn: async () => pruefen(await api.themen[':id'].schliessen.$post({ param: { id } })),
      onSuccess: nachher,
    }),
    oeffnen: useMutation({
      mutationFn: async () => pruefen(await api.themen[':id'].oeffnen.$post({ param: { id } })),
      onSuccess: nachher,
    }),
    loeschen: async () => {
      await pruefen(await api.themen[':id'].$delete({ param: { id } }));
      // Refresh everything but the deleted Thema's detail, which would refetch into a 404 while the page is still open.
      await qc.invalidateQueries({
        queryKey: themenKeys.alle,
        predicate: (q) => q.queryKey[1] !== 'detail' || q.queryKey[2] !== id,
      });
    },
  };
}

/** Write, edit and delete comments of a Thema. */
export function useThemaKommentarAktionen(themaId: string) {
  const api = useApi();
  const qc = useQueryClient();
  const nachher = () => themenInvalidieren(qc);
  return {
    kommentieren: async (daten: ThemaKommentarEingabe) => {
      await pruefen(
        await api.themen[':id'].kommentare.$post({ param: { id: themaId }, json: daten }),
      );
      await nachher();
    },
    aendern: async (kid: string, daten: ThemaKommentarEingabe) => {
      await pruefen(
        await api.themen[':id'].kommentare[':kid'].$put({
          param: { id: themaId, kid },
          json: daten,
        }),
      );
      await nachher();
    },
    loeschen: async (kid: string) => {
      await pruefen(
        await api.themen[':id'].kommentare[':kid'].$delete({ param: { id: themaId, kid } }),
      );
      await nachher();
    },
  };
}
