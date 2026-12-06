import { Stack, Tabs, Title } from '@mantine/core';
import { useSearchParams } from 'react-router-dom';
import { MonitoreTab } from './MonitoreTab';
import { PlaeneTab } from './PlaeneTab';
import { RessourcenTab } from './RessourcenTab';
import { TypenTab } from './TypenTab';

const TABS = ['ressourcen', 'plaene', 'monitore', 'typen'] as const;
type Tab = (typeof TABS)[number];

/** Advertising on the club's monitor: resources, plans, monitors and types. The tab lives in `?tab=`. */
export function MonitorPage() {
  const [params, setParams] = useSearchParams();
  const param = params.get('tab');
  const tab: Tab = TABS.find((t) => t === param) ?? 'ressourcen';
  const wechseln = (neu: string | null) =>
    setParams(neu && neu !== 'ressourcen' ? { tab: neu } : {}, { replace: true });
  return (
    <Stack maw={900}>
      <Title order={2}>Monitor</Title>
      <Tabs value={tab} onChange={wechseln} keepMounted={false}>
        <Tabs.List grow>
          <Tabs.Tab value="ressourcen" py="sm">
            Ressourcen
          </Tabs.Tab>
          <Tabs.Tab value="plaene" py="sm">
            Pläne
          </Tabs.Tab>
          <Tabs.Tab value="monitore" py="sm">
            Monitore
          </Tabs.Tab>
          <Tabs.Tab value="typen" py="sm">
            Typen
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="ressourcen" pt="md">
          <RessourcenTab />
        </Tabs.Panel>
        <Tabs.Panel value="plaene" pt="md">
          <PlaeneTab />
        </Tabs.Panel>
        <Tabs.Panel value="monitore" pt="md">
          <MonitoreTab />
        </Tabs.Panel>
        <Tabs.Panel value="typen" pt="md">
          <TypenTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
