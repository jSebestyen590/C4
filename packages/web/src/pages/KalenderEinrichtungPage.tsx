import { Select, Stack, Tabs, Title } from '@mantine/core';
import { DienstformenTab, EventKategorienTab, ExterneTab } from '../KalenderStammdatenTabs';
import { ErinnerungenTab } from '../ErinnerungenTab';
import { SerienTab } from '../SerienTab';
import { VorlagenTab } from '../VorlagenTab';
import { useTextParam } from '../urlParameter';
import { ZurueckLink } from '../ZurueckLink';

const TABS = [
  { value: 'dienstformen', label: 'Dienstformen' },
  { value: 'kategorien', label: 'Kategorien' },
  { value: 'vorlagen', label: 'Vorlagen' },
  { value: 'serien', label: 'Serien' },
  { value: 'externe', label: 'Externe' },
  { value: 'erinnerungen', label: 'Erinnerungen' },
];

/** Master data of the calendar: Dienstformen, Kategorien, Vorlagen, Serien, Externe and Erinnerungen; the active tab lives in `?tab=`. */
export function KalenderEinrichtungPage() {
  const [param, setParam] = useTextParam('tab', 'dienstformen');
  const tab = TABS.some((t) => t.value === param) ? param : 'dienstformen';
  const setTab = (t: string | null) => setParam(t ?? 'dienstformen');
  return (
    <Stack maw={900}>
      <ZurueckLink to="/kalender">Zurück zum Kalender</ZurueckLink>
      <Title order={2}>Kalender-Einstellungen</Title>
      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Select
          hiddenFrom="sm"
          aria-label="Bereich"
          allowDeselect={false}
          data={TABS}
          value={tab}
          onChange={setTab}
        />
        <Tabs.List grow visibleFrom="sm">
          {TABS.map((t) => (
            <Tabs.Tab key={t.value} value={t.value} py="sm" px="xs">
              {t.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="dienstformen" pt="md">
          <DienstformenTab />
        </Tabs.Panel>
        <Tabs.Panel value="kategorien" pt="md">
          <EventKategorienTab />
        </Tabs.Panel>
        <Tabs.Panel value="vorlagen" pt="md">
          <VorlagenTab />
        </Tabs.Panel>
        <Tabs.Panel value="serien" pt="md">
          <SerienTab />
        </Tabs.Panel>
        <Tabs.Panel value="externe" pt="md">
          <ExterneTab />
        </Tabs.Panel>
        <Tabs.Panel value="erinnerungen" pt="md">
          <ErinnerungenTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
