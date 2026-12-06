import { Alert, Badge, Button, Group, Loader, Stack, Table, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { kuerzeVerhaeltnis, MONITOR_ONLINE_S, verhaeltnisText, type MonitorDto } from '@c4/shared';
import { formatDatumZeit } from '../datum';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { MonitorFormular } from './MonitorFormular';
import { MonitorLinkDialog } from './MonitorLinkDialog';
import { useMonitore } from './monitorDaten';

/** Last sign of life: online badge, a date or "noch nie". */
function ZuletztOnline({ monitor, jetzt }: Readonly<{ monitor: MonitorDto; jetzt: number }>) {
  if (!monitor.zuletztGesehenAm) return <Text size="sm">noch nie</Text>;
  const alter = (jetzt - new Date(monitor.zuletztGesehenAm).getTime()) / 1000;
  if (alter < MONITOR_ONLINE_S) return <Badge color="green">Online</Badge>;
  return <Text size="sm">{formatDatumZeit(monitor.zuletztGesehenAm)}</Text>;
}

const monitorLink = (id: string) => `/monitor?tab=monitore&monitor=${encodeURIComponent(id)}`;

const verhaeltnisVon = (m: MonitorDto) =>
  verhaeltnisText(kuerzeVerhaeltnis(m.seitenverhaeltnisBreite, m.seitenverhaeltnisHoehe));

/** Monitors: list, create/edit in a modal; a new link is shown once after creating or renewing it. */
export function MonitoreTab() {
  const { data: monitore = [], isLoading, error } = useMonitore();
  const [params, setParams] = useSearchParams();
  const [neu, setNeu] = useState(false);
  // Editing is addressed by `?monitor=<id>`, so cards are plain links and the dialog survives a reload.
  const bearbeiten = monitore.find((m) => m.id === params.get('monitor'));
  const formular = neu ? {} : bearbeiten ? { monitor: bearbeiten } : null;
  const setFormular = (wert: { monitor?: MonitorDto } | null) => {
    setNeu(wert !== null && !wert.monitor);
    setParams(wert?.monitor ? { tab: 'monitore', monitor: wert.monitor.id } : { tab: 'monitore' }, {
      replace: true,
    });
  };
  const [jetzt] = useState(() => Date.now());
  const [link, setLink] = useState<{ name: string; token: string } | null>(null);

  const oeffnen = (m: MonitorDto) => setFormular({ monitor: m });
  const taste = (m: MonitorDto) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      oeffnen(m);
    }
  };

  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={18} />} onClick={() => setFormular({})}>
          Monitor anlegen
        </Button>
      </Group>
      {isLoading && <Loader />}
      {error && <Alert color="red">Die Monitore konnten nicht geladen werden.</Alert>}
      {!isLoading && !error && monitore.length === 0 && (
        <Text c="dimmed">Noch kein Monitor angelegt.</Text>
      )}
      <KartenOderTabelle
        zeilen={monitore}
        zeilenKey={(m) => m.id}
        karte={(m) => (
          <KlickKarte to={monitorLink(m.id)}>
            <Group justify="space-between" align="flex-start" wrap="nowrap">
              <Text fw={600} style={{ minWidth: 0 }}>
                {m.name}
              </Text>
              <Badge variant="light">{verhaeltnisVon(m)}</Badge>
            </Group>
            <Text size="sm" c="dimmed" mt={4}>
              Plan: {m.planName ?? 'kein Plan'}
            </Text>
            <Group gap="xs" mt={4}>
              <Text size="sm" c="dimmed">
                Zuletzt online:
              </Text>
              <ZuletztOnline monitor={m} jetzt={jetzt} />
            </Group>
          </KlickKarte>
        )}
        kopf={
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Seitenverhältnis</Table.Th>
            <Table.Th>Plan</Table.Th>
            <Table.Th>Zuletzt online</Table.Th>
          </Table.Tr>
        }
        zeile={(m) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            tabIndex={0}
            onClick={() => oeffnen(m)}
            onKeyDown={taste(m)}
          >
            <Table.Td fw={600}>{m.name}</Table.Td>
            <Table.Td>{verhaeltnisVon(m)}</Table.Td>
            <Table.Td>{m.planName ?? 'kein Plan'}</Table.Td>
            <Table.Td>
              <ZuletztOnline monitor={m} jetzt={jetzt} />
            </Table.Td>
          </Table.Tr>
        )}
      />
      {formular && (
        <MonitorFormular
          monitor={formular.monitor}
          onClose={() => setFormular(null)}
          onLink={(name, token) => {
            setFormular(null);
            setLink({ name, token });
          }}
        />
      )}
      {link && (
        <MonitorLinkDialog name={link.name} token={link.token} onClose={() => setLink(null)} />
      )}
    </Stack>
  );
}
