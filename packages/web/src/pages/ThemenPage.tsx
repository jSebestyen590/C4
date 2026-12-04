import {
  Alert,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconMessage, IconPlus } from '@tabler/icons-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { datumBerlin, datumAnzeigen, type ThemaListeDto, type ThemaStatus } from '@c4/shared';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { AbschnittBadge, GeschlossenText, MitgliedLink } from '../themen/ThemaAnzeige';
import { useThemenListe } from '../themen/themenDaten';

const pfad = (t: ThemaListeDto) => `/themen/${encodeURIComponent(t.id)}`;
const datum = (t: ThemaListeDto) => datumAnzeigen(datumBerlin(t.erstelltAm));

function Kommentare({ anzahl }: Readonly<{ anzahl: number }>) {
  if (anzahl === 0) return null;
  return (
    <Group gap={4} wrap="nowrap" aria-label={`${anzahl} Kommentare`}>
      <IconMessage size={16} />
      <Text size="sm">{anzahl}</Text>
    </Group>
  );
}

/** All Themen: open ones (default) or closed ones, as cards on phones and a table from `sm`. */
export function ThemenPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status: ThemaStatus = params.get('status') === 'geschlossen' ? 'geschlossen' : 'offen';
  const themen = useThemenListe(status);

  return (
    <Stack maw={{ base: '100%', md: 960 }}>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Title order={2}>Themen</Title>
        <Button
          size="md"
          leftSection={<IconPlus size={18} />}
          onClick={() => navigate('/themen/neu')}
        >
          Thema einreichen
        </Button>
      </Group>
      <SegmentedControl
        size="md"
        value={status}
        onChange={(v) => setParams(v === 'offen' ? {} : { status: v }, { replace: true })}
        data={[
          { value: 'offen', label: 'Offen' },
          { value: 'geschlossen', label: 'Geschlossen' },
        ]}
      />
      {themen.isPending && <Loader m="md" aria-label="Themen werden geladen" />}
      {themen.isError && <Alert color="red">Die Themen konnten nicht geladen werden.</Alert>}
      {themen.data?.length === 0 && (
        <Text c="dimmed">
          {status === 'offen' ? 'Keine offenen Themen.' : 'Keine geschlossenen Themen.'}
        </Text>
      )}
      <KartenOderTabelle
        zeilen={themen.data ?? []}
        zeilenKey={(t) => t.id}
        kartenAlsStapel
        minWidth={640}
        karte={(t) => (
          <KlickKarte to={pfad(t)}>
            <Stack gap={4}>
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                  {t.titel}
                </Text>
                <Kommentare anzahl={t.kommentarAnzahl} />
              </Group>
              <Group gap="xs">
                <AbschnittBadge abschnitt={t.abschnitt} />
                <Text size="sm" c="dimmed">
                  {datum(t)}
                </Text>
              </Group>
              <Text size="sm" component="div">
                von <MitgliedLink m={t.erstelltVon} />
              </Text>
              <GeschlossenText thema={t} />
            </Stack>
          </KlickKarte>
        )}
        kopf={
          <Table.Tr>
            <Table.Th>Titel</Table.Th>
            <Table.Th>Abschnitt</Table.Th>
            <Table.Th>Eingereicht von</Table.Th>
            <Table.Th>Datum</Table.Th>
            <Table.Th>Kommentare</Table.Th>
            {status === 'geschlossen' && <Table.Th>Geschlossen</Table.Th>}
          </Table.Tr>
        }
        zeile={(t) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            onClick={() => navigate(pfad(t))}
            data-testid="thema-zeile"
          >
            <Table.Td fw={600} style={{ overflowWrap: 'anywhere' }}>
              {t.titel}
            </Table.Td>
            <Table.Td>
              <AbschnittBadge abschnitt={t.abschnitt} />
            </Table.Td>
            <Table.Td onClick={(e) => e.stopPropagation()}>
              <MitgliedLink m={t.erstelltVon} />
            </Table.Td>
            <Table.Td>{datum(t)}</Table.Td>
            <Table.Td>{t.kommentarAnzahl}</Table.Td>
            {status === 'geschlossen' && (
              <Table.Td>
                <GeschlossenText thema={t} />
              </Table.Td>
            )}
          </Table.Tr>
        )}
      />
    </Stack>
  );
}
