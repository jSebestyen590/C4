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
import { IconMessageReport } from '@tabler/icons-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FEEDBACK_STATI, type FeedbackListenEintragDto, type FeedbackStatus } from '@c4/shared';
import { formatDatum } from '../datum';
import { FeedbackArtBadge } from '../FeedbackAnzeige';
import { feedbackLink, useFeedbackListe } from '../feedbackDaten';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';

const STATUS_LABEL: Record<FeedbackStatus, string> = {
  offen: 'Offen',
  abgeschlossen: 'Abgeschlossen',
};

const kommentare = (n: number) => (n === 1 ? '1 Kommentar' : `${n} Kommentare`);

function Ersteller({ f }: Readonly<{ f: FeedbackListenEintragDto }>) {
  return f.ersteller ? (
    <StatusName status={f.ersteller.status}>{mitgliedName(f.ersteller)}</StatusName>
  ) : (
    <Text span>unbekannt</Text>
  );
}

/** All Feedback, open ones by default; the whole card or row opens the thread. */
export function FeedbackListePage() {
  const [suche, setSuche] = useSearchParams();
  const navigate = useNavigate();
  const param = suche.get('status');
  const status: FeedbackStatus = FEEDBACK_STATI.find((s) => s === param) ?? 'offen';
  const liste = useFeedbackListe(status);

  return (
    <Stack maw="60rem">
      <Group justify="space-between" gap="xs">
        <Title order={2}>Feedback</Title>
        <Button
          component={Link}
          to="/feedback/neu"
          state={{ seite: '/feedback' }}
          leftSection={<IconMessageReport size={18} />}
        >
          Feedback geben
        </Button>
      </Group>
      <SegmentedControl
        fullWidth
        size="md"
        aria-label="Status"
        value={status}
        onChange={(wert) => setSuche(wert === 'offen' ? {} : { status: wert }, { replace: true })}
        data={FEEDBACK_STATI.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
      />
      {liste.isPending && <Loader m="md" aria-label="Feedback wird geladen" />}
      {liste.isError && <Alert color="red">Das Feedback konnte nicht geladen werden.</Alert>}
      {liste.data && liste.data.length === 0 && (
        <Text c="dimmed">
          {status === 'offen' ? 'Kein offenes Feedback.' : 'Noch kein abgeschlossenes Feedback.'}
        </Text>
      )}
      {liste.data && liste.data.length > 0 && (
        <KartenOderTabelle
          zeilen={liste.data}
          zeilenKey={(f) => f.id}
          minWidth={560}
          kartenAbstand="sm"
          tabelle={{ highlightOnHover: true }}
          karte={(f) => (
            <KlickKarte to={feedbackLink(f.id)}>
              <Stack gap={6}>
                <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
                  <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
                    {f.titel}
                  </Text>
                  <FeedbackArtBadge art={f.art} />
                </Group>
                <Text size="sm">
                  <Ersteller f={f} />
                  <Text span c="dimmed">
                    {' '}
                    · {formatDatum(f.erstelltAm)} · {kommentare(f.anzahlKommentare)}
                  </Text>
                </Text>
              </Stack>
            </KlickKarte>
          )}
          kopf={
            <Table.Tr>
              <Table.Th>Titel</Table.Th>
              <Table.Th>Art</Table.Th>
              <Table.Th>Von</Table.Th>
              <Table.Th>Datum</Table.Th>
              <Table.Th>Kommentare</Table.Th>
            </Table.Tr>
          }
          zeile={(f) => (
            <Table.Tr
              style={{ cursor: 'pointer' }}
              onClick={() => void navigate(feedbackLink(f.id))}
            >
              <Table.Td>
                <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
                  {f.titel}
                </Text>
              </Table.Td>
              <Table.Td>
                <FeedbackArtBadge art={f.art} />
              </Table.Td>
              <Table.Td>
                <Ersteller f={f} />
              </Table.Td>
              <Table.Td>{formatDatum(f.erstelltAm)}</Table.Td>
              <Table.Td>{f.anzahlKommentare}</Table.Td>
            </Table.Tr>
          )}
        />
      )}
    </Stack>
  );
}
