import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  CopyButton,
  Group,
  Loader,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconCheck, IconCopy, IconPlus } from '@tabler/icons-react';
import { useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { kuerzeVerhaeltnis, MONITOR_ONLINE_S, verhaeltnisText, type MonitorDto } from '@c4/shared';
import { formatDatumZeit } from '../datum';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { MonitorFormular } from './MonitorFormular';
import { monitorAnzeigeLink, useMonitore } from './monitorDaten';

/** Last sign of life: online badge, a date or "noch nie". */
function ZuletztOnline({ monitor, jetzt }: Readonly<{ monitor: MonitorDto; jetzt: number }>) {
  if (!monitor.zuletztGesehenAm) return <Text size="sm">noch nie</Text>;
  const alter = (jetzt - new Date(monitor.zuletztGesehenAm).getTime()) / 1000;
  if (alter < MONITOR_ONLINE_S) return <Badge color="green">Online</Badge>;
  return <Text size="sm">{formatDatumZeit(monitor.zuletztGesehenAm)}</Text>;
}

/** Copy button for the kiosk link; must not open the clickable card or row around it. */
function LinkKopieren({ token }: Readonly<{ token: string }>) {
  return (
    <CopyButton value={monitorAnzeigeLink(token)} timeout={1500}>
      {({ copied, copy }) => (
        <ActionIcon
          variant="subtle"
          color={copied ? 'teal' : 'gray'}
          size={42}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            copy();
          }}
          onKeyDown={(e) => e.stopPropagation()}
          aria-label={copied ? 'Kopiert' : 'Link kopieren'}
        >
          {copied ? <IconCheck size={20} /> : <IconCopy size={20} />}
        </ActionIcon>
      )}
    </CopyButton>
  );
}

const monitorLink = (id: string) => `/monitor?tab=monitore&monitor=${encodeURIComponent(id)}`;

const verhaeltnisVon = (m: MonitorDto) =>
  verhaeltnisText(kuerzeVerhaeltnis(m.seitenverhaeltnisBreite, m.seitenverhaeltnisHoehe));

/** Monitors: list with a copy button for the link, create/edit in a modal (which shows the link). */
export function MonitoreTab() {
  const { data: monitore = [], isLoading, error } = useMonitore({ eigeneFehlermeldung: true });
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
              <Group gap="xs" wrap="nowrap">
                <Badge variant="light">{verhaeltnisVon(m)}</Badge>
                <LinkKopieren token={m.token} />
              </Group>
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
            <Table.Th w={60}>Link</Table.Th>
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
            <Table.Td>
              <LinkKopieren token={m.token} />
            </Table.Td>
          </Table.Tr>
        )}
      />
      {formular && (
        <MonitorFormular
          monitor={formular.monitor}
          onClose={() => setFormular(null)}
          onAngelegt={(id) => {
            setNeu(false);
            setParams({ tab: 'monitore', monitor: id }, { replace: true });
          }}
        />
      )}
    </Stack>
  );
}
