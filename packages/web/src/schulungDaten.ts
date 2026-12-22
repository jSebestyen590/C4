import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { MeineSchulungenDto, SchulungDetailDto, SchulungDto } from '@c4/shared';
import { unwrap, useApi } from './api';
import { kalenderInvalidieren } from './kalenderDaten';
import { pruefen } from './warenApi';

/** Every Schulungen query lives under this key, so one invalidation refreshes the whole area. */
export const schulungKeys = {
  alle: ['schulungen'] as const,
  liste: (archiv: boolean) => ['schulungen', 'liste', { archiv }] as const,
  meine: ['schulungen', 'meine'] as const,
  eine: (id: string | undefined) => ['schulungen', 'eine', id] as const,
};

export const schulungenInvalidieren = (qc: QueryClient) =>
  qc.invalidateQueries({ queryKey: schulungKeys.alle });

/** All Schulungen (counts only where the caller manages them); `archiv` adds archived ones for managers. */
export function useSchulungen(archiv: boolean) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: schulungKeys.liste(archiv),
    queryFn: async () =>
      (await unwrap(
        await api.schulungen.$get({ query: archiv ? { archiv: '1' } : {} }),
      )) as SchulungDto[],
  });
}

/** The own open confirmations and the own validity per Schulung. */
export function useMeineSchulungen() {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: schulungKeys.meine,
    queryFn: async () => (await unwrap(await api.schulungen.meine.$get())) as MeineSchulungenDto,
  });
}

export function useSchulung(id: string | undefined) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: schulungKeys.eine(id),
    enabled: !!id,
    queryFn: async () =>
      (await unwrap(
        await api.schulungen[':id'].$get({ param: { id: id ?? '' } }),
      )) as SchulungDetailDto,
  });
}

/** Answers an open confirmation (once, final). */
export function useSchulungAntwort() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async ({ terminId, teilgenommen }: { terminId: string; teilgenommen: boolean }) =>
      pruefen(
        await api.schulungen.termine[':terminId'].antwort.$put({
          param: { terminId },
          json: { teilgenommen },
        }),
      ),
    onSuccess: () => Promise.all([schulungenInvalidieren(qc), kalenderInvalidieren(qc)]),
  });
}

/** Members to invite for a Termin on `datum`: no valid Nachweis or one ending within `monate` months; `mitEm` adds EMs with an expiring Nachweis. */
export function useEinladungsvorschlag(
  schulungId: string | undefined,
  datum: string,
  monate: number,
  mitEm = false,
) {
  const api = useApi();
  return useQuery({
    queryKey: ['schulungen', 'einladungsvorschlag', schulungId, datum, monate, mitEm] as const,
    enabled: !!schulungId && !!datum,
    queryFn: async () =>
      (
        (await unwrap(
          await api.schulungen[':id'].einladungsvorschlag.$get({
            param: { id: schulungId ?? '' },
            query: { datum, monate: String(monate), ...(mitEm && { em: '1' as const }) },
          }),
        )) as { subs: string[] }
      ).subs,
  });
}

/** Closes a Termin (`abschluss`) or adds forgotten participants afterwards (`nachtrag`). */
export function useSchulungAbschluss() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async ({
      terminId,
      teilnehmende,
      nachtrag,
    }: {
      terminId: string;
      teilnehmende: string[];
      nachtrag: boolean;
    }) => {
      const route = api.schulungen.termine[':terminId'];
      const param = { terminId };
      const json = { teilnehmende };
      return pruefen(
        nachtrag
          ? await route.nachtrag.$post({ param, json })
          : await route.abschluss.$post({ param, json }),
      );
    },
    onSuccess: () => Promise.all([schulungenInvalidieren(qc), kalenderInvalidieren(qc)]),
  });
}
