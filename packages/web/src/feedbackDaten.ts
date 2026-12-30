import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { FeedbackDto, FeedbackListenEintragDto, FeedbackStatus } from '@c4/shared';
import { unwrap, useApi } from './api';
import { bildPut, bildSkalieren } from './bildLogik';
import { pruefen } from './warenApi';

/** Every Feedback query lives under this key, so one invalidation refreshes the whole area. */
export const feedbackKeys = {
  alle: ['feedback'] as const,
  liste: (status: FeedbackStatus) => ['feedback', 'liste', status] as const,
  detail: (id: string | undefined) => ['feedback', 'detail', id] as const,
};

export const feedbackInvalidieren = (qc: QueryClient) =>
  qc.invalidateQueries({ queryKey: feedbackKeys.alle });

export const feedbackLink = (id: string) => `/feedback/${encodeURIComponent(id)}`;

export function useFeedbackListe(status: FeedbackStatus) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: feedbackKeys.liste(status),
    queryFn: async () =>
      (await unwrap(await api.feedback.$get({ query: { status } }))) as FeedbackListenEintragDto[],
  });
}

export function useFeedback(id: string | undefined) {
  const api = useApi();
  return useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: feedbackKeys.detail(id),
    enabled: !!id,
    queryFn: async () =>
      (await unwrap(await api.feedback[':id'].$get({ param: { id: id! } }))) as FeedbackDto,
  });
}

/** Scales the picture to a JPEG, asks for an upload URL and PUTs it; returns the key to send with the Feedback. */
export async function feedbackBildHochladen(
  api: ReturnType<typeof useApi>,
  datei: File,
  fortschritt: (anteil: number) => void = () => undefined,
): Promise<string> {
  const blob = await bildSkalieren(datei);
  const res = await api.feedback.bild.$post({
    json: { contentType: 'image/jpeg', groesse: blob.size },
  });
  await pruefen(res);
  const { uploadUrl, key } = (await res.json()) as { uploadUrl: string; key: string };
  await bildPut(uploadUrl, blob, fortschritt);
  return key;
}
