import { useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  MonitorDto,
  MonitorPlanDto,
  MonitorPlanListenDto,
  MonitorPlaylistDto,
  MonitorRessourceDto,
  MonitorTypDto,
} from '@c4/shared';
import { unwrap, useApi } from '../api';

/** Every Monitor query lives under this key, so one invalidation refreshes the whole area. */
export const monitorKeys = {
  alle: ['monitor'] as const,
  typen: ['monitor', 'typen'] as const,
  ressourcen: ['monitor', 'ressourcen'] as const,
  plaene: ['monitor', 'plaene'] as const,
  plan: (id: string | undefined) => ['monitor', 'plan', id] as const,
  vorschau: (id: string | undefined) => ['monitor', 'plan', id, 'vorschau'] as const,
  monitore: ['monitor', 'monitore'] as const,
};

export const monitorInvalidieren = (qc: QueryClient) =>
  qc.invalidateQueries({ queryKey: monitorKeys.alle });

export function useMonitorTypen() {
  const api = useApi();
  return useQuery({
    queryKey: monitorKeys.typen,
    queryFn: async () => (await unwrap(await api.monitor.typen.$get())) as MonitorTypDto[],
  });
}

export function useMonitorRessourcen() {
  const api = useApi();
  return useQuery({
    queryKey: monitorKeys.ressourcen,
    queryFn: async () =>
      (await unwrap(await api.monitor.ressourcen.$get())) as MonitorRessourceDto[],
  });
}

export function useMonitorPlaene() {
  const api = useApi();
  return useQuery({
    queryKey: monitorKeys.plaene,
    queryFn: async () => (await unwrap(await api.monitor.plaene.$get())) as MonitorPlanListenDto[],
  });
}

export function useMonitorPlan(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: monitorKeys.plan(id),
    enabled: !!id,
    queryFn: async () =>
      (await unwrap(
        await api.monitor.plaene[':id'].$get({ param: { id: id! } }),
      )) as MonitorPlanDto,
  });
}

/** Playlist of a saved plan; fetched on demand (`enabled`) when the preview opens. */
export function useMonitorPlanVorschau(id: string | undefined, enabled: boolean) {
  const api = useApi();
  return useQuery({
    queryKey: monitorKeys.vorschau(id),
    enabled: enabled && !!id,
    gcTime: 0,
    queryFn: async () =>
      (await unwrap(
        await api.monitor.plaene[':id'].vorschau.$get({ param: { id: id! } }),
      )) as MonitorPlaylistDto,
  });
}

export function useMonitore() {
  const api = useApi();
  return useQuery({
    queryKey: monitorKeys.monitore,
    queryFn: async () => (await unwrap(await api.monitor.monitore.$get())) as MonitorDto[],
  });
}

/** Kiosk link of a monitor (the page lives under the app's `/app` base path). */
export const monitorAnzeigeLink = (token: string) =>
  `${window.location.origin}/app/monitor/anzeige/${token}`;
