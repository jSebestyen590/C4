import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Stack,
  Switch,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconPlus, IconShieldCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { SchulungDto } from '@c4/shared';
import { useAuth } from '../auth';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { MeineSchulungen } from '../MeineSchulungen';
import { useSchulungen } from '../schulungDaten';

const schulungLink = (id: string) => `/schulungen/${encodeURIComponent(id)}`;

/** Counts of the members that need attention, as small badges; nothing when everything is fine. */
function Zaehler({ s }: Readonly<{ s: SchulungDto }>) {
  const f = s.faellig;
  if (!f) return null;
  const alle = [
    { n: f.nie, text: 'nie geschult', color: 'gray' },
    { n: f.abgelaufen, text: 'abgelaufen', color: 'red' },
    { n: f.laeuftAb, text: 'läuft ab', color: 'orange' },
    { n: f.offen, text: 'offen', color: 'blue' },
  ].filter((z) => z.n > 0);
  if (alle.length === 0)
    return (
      <Badge color="green" variant="light">
        Alle gültig
      </Badge>
    );
  return (
    <Group gap={6}>
      {alle.map((z) => (
        <Badge key={z.text} color={z.color} variant="light">
          {z.n} {z.text}
        </Badge>
      ))}
    </Group>
  );
}

const postenText = (s: SchulungDto) =>
  s.zustaendigerPosten ? s.zustaendigerPosten.name : 'Kein Posten zugeordnet';

/** The Schulungen the caller manages (own Posten or `schulungen:verwalten`), with the counts. */
function VerwalteteSchulungen({ schulungen }: Readonly<{ schulungen: SchulungDto[] }>) {
  const navigate = useNavigate();
  return (
    <KartenOderTabelle
      zeilen={schulungen}
      zeilenKey={(s) => s.id}
      minWidth={640}
      karte={(s) => (
        <KlickKarte to={schulungLink(s.id)} opacity={s.archiviert ? 0.6 : 1}>
          <Stack gap="xs">
            <Group gap="xs" justify="space-between" wrap="nowrap" align="flex-start">
              <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                {s.name}
              </Text>
              {s.archiviert && (
                <Badge color="gray" variant="light">
                  Archiviert
                </Badge>
              )}
            </Group>
            <Text size="sm" c="dimmed">
              Zuständig: {postenText(s)}
            </Text>
            <Zaehler s={s} />
          </Stack>
        </KlickKarte>
      )}
      kopf={
        <Table.Tr>
          <Table.Th>Schulung</Table.Th>
          <Table.Th>Zuständig</Table.Th>
          <Table.Th>Stand</Table.Th>
        </Table.Tr>
      }
      zeile={(s) => (
        <Table.Tr
          opacity={s.archiviert ? 0.6 : 1}
          style={{ cursor: 'pointer' }}
          onClick={(e) => {
            // The name is a real link (keyboard, middle click); it navigates on its own.
            if (!(e.target as HTMLElement).closest('a')) void navigate(schulungLink(s.id));
          }}
        >
          <Table.Td>
            <Group gap="xs" wrap="nowrap">
              <Link to={schulungLink(s.id)} style={{ color: 'inherit', textDecoration: 'none' }}>
                <Text component="span" style={{ overflowWrap: 'anywhere' }}>
                  {s.name}
                </Text>
              </Link>
              {s.archiviert && (
                <Badge color="gray" variant="light">
                  Archiviert
                </Badge>
              )}
            </Group>
          </Table.Td>
          <Table.Td>{postenText(s)}</Table.Td>
          <Table.Td>
            <Zaehler s={s} />
          </Table.Td>
        </Table.Tr>
      )}
    />
  );
}

/** Schulungen the caller does not manage: name, validity and Posten, without counts. */
function WeitereSchulungen({ schulungen }: Readonly<{ schulungen: SchulungDto[] }>) {
  return (
    <Stack gap="xs">
      {schulungen.map((s) => (
        <KlickKarte key={s.id} to={schulungLink(s.id)}>
          <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
            {s.name}
          </Text>
          <Text size="sm" c="dimmed">
            Gültig {s.gueltigkeitMonate} Monate
          </Text>
        </KlickKarte>
      ))}
    </Stack>
  );
}

/** "Meine Schulungen" on top, below the managed Schulungen and, for the rest, all other Schulungen. */
export function SchulungenPage() {
  const { can } = useAuth();
  const darfVerwalten = can('schulungen:verwalten');
  const [archiv, setArchiv] = useState(false);
  const liste = useSchulungen(darfVerwalten && archiv);
  const verwaltet = (liste.data ?? []).filter((s) => s.darfVerwalten);
  const weitere = (liste.data ?? []).filter((s) => !s.darfVerwalten);

  return (
    <Stack maw={900}>
      <Group justify="space-between" align="flex-start">
        <Title order={2}>Schulungen</Title>
        {darfVerwalten && (
          <Group gap="xs">
            <Button
              component={Link}
              to="/schulungen/kette"
              variant="default"
              leftSection={<IconShieldCheck size={18} />}
            >
              Kette prüfen
            </Button>
            <Button component={Link} to="/schulungen/neu" leftSection={<IconPlus size={18} />}>
              Schulung anlegen
            </Button>
          </Group>
        )}
      </Group>
      <MeineSchulungen />
      {liste.isPending && <Loader m="md" aria-label="Schulungen werden geladen" />}
      {liste.isError && <Alert color="red">Die Schulungen konnten nicht geladen werden.</Alert>}
      {liste.data && (
        <>
          {(verwaltet.length > 0 || darfVerwalten) && (
            <Stack>
              <Title order={3}>Verwaltete Schulungen</Title>
              {darfVerwalten && (
                <Switch
                  label="Archivierte Schulungen anzeigen"
                  checked={archiv}
                  onChange={(e) => setArchiv(e.currentTarget.checked)}
                />
              )}
              {verwaltet.length === 0 && <Text c="dimmed">Keine Schulungen vorhanden.</Text>}
              <VerwalteteSchulungen schulungen={verwaltet} />
            </Stack>
          )}
          {weitere.length > 0 && (
            <Stack>
              <Title order={3}>Weitere Schulungen</Title>
              <WeitereSchulungen schulungen={weitere} />
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}
