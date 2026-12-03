import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { MeineSchulungenDto, SchulungDetailDto, SchulungDto } from '@c4/shared';
import { unwrap, useApi } from './api';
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
    queryKey: schulungKeys.meine,
    queryFn: async () => (await unwrap(await api.schulungen.meine.$get())) as MeineSchulungenDto,
  });
}

export function useSchulung(id: string | undefined) {
  const api = useApi();
  return useQuery({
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
    onSuccess: () => schulungenInvalidieren(qc),
  });
}
