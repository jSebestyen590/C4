import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MONITOR_RESSOURCEN_STATI,
  MONITOR_RESSOURCEN_STATUS_LABELS,
  type MonitorRessourceDto,
  type MonitorRessourceStatus,
} from '@c4/shared';
import { formatDatum } from '../datum';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { MonitorQrCode } from './MonitorQrCode';
import { useMonitorRessourcen, useMonitorTypen } from './monitorDaten';
import { filtereRessourcen, type StatusFilter } from './ressourcenLogik';

const ressourceLink = (id: string) => `/monitor/ressourcen/${encodeURIComponent(id)}`;
const ARTEN = { bild: 'Bild', qr: 'QR-Code' } as const;
const STATUS_FARBE: Record<MonitorRessourceStatus, string> = {
  aktiv: 'green',
  geplant: 'blue',
  abgelaufen: 'gray',
};

const STATUS_OPTIONEN: { value: StatusFilter; label: string }[] = [
  { value: 'offen', label: 'Ohne Abgelaufene' },
  { value: 'alle', label: 'Alle' },
  ...MONITOR_RESSOURCEN_STATI.map((s) => ({
    value: s as StatusFilter,
    label: MONITOR_RESSOURCEN_STATUS_LABELS[s],
  })),
];

function zeitraumText(r: Pick<MonitorRessourceDto, 'startAm' | 'ablaufAm'>): string {
  if (!r.startAm && !r.ablaufAm) return 'immer';
  if (r.startAm && r.ablaufAm) return `${formatDatum(r.startAm)} bis ${formatDatum(r.ablaufAm)}`;
  return r.startAm ? `ab ${formatDatum(r.startAm)}` : `bis ${formatDatum(r.ablaufAm!)}`;
}

/** Small preview: the picture, or for a QR resource the side image (if any) next to the small code. */
function Vorschaubild({ r }: Readonly<{ r: MonitorRessourceDto }>) {
  const bild = r.bildUrl ? (
    <img
      src={r.bildUrl}
      alt=""
      loading="lazy"
      style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
    />
  ) : null;
  return (
    <Group
      gap={2}
      wrap="nowrap"
      style={{
        width: '100%',
        aspectRatio: '16 / 9',
        background: '#000',
        borderRadius: 'var(--mantine-radius-sm)',
        overflow: 'hidden',
      }}
    >
      {r.art === 'bild' && <Box style={{ width: '100%', height: '100%' }}>{bild}</Box>}
      {r.art === 'qr' && (
        <>
          {bild && <Box style={{ flex: 1, minWidth: 0, height: '100%' }}>{bild}</Box>}
          <Box style={{ flex: 1, minWidth: 0, height: '100%', background: '#fff', padding: '8%' }}>
            <MonitorQrCode
              qr={{
                inhalt: r.qrInhalt,
                bildFormat: null,
                logo: r.qrLogo,
                logoUrl: r.logoUrl,
                stil: r.qrStil,
              }}
              logoAufgeloest={r.logoUrl}
            />
          </Box>
        </>
      )}
    </Group>
  );
}

const StatusBadge = ({ r }: Readonly<{ r: MonitorRessourceDto }>) => (
  <Badge color={STATUS_FARBE[r.status]}>{MONITOR_RESSOURCEN_STATUS_LABELS[r.status]}</Badge>
);

/** Resources: list with preview, filter by type and status; opens the resource page. */
export function RessourcenTab() {
  const navigate = useNavigate();
  const {
    data: ressourcen = [],
    isLoading,
    error,
  } = useMonitorRessourcen({ eigeneFehlermeldung: true });
  const { data: typen = [] } = useMonitorTypen();
  const [typId, setTypId] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusFilter>('offen');
  const gefiltert = filtereRessourcen(ressourcen, typId, status);

  return (
    <Stack>
      <Group justify="space-between" align="flex-end" gap="xs">
        <SimpleGrid
          cols={{ base: 1, xs: 2 }}
          spacing="xs"
          style={{ flex: '1 1 20rem', alignItems: 'end' }}
        >
          <Select
            label="Typ"
            placeholder="Alle Typen"
            clearable
            data={typen.map((t) => ({
              value: t.id,
              label: t.archiviert ? `${t.name} (archiviert)` : t.name,
            }))}
            value={typId}
            onChange={setTypId}
          />
          <Select
            label="Status"
            allowDeselect={false}
            data={STATUS_OPTIONEN}
            value={status}
            onChange={(v) => setStatus((v as StatusFilter | null) ?? 'offen')}
          />
        </SimpleGrid>
        <Button
          leftSection={<IconPlus size={18} />}
          onClick={() => void navigate('/monitor/ressourcen/neu')}
        >
          Ressource anlegen
        </Button>
      </Group>
      {isLoading && <Loader />}
      {error && <Alert color="red">Die Ressourcen konnten nicht geladen werden.</Alert>}
      {!isLoading && !error && gefiltert.length === 0 && (
        <Text c="dimmed">
          {ressourcen.length === 0
            ? 'Noch keine Ressource angelegt.'
            : 'Keine Ressource passt zum Filter.'}
        </Text>
      )}
      <KartenOderTabelle
        zeilen={gefiltert}
        zeilenKey={(r) => r.id}
        karte={(r) => (
          <KlickKarte to={ressourceLink(r.id)}>
            <Group wrap="nowrap" align="flex-start" gap="sm">
              <Box style={{ flex: '0 0 38%' }}>
                <Vorschaubild r={r} />
              </Box>
              <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
                <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                  {r.titel}
                </Text>
                <Text size="sm" c="dimmed">
                  {ARTEN[r.art]} · {r.typName}
                </Text>
                <Text size="sm" c="dimmed">
                  {zeitraumText(r)}
                </Text>
                <Group>
                  <StatusBadge r={r} />
                </Group>
              </Stack>
            </Group>
          </KlickKarte>
        )}
        kopf={
          <Table.Tr>
            <Table.Th>Vorschau</Table.Th>
            <Table.Th>Titel</Table.Th>
            <Table.Th>Art</Table.Th>
            <Table.Th>Typ</Table.Th>
            <Table.Th>Zeitraum</Table.Th>
            <Table.Th>Status</Table.Th>
          </Table.Tr>
        }
        zeile={(r) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            tabIndex={0}
            onClick={() => void navigate(ressourceLink(r.id))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void navigate(ressourceLink(r.id));
            }}
          >
            <Table.Td w="20%">
              <Vorschaubild r={r} />
            </Table.Td>
            <Table.Td fw={600}>{r.titel}</Table.Td>
            <Table.Td>{ARTEN[r.art]}</Table.Td>
            <Table.Td>{r.typName}</Table.Td>
            <Table.Td>{zeitraumText(r)}</Table.Td>
            <Table.Td>
              <StatusBadge r={r} />
            </Table.Td>
          </Table.Tr>
        )}
      />
    </Stack>
  );
}
