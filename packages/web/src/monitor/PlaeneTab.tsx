import { Alert, Button, Group, Loader, Stack, Table, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { MONITOR_MODUS_LABELS } from '@c4/shared';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { useNavigate } from 'react-router-dom';
import { useMonitorPlaene } from './monitorDaten';

const planLink = (id: string) => `/monitor/plaene/${encodeURIComponent(id)}`;

/** Plans: list with name, mode and number of entries; opens the plan page. */
export function PlaeneTab() {
  const navigate = useNavigate();
  const { data: plaene = [], isLoading, error } = useMonitorPlaene({ eigeneFehlermeldung: true });
  return (
    <Stack>
      <Group justify="flex-end">
        <Button
          leftSection={<IconPlus size={18} />}
          onClick={() => void navigate('/monitor/plaene/neu')}
        >
          Plan anlegen
        </Button>
      </Group>
      {isLoading && <Loader />}
      {error && <Alert color="red">Die Pläne konnten nicht geladen werden.</Alert>}
      {!isLoading && !error && plaene.length === 0 && (
        <Text c="dimmed">Noch kein Plan angelegt.</Text>
      )}
      <KartenOderTabelle
        zeilen={plaene}
        zeilenKey={(p) => p.id}
        karte={(p) => (
          <KlickKarte to={planLink(p.id)}>
            <Text fw={600}>{p.name}</Text>
            <Text size="sm" c="dimmed">
              {MONITOR_MODUS_LABELS[p.modus]} · {p.anzahlEintraege}{' '}
              {p.anzahlEintraege === 1 ? 'Eintrag' : 'Einträge'}
            </Text>
          </KlickKarte>
        )}
        kopf={
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Modus</Table.Th>
            <Table.Th>Einträge</Table.Th>
          </Table.Tr>
        }
        zeile={(p) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            tabIndex={0}
            onClick={() => void navigate(planLink(p.id))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void navigate(planLink(p.id));
            }}
          >
            <Table.Td fw={600}>{p.name}</Table.Td>
            <Table.Td>{MONITOR_MODUS_LABELS[p.modus]}</Table.Td>
            <Table.Td>{p.anzahlEintraege}</Table.Td>
          </Table.Tr>
        )}
      />
    </Stack>
  );
}
