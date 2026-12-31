import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Anleitung,
  AnleitungBildUploadDto,
  AnleitungListeEintrag,
  AnleitungNeu,
  AnleitungSpeichern,
} from '@c4/shared';
import { unwrap, useApi } from './api';
import { bildPut, bildSkalieren } from './bildLogik';
import { pruefen } from './warenApi';

export const anleitungKeys = {
  alle: ['anleitungen'] as const,
  liste: ['anleitungen', 'liste'] as const,
  detail: (id: string | undefined) => ['anleitungen', 'detail', id] as const,
};

export const anleitungLink = (id: string) => `/anleitungen/${encodeURIComponent(id)}`;
/** Reading mode; `schritt` counts from 1. */
export const anleitungLesenLink = (id: string, schritt?: number) =>
  `${anleitungLink(id)}/lesen${schritt ? `?schritt=${schritt}` : ''}`;

export function useAnleitungen() {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: anleitungKeys.liste,
    queryFn: async () => (await unwrap(await api.anleitungen.$get())) as AnleitungListeEintrag[],
  });
}

/**
 * One Anleitung (also for the reading mode). The image URLs are presigned for about an hour, so the
 * cache entry is dropped when the page closes (`gcTime: 0`) and there is no refetch behind the
 * edit form's back; `useQueryClient().invalidateQueries` after saving reloads it.
 */
export function useAnleitung(id: string | undefined) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: anleitungKeys.detail(id),
    enabled: !!id,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () =>
      (await unwrap(await api.anleitungen[':id'].$get({ param: { id: id! } }))) as Anleitung,
  });
}

export function useAnleitungAnlegen() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (daten: AnleitungNeu) => {
      const res = await api.anleitungen.$post({ json: daten });
      await pruefen(res);
      return ((await res.json()) as { id: string }).id;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: anleitungKeys.liste }),
  });
}

/** Saves the whole Anleitung; resolves to the stored version. A 409 `ApiFehler` means "changed meanwhile". */
export function useAnleitungSpeichern(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (daten: AnleitungSpeichern) => {
      const res = await api.anleitungen[':id'].$put({ param: { id }, json: daten });
      await pruefen(res);
      return (await res.json()) as unknown as Anleitung;
    },
    onSuccess: async (neu) => {
      qc.setQueryData(anleitungKeys.detail(id), neu);
      await qc.invalidateQueries({ queryKey: anleitungKeys.liste });
    },
  });
}

export function useAnleitungLoeschen(id: string) {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      await pruefen(await api.anleitungen[':id'].$delete({ param: { id } }));
    },
    onSuccess: async () => {
      qc.removeQueries({ queryKey: anleitungKeys.detail(id) });
      await qc.invalidateQueries({ queryKey: anleitungKeys.liste });
    },
  });
}

/** Uploads picture files of one Anleitung: scales to JPEG, asks for an upload URL, PUTs. */
export function useAnleitungBildHochladen(id: string) {
  const api = useApi();
  return async (datei: Blob, fortschritt: (anteil: number) => void): Promise<string> => {
    const jpeg = await bildSkalieren(datei);
    const res = await api.anleitungen[':id'].bilder.$post({
      param: { id },
      json: { groesse: jpeg.size },
    });
    await pruefen(res);
    const { uploadUrl, schluessel } = (await res.json()) as unknown as AnleitungBildUploadDto;
    await bildPut(uploadUrl, jpeg, fortschritt);
    return schluessel;
  };
}
