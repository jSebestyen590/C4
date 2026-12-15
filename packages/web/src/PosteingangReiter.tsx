import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconRefresh } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  centAnzeigen,
  datumAnzeigen,
  type PosteingangAnsicht,
  type PosteingangEintragDto,
} from '@c4/shared';
import { useAuth } from './auth';
import { formatDatumZeit } from './datum';
import {
  BETRAG_STIL,
  usePosteingang,
  usePosteingangAbrufen,
  usePosteingangStatus,
} from './finanzenDaten';
import { KartenOderTabelle, KlickKarte } from './KartenOderTabelle';
import { abrufText, posteingangPfad, pruefstufeAnzeige } from './posteingangLogik';
import { fehlerAnzeigen } from './warenApi';

/** Badge for the e-invoice check result; nothing without an e-invoice. */
export function PruefstufeBadge({
  stufe,
}: Readonly<{ stufe: PosteingangEintragDto['pruefstufe'] }>) {
  if (!stufe) return null;
  const { label, color } = pruefstufeAnzeige(stufe);
  return (
    <Badge color={color} variant="light">
      {label}
    </Badge>
  );
}

const absenderText = (e: PosteingangEintragDto) => e.absender ?? 'Unbekannter Absender';
const dateiText = (e: PosteingangEintragDto) =>
  e.hatDatei ? (e.dateiName ?? 'Datei') : 'ohne Anhang';

/** State of the Rechnungs-Postfach with the "Jetzt abrufen" button (only with `finanzen:buchen`). */
function PostfachStatus() {
  const { can } = useAuth();
  const status = usePosteingangStatus();
  const abrufen = usePosteingangAbrufen();
  if (status.isPending) return <Loader size="sm" aria-label="Postfach wird geladen" />;
  if (status.isError || !status.data)
    return <Alert color="red">Der Stand des Postfachs konnte nicht geladen werden.</Alert>;
  const s = status.data;
  if (!s.eingerichtet)
    return <Alert color="gray">Das Rechnungs-Postfach ist nicht eingerichtet.</Alert>;
  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center">
        <Text size="sm" c="dimmed">
          {s.letzterAbruf
            ? `Letzter Abruf: ${formatDatumZeit(s.letzterAbruf)}. Das Postfach wird alle 5 Minuten abgerufen.`
            : 'Das Postfach wurde noch nicht abgerufen.'}
        </Text>
        {can('finanzen:buchen') && (
          <Button
            variant="default"
            leftSection={<IconRefresh size={18} />}
            loading={abrufen.isPending}
            onClick={() =>
              abrufen.mutate(undefined, {
                onSuccess: (r) =>
                  notifications.show({ color: 'green', message: abrufText(r.neu, r.doppelt) }),
                onError: (e) => fehlerAnzeigen(e, 'Der Abruf ist fehlgeschlagen.'),
              })
            }
          >
            Jetzt abrufen
          </Button>
        )}
      </Group>
      {s.fehler && (
        <Alert color="red" title="Der letzte Abruf ist fehlgeschlagen">
          {s.fehler}
        </Alert>
      )}
    </Stack>
  );
}

/** Cards on phones, table from `sm`: the entries of the Posteingang. */
function PosteingangTabelle({
  eintraege,
  verworfen,
}: Readonly<{ eintraege: readonly PosteingangEintragDto[]; verworfen: boolean }>) {
  const navigate = useNavigate();
  return (
    <KartenOderTabelle
      zeilen={eintraege}
      zeilenKey={(e) => e.id}
      minWidth={900}
      karte={(e) => (
        <KlickKarte to={posteingangPfad(e.id)}>
          <Stack gap={4}>
            <Group justify="space-between" wrap="nowrap" align="flex-start">
              <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                {e.lieferant ?? absenderText(e)}
              </Text>
              <Text fw={600} style={BETRAG_STIL}>
                {e.betragCent === null ? '–' : centAnzeigen(e.betragCent)}
              </Text>
            </Group>
            <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {e.lieferant ? `${absenderText(e)} · ` : ''}
              {formatDatumZeit(e.eingang)}
            </Text>
            <Group gap="xs">
              <PruefstufeBadge stufe={e.pruefstufe} />
              <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                {dateiText(e)}
                {e.rechnungsdatum ? ` · Rechnung vom ${datumAnzeigen(e.rechnungsdatum)}` : ''}
              </Text>
            </Group>
            {verworfen && e.verworfenGrund && (
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                Grund: {e.verworfenGrund}
              </Text>
            )}
          </Stack>
        </KlickKarte>
      )}
      kopf={
        <Table.Tr>
          <Table.Th>Eingang</Table.Th>
          <Table.Th>Absender</Table.Th>
          <Table.Th>Lieferant</Table.Th>
          <Table.Th>Rechnungsdatum</Table.Th>
          <Table.Th style={BETRAG_STIL}>Betrag</Table.Th>
          <Table.Th>Prüfung</Table.Th>
          <Table.Th>{verworfen ? 'Datei / Grund' : 'Datei'}</Table.Th>
        </Table.Tr>
      }
      zeile={(e) => (
        <Table.Tr
          style={{ cursor: 'pointer' }}
          onClick={() => void navigate(posteingangPfad(e.id))}
        >
          <Table.Td style={{ whiteSpace: 'nowrap' }}>{formatDatumZeit(e.eingang)}</Table.Td>
          <Table.Td style={{ overflowWrap: 'anywhere' }}>{absenderText(e)}</Table.Td>
          <Table.Td style={{ overflowWrap: 'anywhere' }}>{e.lieferant ?? '–'}</Table.Td>
          <Table.Td style={{ whiteSpace: 'nowrap' }}>
            {e.rechnungsdatum ? datumAnzeigen(e.rechnungsdatum) : '–'}
          </Table.Td>
          <Table.Td style={BETRAG_STIL}>
            {e.betragCent === null ? '–' : centAnzeigen(e.betragCent)}
          </Table.Td>
          <Table.Td>
            <PruefstufeBadge stufe={e.pruefstufe} />
          </Table.Td>
          <Table.Td style={{ overflowWrap: 'anywhere' }}>
            {dateiText(e)}
            {verworfen && e.verworfenGrund && (
              <Text size="sm" c="dimmed">
                {e.verworfenGrund}
              </Text>
            )}
          </Table.Td>
        </Table.Tr>
      )}
    />
  );
}

/** Tab "Posteingang" of the Belege page: Postfach state, open/discarded switch, list. */
export function PosteingangReiter() {
  const [ansicht, setAnsicht] = useState<PosteingangAnsicht>('offen');
  const liste = usePosteingang(ansicht);
  const eintraege = liste.data?.eintraege ?? [];
  return (
    <Stack>
      <PostfachStatus />
      <SegmentedControl
        size="md"
        value={ansicht}
        onChange={(v) => setAnsicht(v as PosteingangAnsicht)}
        data={[
          { value: 'offen', label: 'Offen' },
          { value: 'verworfen', label: 'Verworfen' },
        ]}
        aria-label="Ansicht"
        style={{ alignSelf: 'flex-start' }}
      />
      {liste.isPending && <Loader m="md" aria-label="Posteingang wird geladen" />}
      {liste.isError && <Alert color="red">Der Posteingang konnte nicht geladen werden.</Alert>}
      {liste.data && eintraege.length === 0 && (
        <Text c="dimmed">
          {ansicht === 'offen'
            ? 'Keine offenen Eingänge. Neue Rechnungs-Mails erscheinen hier, sobald sie abgerufen sind.'
            : 'Keine verworfenen Eingänge.'}
        </Text>
      )}
      <PosteingangTabelle eintraege={eintraege} verworfen={ansicht === 'verworfen'} />
    </Stack>
  );
}
