import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ProtokollListeEintragDto } from '@c4/shared';
import { useAuth } from '../auth';
import { tagAnzeigen } from '../kalenderZeit';
import { mitgliedName } from '../mitglied';
import { protokollArchivLink, protokollLink, useProtokolle } from '../protokollDaten';
import { protokollJahre, zeileId, type ProtokollZeile } from '../protokollListe';
import { StatusName } from '../StatusAnzeige';
import { KartenOderTabelle } from '../KartenOderTabelle';

function EntwurfBadge({ p }: Readonly<{ p: ProtokollListeEintragDto }>) {
  if (p.status !== 'entwurf' && !p.offiziellVon) return null;
  return (
    <Group gap={4} wrap="nowrap">
      {p.offiziellVon && (
        <Badge color="indigo" variant="light">
          Offiziell
        </Badge>
      )}
      {p.status === 'entwurf' && (
        <Badge color="yellow" variant="light">
          Entwurf
        </Badge>
      )}
    </Group>
  );
}

function GeaendertVon({ p }: Readonly<{ p: ProtokollListeEintragDto }>) {
  return p.geaendertVon ? (
    <StatusName status={p.geaendertVon.status}>{mitgliedName(p.geaendertVon)}</StatusName>
  ) : (
    <Text span>–</Text>
  );
}

function ArchivBadge() {
  return (
    <Badge color="gray" variant="light">
      Archiv
    </Badge>
  );
}

const zeileLink = (z: ProtokollZeile) =>
  z.quelle === 'app' ? protokollLink(z.protokoll.id) : protokollArchivLink(z.archiv.id);
const zeileTitel = (z: ProtokollZeile) => (z.quelle === 'app' ? z.protokoll.titel : z.archiv.titel);
const zeileTag = (z: ProtokollZeile) => tagAnzeigen(`${z.datum}T12:00:00Z`);

function ZeileBadges({ z }: Readonly<{ z: ProtokollZeile }>) {
  return z.quelle === 'app' ? <EntwurfBadge p={z.protokoll} /> : <ArchivBadge />;
}

/** Card on phones; the whole card opens the protocol. */
function ProtokollKarte({ z }: Readonly<{ z: ProtokollZeile }>) {
  return (
    <Paper
      component={Link}
      to={zeileLink(z)}
      withBorder
      p="md"
      style={{ color: 'inherit', textDecoration: 'none' }}
    >
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
          <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
            {zeileTitel(z)}
          </Text>
          <ZeileBadges z={z} />
        </Group>
        <Text size="sm" c="dimmed">
          {zeileTag(z)}
        </Text>
        {z.quelle === 'app' && (
          <Text size="sm" c="dimmed">
            zuletzt geändert von <GeaendertVon p={z.protokoll} />
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

/** Cards on phones, a table from `sm` upward (same column widths in every year); the whole row opens the protocol. */
function ProtokollListe({ liste }: Readonly<{ liste: ProtokollZeile[] }>) {
  const navigate = useNavigate();
  return (
    <KartenOderTabelle
      zeilen={liste}
      zeilenKey={zeileId}
      minWidth={520}
      kartenAbstand="sm"
      tabelle={{ highlightOnHover: true, layout: 'fixed' }}
      spalten={
        <colgroup>
          <col style={{ width: '10rem' }} />
          <col />
          <col style={{ width: '7rem' }} />
          <col style={{ width: '12rem' }} />
        </colgroup>
      }
      karte={(z) => <ProtokollKarte z={z} />}
      kopf={
        <Table.Tr>
          <Table.Th>Datum</Table.Th>
          <Table.Th>Sitzung</Table.Th>
          <Table.Th />
          <Table.Th>Zuletzt geändert von</Table.Th>
        </Table.Tr>
      }
      zeile={(z) => (
        <Table.Tr style={{ cursor: 'pointer' }} onClick={() => void navigate(zeileLink(z))}>
          <Table.Td style={{ whiteSpace: 'nowrap' }}>{zeileTag(z)}</Table.Td>
          <Table.Td>
            <Text component="span" fw={700} style={{ overflowWrap: 'anywhere' }}>
              {zeileTitel(z)}
            </Text>
          </Table.Td>
          <Table.Td>
            <ZeileBadges z={z} />
          </Table.Td>
          <Table.Td>
            {z.quelle === 'app' ? <GeaendertVon p={z.protokoll} /> : <Text span>–</Text>}
          </Table.Td>
        </Table.Tr>
      )}
    />
  );
}

/** The minutes of all Sitzungen, newest first, grouped by year. */
export function ProtokollePage() {
  const { can } = useAuth();
  const liste = useProtokolle({ eigeneFehlermeldung: true });
  const gruppen = useMemo(
    () => protokollJahre(liste.data?.protokolle ?? [], liste.data?.archiv ?? []),
    [liste.data],
  );

  return (
    <Stack maw="60rem">
      <Group justify="space-between" gap="xs">
        <Title order={2}>Protokolle</Title>
        <Group gap="xs" wrap="nowrap">
          <Button
            component={Link}
            to="/protokolle/suche"
            variant="default"
            leftSection={<IconSearch size={18} />}
          >
            Suchen
          </Button>
          {can('protokolle:schreiben') && (
            <Button component={Link} to="/protokolle/neu" leftSection={<IconPlus size={18} />}>
              Protokoll anlegen
            </Button>
          )}
        </Group>
      </Group>
      {liste.isPending && <Loader m="md" aria-label="Protokolle werden geladen" />}
      {liste.isError && <Alert color="red">Die Protokolle konnten nicht geladen werden.</Alert>}
      {liste.data && gruppen.length === 0 && (
        <Text c="dimmed">
          Noch keine Protokolle.
          {can('protokolle:schreiben') ? ' Lege das erste mit „Protokoll anlegen“ an.' : ''}
        </Text>
      )}
      {gruppen.map(([jahr, eintraege]) => (
        <Stack key={jahr} gap="xs">
          <Title order={3}>{jahr}</Title>
          <ProtokollListe liste={eintraege} />
        </Stack>
      ))}
    </Stack>
  );
}
