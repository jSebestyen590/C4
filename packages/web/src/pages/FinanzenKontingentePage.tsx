import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  centAnzeigen,
  type KontingentUebersichtDto,
  type KontingentUebersichtStatus,
} from '@c4/shared';
import { useApi } from '../api';
import { formatDatumZeit } from '../datum';
import { useAuth } from '../auth';
import { BuchInhaber } from '../buchDaten';
import { BETRAG_STIL, rechnungEntwurfPfad, rechnungPfad } from '../finanzenDaten';
import { HILFE } from '../finanzenHilfe';
import { InfoHinweis } from '../InfoHinweis';
import { KartenOderTabelle } from '../KartenOderTabelle';
import {
  KONTINGENT_ABSCHLUSS_LABEL,
  KONTINGENT_ART_LABEL,
  kontingentKeys,
  kontingentPfad,
  kontingentStandAnzeige,
  useKontingentUebersicht,
} from '../kontingentDaten';
import { fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

const FILTER: { value: KontingentUebersichtStatus; label: string }[] = [
  { value: 'offen', label: 'Offen' },
  { value: 'rechnung', label: 'Per Rechnung' },
  { value: 'alle', label: 'Alle' },
];

const beginnAnzeigen = (k: KontingentUebersichtDto) =>
  formatDatumZeit(k.event.beginn, 'voll').slice(0, 10);

function StandText({ k }: Readonly<{ k: KontingentUebersichtDto }>) {
  const s = kontingentStandAnzeige(k);
  return (
    <>
      {centAnzeigen(s.cent)}
      {s.ausgezahltCent !== null && (
        <Text size="xs" c="dimmed" fw={400}>
          {centAnzeigen(s.ausgezahltCent)} ausgezahlt
        </Text>
      )}
    </>
  );
}

function StatusMarke({ k }: Readonly<{ k: KontingentUebersichtDto }>) {
  const a = k.stand.abschluss;
  if (!a)
    return (
      <Badge color="blue" variant="light">
        Offen
      </Badge>
    );
  return (
    <Badge color={a.art === 'rechnung' ? 'orange' : 'gray'} variant="light">
      {KONTINGENT_ABSCHLUSS_LABEL[a.art]}
    </Badge>
  );
}

/** Button „Rechnungsentwurf anlegen“, link „Zum Entwurf“ or link to the issued Rechnung of a Per-Rechnung Kontingent. */
function EntwurfAktion({
  k,
  kompakt = false,
}: Readonly<{ k: KontingentUebersichtDto; kompakt?: boolean }>) {
  const { can } = useAuth();
  const api = useApi();
  const navigate = useNavigate();
  const qc = useQueryClient();
  // No idempotency key needed: a second request gets a 409 with the existing Entwurf id.
  const anlegen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (): Promise<string> => {
      const res = await api.finanzen.kontingente[':id'].rechnungsentwurf.$post({
        param: { id: k.id },
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        error?: string;
        rechnungsentwurfId?: string;
        rechnungId?: string;
      } | null;
      if (res.ok && body?.id) return rechnungEntwurfPfad(body.id);
      if (res.status === 409 && body?.rechnungsentwurfId)
        return rechnungEntwurfPfad(body.rechnungsentwurfId);
      if (res.status === 409 && body?.rechnungId) return rechnungPfad(body.rechnungId);
      throw new Error(body?.error ?? 'Der Rechnungsentwurf konnte nicht angelegt werden.');
    },
    onSuccess: async (ziel) => {
      await qc.invalidateQueries({ queryKey: kontingentKeys.alle });
      void navigate(ziel);
    },
  });
  if (k.stand.abschluss?.art !== 'rechnung') return null;
  if (k.rechnungId)
    return (
      <Button
        component={Link}
        to={rechnungPfad(k.rechnungId)}
        variant="light"
        size="md"
        onClick={(e) => e.stopPropagation()}
      >
        Zur Rechnung Nr. {k.rechnungNummer}
      </Button>
    );
  if (k.rechnungsentwurfId)
    return (
      <Button
        component={Link}
        to={rechnungEntwurfPfad(k.rechnungsentwurfId)}
        variant="light"
        size="md"
        onClick={(e) => e.stopPropagation()}
      >
        Zum Entwurf
      </Button>
    );
  if (!can('finanzen:buchen')) return null;
  return (
    <Stack gap={4} align="flex-start">
      <Button
        variant="light"
        size="md"
        loading={anlegen.isPending}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          anlegen.mutate();
        }}
      >
        {kompakt ? 'Entwurf anlegen' : 'Rechnungsentwurf anlegen'}
      </Button>
      {anlegen.isError && (
        <Text size="sm" c="red">
          {fehlerText(anlegen.error, 'Der Rechnungsentwurf konnte nicht angelegt werden.')}
        </Text>
      )}
    </Stack>
  );
}

/** All Kontingente of all events: open ones, those settled per Rechnung (with the Entwurf) and all. */
export function FinanzenKontingentePage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<KontingentUebersichtStatus>('offen');
  const daten = useKontingentUebersicht(status);
  const liste = daten.data ?? [];
  const pfad = (k: KontingentUebersichtDto) => kontingentPfad(k.eventId, k.id);

  return (
    <Stack>
      <ZurueckLink to="/finanzen">Finanzen</ZurueckLink>
      <Group justify="space-between" align="flex-end">
        <Group gap={0}>
          <Title order={2}>Kontingente</Title>
          <InfoHinweis feld="Kontingente" text={HILFE.kontingente.erklaerung} />
        </Group>
        {can('finanzen:verwalten') && (
          <Button component={Link} to="/finanzen/kontingente/betraege" variant="light">
            Beträge
          </Button>
        )}
      </Group>
      <SegmentedControl
        fullWidth
        size="md"
        data={FILTER}
        value={status}
        onChange={(v) => setStatus(v as KontingentUebersichtStatus)}
      />
      {status === 'rechnung' && (
        <Text size="sm" c="dimmed">
          {HILFE.kontingente.rechnung}
        </Text>
      )}
      {daten.isPending && <Loader m="md" aria-label="Kontingente werden geladen" />}
      {daten.isError && <Alert color="red">Die Kontingente konnten nicht geladen werden.</Alert>}
      {daten.data && liste.length === 0 && <Text c="dimmed">Keine Kontingente gefunden.</Text>}
      <KartenOderTabelle
        zeilen={liste}
        zeilenKey={(k) => k.id}
        minWidth={640}
        karte={(k) => (
          <Paper withBorder p="md">
            <Stack gap={6}>
              <Link
                to={pfad(k)}
                style={{ color: 'inherit', textDecoration: 'none', display: 'block' }}
              >
                <Stack gap={6}>
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                      {k.event.titel}
                    </Text>
                    <Text component="div" fw={700} style={{ ...BETRAG_STIL, textAlign: 'right' }}>
                      <StandText k={k} />
                    </Text>
                  </Group>
                  <Text size="sm" c="dimmed">
                    {beginnAnzeigen(k)}
                  </Text>
                  <Text component="div" size="sm">
                    <BuchInhaber seite={k} verlinken={false} />
                  </Text>
                  <Group gap="xs">
                    <Text size="sm" c="dimmed">
                      {KONTINGENT_ART_LABEL[k.art]}
                    </Text>
                    <StatusMarke k={k} />
                  </Group>
                </Stack>
              </Link>
              <EntwurfAktion k={k} />
            </Stack>
          </Paper>
        )}
        kopf={
          <Table.Tr>
            <Table.Th>Event</Table.Th>
            <Table.Th>Datum</Table.Th>
            <Table.Th>Empfänger</Table.Th>
            <Table.Th>Art</Table.Th>
            <Table.Th style={BETRAG_STIL}>Stand</Table.Th>
            <Table.Th>Status</Table.Th>
            <Table.Th />
          </Table.Tr>
        }
        zeile={(k) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            onClick={(e) => {
              if (!(e.target as HTMLElement).closest('a,button')) void navigate(pfad(k));
            }}
          >
            <Table.Td style={{ overflowWrap: 'anywhere' }}>
              <Link to={pfad(k)} style={{ color: 'inherit', textDecoration: 'none' }}>
                {k.event.titel}
              </Link>
            </Table.Td>
            <Table.Td style={{ whiteSpace: 'nowrap' }}>{beginnAnzeigen(k)}</Table.Td>
            <Table.Td style={{ overflowWrap: 'anywhere' }}>
              <BuchInhaber seite={k} verlinken={false} />
            </Table.Td>
            <Table.Td>{KONTINGENT_ART_LABEL[k.art]}</Table.Td>
            <Table.Td style={BETRAG_STIL}>
              <StandText k={k} />
            </Table.Td>
            <Table.Td>
              <StatusMarke k={k} />
            </Table.Td>
            <Table.Td>
              <EntwurfAktion k={k} kompakt />
            </Table.Td>
          </Table.Tr>
        )}
      />
    </Stack>
  );
}
