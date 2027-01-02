import { Stack, Tabs, Title } from '@mantine/core';
import { IfcoTypenTab } from '../IfcoTypenTab';
import { KategorienTab } from '../KategorienTab';
import { useTextParam } from '../urlParameter';
import { ZurueckLink } from '../ZurueckLink';

const TABS = ['kategorien', 'ifco-typen'];

/** Master data of the Inventar: Kategorien (tree) and IFCO types; the active tab lives in `?tab=`. */
export function InventarStammdatenPage() {
  const [param, setParam] = useTextParam('tab', 'kategorien');
  const tab = TABS.includes(param) ? param : 'kategorien';
  return (
    <Stack maw={900}>
      <ZurueckLink to="/inventar">Zurück zum Inventar</ZurueckLink>
      <Title order={2}>Kategorien & IFCO-Typen</Title>
      <Tabs value={tab} onChange={(t) => setParam(t ?? 'kategorien')} keepMounted={false}>
        <Tabs.List grow>
          <Tabs.Tab value="kategorien" py="sm">
            Kategorien
          </Tabs.Tab>
          <Tabs.Tab value="ifco-typen" py="sm">
            IFCO-Typen
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="kategorien" pt="md">
          <KategorienTab />
        </Tabs.Panel>
        <Tabs.Panel value="ifco-typen" pt="md">
          <IfcoTypenTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
