import { Alert, Badge, Button, Group, Loader, Stack, Table, Text, Title } from '@mantine/core';
import { IconCalendarQuestion, IconPencil, IconPlus } from '@tabler/icons-react';
import { Link, useParams } from 'react-router-dom';
import {
  datumAnzeigen,
  heuteBerlin,
  type SchulungTerminDto,
  type SchulungTerminfindungDto,
} from '@c4/shared';
import { useAuth } from '../auth';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { SchulungFaelligkeiten } from '../SchulungFaelligkeiten';
import { SchulungZustaendigkeit } from '../SchulungZustaendigkeit';
import { useSchulung } from '../schulungDaten';
import { umfrageLink } from '../umfrageDaten';
import { ZurueckLink } from '../ZurueckLink';

const eventLink = (eventId: string) => `/kalender/events/${encodeURIComponent(eventId)}`;

function TerminStatus({ t }: Readonly<{ t: SchulungTerminDto }>) {
  return (
    <Group gap={6}>
      <Badge color={t.abgeschlossen ? 'green' : 'gray'} variant="light">
        {t.abgeschlossen ? 'Abgeschlossen' : 'Nicht abgeschlossen'}
      </Badge>
      {t.abgesagt && (
        <Badge color="red" variant="light">
          Abgesagt
        </Badge>
      )}
    </Group>
  );
}

/** "3 bestätigt / 1 abgelehnt / 2 offen"; empty where the caller may not see the answers. */
const antwortenText = (t: SchulungTerminDto) =>
  t.bestaetigt === null
    ? ''
    : `${t.bestaetigt} bestätigt / ${t.abgelehnt ?? 0} abgelehnt / ${t.offen ?? 0} offen`;

/** Scheduling polls of this Schulung that have no event yet. */
function Terminfindungen({ liste }: Readonly<{ liste: SchulungTerminfindungDto[] }>) {
  return (
    <Stack gap="xs">
      {liste.map((u) => (
        <KlickKarte key={u.umfrageId} to={umfrageLink(u.umfrageId)}>
          <Stack gap={4}>
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <IconCalendarQuestion size={20} style={{ flexShrink: 0 }} />
              <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                {u.titel}
              </Text>
            </Group>
            <Group gap={6}>
              <Badge color={u.beendet ? 'orange' : 'blue'} variant="light">
                Terminfindung
              </Badge>
              <Text size="sm" c="dimmed">
                {u.beendet ? 'beendet – Termin wählen' : `läuft bis ${datumAnzeigen(u.endetAm)}`}
              </Text>
            </Group>
          </Stack>
        </KlickKarte>
      ))}
    </Stack>
  );
}

function Termine({
  termine,
  terminfindungen,
}: Readonly<{ termine: SchulungTerminDto[]; terminfindungen: SchulungTerminfindungDto[] }>) {
  return (
    <Stack>
      <Title order={4}>Termine</Title>
      <Terminfindungen liste={terminfindungen} />
      {termine.length === 0 && terminfindungen.length === 0 && (
        <Text c="dimmed">Noch keine Termine.</Text>
      )}
      <KartenOderTabelle
        zeilen={termine}
        zeilenKey={(t) => t.id}
        minWidth={620}
        karte={(t) => (
          <KlickKarte to={eventLink(t.eventId)}>
            <Stack gap={4}>
              <Text fw={600}>{datumAnzeigen(t.datum)}</Text>
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                {t.titel}
              </Text>
              <TerminStatus t={t} />
              {antwortenText(t) && (
                <Text size="sm" c="dimmed">
                  {antwortenText(t)}
                </Text>
              )}
            </Stack>
          </KlickKarte>
        )}
        kopf={
          <Table.Tr>
            <Table.Th>Datum</Table.Th>
            <Table.Th>Termin</Table.Th>
            <Table.Th>Stand</Table.Th>
            <Table.Th>Antworten</Table.Th>
          </Table.Tr>
        }
        zeile={(t) => (
          <Table.Tr>
            <Table.Td>{datumAnzeigen(t.datum)}</Table.Td>
            <Table.Td>
              <Link to={eventLink(t.eventId)} style={{ overflowWrap: 'anywhere' }}>
                {t.titel}
              </Link>
            </Table.Td>
            <Table.Td>
              <TerminStatus t={t} />
            </Table.Td>
            <Table.Td>{antwortenText(t)}</Table.Td>
          </Table.Tr>
        )}
      />
    </Stack>
  );
}

/** `/schulungen/:id`: head, who is due, the Termine and the responsible Posten. */
export function SchulungDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const abfrage = useSchulung(id);
  const s = abfrage.data;
  if (abfrage.isPending) return <Loader m="md" aria-label="Schulung wird geladen" />;
  if (abfrage.isError || !s)
    return (
      <Stack maw={900}>
        <ZurueckLink to="/schulungen">Schulungen</ZurueckLink>
        <Alert color="red">Die Schulung konnte nicht geladen werden.</Alert>
      </Stack>
    );
  const darfVerwalter = can('schulungen:verwalten');

  return (
    <Stack maw={900}>
      <ZurueckLink to="/schulungen">Schulungen</ZurueckLink>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Title order={2} style={{ overflowWrap: 'anywhere' }}>
          {s.name}
        </Title>
        {s.archiviert && (
          <Badge color="gray" variant="light">
            Archiviert
          </Badge>
        )}
      </Group>
      {s.beschreibung && (
        <Text style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{s.beschreibung}</Text>
      )}
      <Stack gap={2}>
        <Text>Gültigkeit: {s.gueltigkeitMonate} Monate</Text>
        <Text>
          Zuständig: {s.zustaendigerPosten ? s.zustaendigerPosten.name : 'kein Posten zugeordnet'}
        </Text>
      </Stack>
      {(s.darfVerwalten || darfVerwalter) && (
        <Group>
          {s.darfVerwalten && !s.archiviert && (
            <Button
              component={Link}
              to={`/kalender/events/neu?schulung=${encodeURIComponent(s.id)}`}
              leftSection={<IconPlus size={18} />}
            >
              Termin anlegen
            </Button>
          )}
          {s.darfVerwalten && !s.archiviert && (
            <Button
              component={Link}
              to={`/umfragen/neu?schulung=${encodeURIComponent(s.id)}`}
              variant="default"
              leftSection={<IconCalendarQuestion size={18} />}
            >
              Terminfindung starten
            </Button>
          )}
          {darfVerwalter && (
            <Button
              component={Link}
              to={`/schulungen/${encodeURIComponent(s.id)}/bearbeiten`}
              variant="default"
              leftSection={<IconPencil size={18} />}
            >
              Bearbeiten
            </Button>
          )}
        </Group>
      )}
      {s.faelligkeiten && <SchulungFaelligkeiten faelligkeiten={s.faelligkeiten} />}
      <Termine termine={s.termine} terminfindungen={s.terminfindungen} />
      <SchulungZustaendigkeit schulung={s} heute={heuteBerlin()} darfPflegen={darfVerwalter} />
    </Stack>
  );
}
