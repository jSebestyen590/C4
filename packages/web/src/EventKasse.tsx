import {
  Alert,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Collapse,
  Group,
  Modal,
  NativeSelect,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconCash, IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  centAnzeigen,
  type EventDto,
  type EventKasseDto,
  type EventKassenDto,
  KASSENZAEHLUNG_FRIST_FEHLER,
  kassenzaehlungOffen,
  type KassenzaehlungDto,
  type KassenzaehlungEingabeInput,
} from '@c4/shared';
import { unwrap, useApi } from './api';
import { mengenStueckelung, mengenSumme, type Mengen } from './bargeldFormular';
import { schluesselFuer } from './buchungFormular';
import { formatDatum, formatDatumZeit } from './datum';
import { useAuth } from './auth';
import {
  finanzenKeys,
  jsonOderFehler,
  kassenKurzKey,
  kassenzaehlungenKey,
  useKassen,
} from './finanzenDaten';
import { HILFE } from './finanzenHilfe';
import { zaehlungVorbelegung, zaehlVorauswahl } from './kassenFormular';
import { InfoHinweis } from './InfoHinweis';
import { mitgliedLink, mitgliedName } from './mitglied';
import { StatusName } from './StatusAnzeige';
import { StueckelungFeld } from './StueckelungFeld';
import { fehlerText, pruefen } from './warenApi';

/** The form of one Dienst-Zählung: choose the Kasse, count, confirm, save. Mount it only while it should be open. */
function ZaehlFormular({
  eventId,
  kassen,
  daten,
  onClose,
}: Readonly<{
  eventId: string;
  kassen: readonly { kontoId: string; name: string }[];
  /** Loaded before the form opens; missing only when loading failed. */
  daten: EventKassenDto | undefined;
  onClose: () => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const handy = useMediaQuery('(max-width: 48em)');
  const [kasse, setKasse] = useState<string | null>(() =>
    zaehlVorauswahl(daten?.kassen ?? [], kassen, daten?.gesperrteKontoIds),
  );
  const zaehlungen = daten?.zaehlungen ?? [];
  const [ist, setIst] = useState<Mengen>(() => zaehlungVorbelegung(zaehlungen, kasse).ist);
  const vorherige = zaehlungVorbelegung(zaehlungen, kasse).zaehlung;
  const [versucht, setVersucht] = useState(false);
  const [bestaetigen, setBestaetigen] = useState(false);
  const schluessel = useRef<{ schluessel: string; inhalt: string } | null>(null);
  const kassenName = kassen.find((k) => k.kontoId === kasse)?.name ?? '';
  const summe = mengenSumme(ist);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      const body = (key: string): KassenzaehlungEingabeInput => ({
        idempotenzSchluessel: key,
        kontoId: kasse ?? '',
        eventId,
        ist: mengenStueckelung(ist),
      });
      schluessel.current = schluesselFuer(schluessel.current, JSON.stringify(body('')), () =>
        crypto.randomUUID(),
      );
      return jsonOderFehler(
        await api.kassen.zaehlungen.$post({ json: body(schluessel.current.schluessel) }),
      );
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: kassenzaehlungenKey(eventId) });
      await qc.invalidateQueries({ queryKey: finanzenKeys.alle });
      onClose();
    },
  });

  return (
    <Modal
      opened
      onClose={speichern.isPending ? () => undefined : onClose}
      title={bestaetigen ? 'Zählung speichern?' : 'Kasse zählen'}
      size="lg"
      fullScreen={handy}
    >
      {bestaetigen ? (
        <Stack>
          <Text>
            Zählung über {centAnzeigen(summe)} für Kasse „{kassenName}“ speichern?
          </Text>
          <Text size="sm" c="dimmed">
            Die Zählung ist unverbindlich und löst keine Buchung aus. Zählst du später noch einmal,
            gilt die neueste Zählung.
          </Text>
          {speichern.isError && (
            <Alert color="red">
              {fehlerText(speichern.error, 'Das Speichern ist fehlgeschlagen.')}
            </Alert>
          )}
          <Group grow preventGrowOverflow={false}>
            <Button
              variant="default"
              size="md"
              onClick={() => {
                speichern.reset();
                setBestaetigen(false);
              }}
              disabled={speichern.isPending}
            >
              Zurück
            </Button>
            <Button size="md" onClick={() => speichern.mutate()} loading={speichern.isPending}>
              Speichern
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack>
          {/* The picker of the system: on the iPhone taps on the options of a Mantine Select got lost here. */}
          <NativeSelect
            label="Kasse"
            data={[
              { value: '', label: 'Kasse wählen', disabled: true },
              ...kassen.map((k) => {
                const gesperrt = !!daten?.gesperrteKontoIds.includes(k.kontoId);
                return {
                  value: k.kontoId,
                  label: gesperrt ? `${k.name} – später gezählt` : k.name,
                  disabled: gesperrt,
                };
              }),
            ]}
            value={kasse ?? ''}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setKasse(v);
              setIst(zaehlungVorbelegung(zaehlungen, v).ist);
            }}
            size="md"
            error={versucht && !kasse ? 'Bitte wähle eine Kasse.' : undefined}
          />
          {vorherige && (
            <Text size="sm" c="dimmed">
              Die Werte der letzten Zählung
              {vorherige.gezaehltVon && (
                <>
                  {' '}
                  von{' '}
                  <StatusName status={vorherige.gezaehltVon.status}>
                    {mitgliedName(vorherige.gezaehltVon)}
                  </StatusName>
                </>
              )}{' '}
              ({formatDatumZeit(vorherige.gezaehltAm, 'mittel')}) sind vorausgefüllt.
            </Text>
          )}
          <StueckelungFeld
            key={kasse}
            label={`Gezählte Münzen und Scheine${kassenName ? ` in ${kassenName}` : ''}`}
            value={ist}
            onChange={setIst}
          />
          <Button
            size="md"
            onClick={() => {
              setVersucht(true);
              if (kasse) setBestaetigen(true);
            }}
          >
            Weiter
          </Button>
        </Stack>
      )}
    </Modal>
  );
}

/** The Kassen of this event: pick the active Kassen, or go back to the default of the Kategorie. */
function KassenFestlegen({
  eventId,
  angepasst,
  aktuell,
  onClose,
}: Readonly<{
  eventId: string;
  angepasst: boolean;
  aktuell: readonly string[];
  onClose: () => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const kassen = useKassen(false);
  const [auswahl, setAuswahl] = useState<string[]>([...aktuell]);
  const fertig = async () => {
    await qc.invalidateQueries({ queryKey: kassenzaehlungenKey(eventId) });
    onClose();
  };
  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () =>
      pruefen(
        await api.finanzen.events[':eventId'].kassen.$put({
          param: { eventId },
          json: { kontoIds: auswahl },
        }),
      ),
    onSuccess: fertig,
  });
  const zuruecksetzen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () =>
      pruefen(await api.finanzen.events[':eventId'].kassen.$delete({ param: { eventId } })),
    onSuccess: fertig,
  });
  const laeuft = speichern.isPending || zuruecksetzen.isPending;
  const fehler = speichern.error ?? zuruecksetzen.error;
  return (
    <Modal opened onClose={laeuft ? () => undefined : onClose} title="Kassen festlegen" size="lg">
      <Stack>
        <Text size="sm" c="dimmed">
          {angepasst
            ? 'Für dieses Event hast du die Kassen festgelegt. Änderungen am Standard der Kategorie gelten hier nicht mehr.'
            : 'Bisher gelten die Standard-Kassen der Kategorie. Sobald du speicherst, gilt deine Auswahl nur für dieses Event.'}
        </Text>
        <Checkbox.Group label="Kassen dieses Events" value={auswahl} onChange={setAuswahl}>
          <Stack gap={0} mt="xs">
            {(kassen.data ?? []).map((k) => (
              <Checkbox
                key={k.kontoId}
                value={k.kontoId}
                label={k.name}
                size="md"
                py="xs"
                styles={{ root: { minHeight: 44, display: 'flex', alignItems: 'center' } }}
              />
            ))}
            {kassen.data?.length === 0 && (
              <Text size="sm" c="dimmed">
                Es gibt keine aktiven Kassen.
              </Text>
            )}
          </Stack>
        </Checkbox.Group>
        {fehler && (
          <Alert color="red">{fehlerText(fehler, 'Das Speichern ist fehlgeschlagen.')}</Alert>
        )}
        <Group grow preventGrowOverflow={false}>
          {angepasst && (
            <Button
              variant="default"
              size="md"
              onClick={() => zuruecksetzen.mutate()}
              loading={zuruecksetzen.isPending}
              disabled={laeuft}
            >
              Standard der Kategorie wiederherstellen
            </Button>
          )}
          <Button
            size="md"
            onClick={() => speichern.mutate()}
            loading={speichern.isPending}
            disabled={laeuft}
          >
            Speichern
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

const ZAHL = { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const;

function GezaehltVon({ z }: Readonly<{ z: KassenzaehlungDto }>) {
  return (
    <>
      {z.gezaehltVon ? (
        <Anchor component={Link} to={mitgliedLink(z.gezaehltVon)} underline="never" inherit>
          <StatusName status={z.gezaehltVon.status}>{mitgliedName(z.gezaehltVon)}</StatusName>
        </Anchor>
      ) : (
        '–'
      )}{' '}
      · {formatDatumZeit(z.gezaehltAm, 'mittel')}
    </>
  );
}

function BetragZellen({
  gezaehltCent,
  umsatzCent,
}: Readonly<{ gezaehltCent: number | null; umsatzCent: number | null }>) {
  return (
    <>
      <Table.Td ta="right" style={ZAHL}>
        {gezaehltCent === null ? '–*' : centAnzeigen(gezaehltCent)}
      </Table.Td>
      <Table.Td ta="right" fw={600} style={ZAHL}>
        {umsatzCent === null ? '–' : centAnzeigen(umsatzCent)}
      </Table.Td>
    </>
  );
}

/** One Kasse of the event: the Dienst-Zählung and the Abrechnung of the Finanzer:in below each other. */
function KasseKarte({
  k,
  zaehlungen,
  wartet,
  abgelaufen,
  gesperrt,
}: Readonly<{
  k: EventKasseDto;
  /** The counts of this Kasse at the event, newest first. */
  zaehlungen: readonly KassenzaehlungDto[];
  wartet: boolean;
  abgelaufen: boolean;
  /** The Kasse was counted at a later event: it cannot be counted here any more. */
  gesperrt: boolean;
}>) {
  const [offen, setOffen] = useState(false);
  const { dienst, abrechnung } = k;
  const dienstZaehlung = zaehlungen.find((z) => z.id === dienst?.zaehlungId);
  const weitere = zaehlungen.filter((z) => z.id !== dienst?.zaehlungId);
  const zu = abgelaufen || gesperrt;
  return (
    <Paper withBorder p="sm">
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Stack gap={2}>
            <Text fw={600}>{k.name}</Text>
            {!k.zugewiesen && (
              <Text size="xs" c="dimmed">
                zusätzlich gezählt
              </Text>
            )}
          </Stack>
          {k.status && (
            <Badge color={k.status === 'abgerechnet' ? 'green' : 'yellow'} variant="light">
              {k.status === 'abgerechnet' ? 'abgerechnet' : 'vorläufig'}
            </Badge>
          )}
        </Group>
        <Table layout="fixed" horizontalSpacing={4} verticalSpacing={6} withRowBorders={false}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th aria-label="Zählung" />
              <Table.Th ta="right" w={88}>
                Gezählt
              </Table.Th>
              <Table.Th ta="right" w={88}>
                Umsatz
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            <Table.Tr>
              <Table.Td>
                <Text size="sm" fw={600}>
                  Dienst
                </Text>
                {dienstZaehlung && (
                  <Text size="xs" c="dimmed">
                    <GezaehltVon z={dienstZaehlung} />
                  </Text>
                )}
              </Table.Td>
              {dienst ? (
                <BetragZellen {...dienst} />
              ) : (
                <Table.Td colSpan={2} ta="right">
                  <Badge color={wartet && !zu ? 'yellow' : 'gray'} variant="light">
                    {zu ? 'nicht gezählt' : wartet ? 'noch nicht gezählt' : 'wartet auf Zählung'}
                  </Badge>
                </Table.Td>
              )}
            </Table.Tr>
            <Table.Tr>
              <Table.Td>
                <Text size="sm" fw={600}>
                  Finanzer:in
                </Text>
                {abrechnung && (
                  <Text size="xs" c="dimmed">
                    abgerechnet am {formatDatum(abrechnung.datum)}
                  </Text>
                )}
              </Table.Td>
              {abrechnung ? (
                <BetragZellen
                  // Counted once for all its events: the amount says nothing about this one.
                  gezaehltCent={abrechnung.weitereEvents > 0 ? null : abrechnung.gezaehltCent}
                  umsatzCent={abrechnung.umsatzCent}
                />
              ) : (
                <Table.Td colSpan={2} ta="right">
                  <Text size="sm" c="dimmed">
                    noch nicht abgerechnet
                  </Text>
                </Table.Td>
              )}
            </Table.Tr>
          </Table.Tbody>
        </Table>
        {gesperrt && !abgelaufen && !abrechnung && (
          <Text size="xs" c="dimmed">
            Schon bei einem späteren Event gezählt, hier nicht mehr zählbar.
          </Text>
        )}
        {abrechnung && abrechnung.weitereEvents > 0 && (
          <Text size="xs" c="dimmed">
            *gemeinsam mit{' '}
            {abrechnung.weitereEvents === 1
              ? 'einem weiteren Event'
              : `${abrechnung.weitereEvents} weiteren Events`}{' '}
            abgerechnet
          </Text>
        )}
        {abrechnung && abrechnung.anzahl > 1 && (
          <Text size="xs" c="dimmed">
            Umsatz aus {abrechnung.anzahl} Abrechnungen
          </Text>
        )}
        {weitere.length > 0 && (
          <>
            <Button
              variant="subtle"
              size="md"
              fullWidth
              justify="space-between"
              rightSection={offen ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
              onClick={() => setOffen(!offen)}
              aria-expanded={offen}
            >
              Weitere Zählungen ({weitere.length})
            </Button>
            <Collapse expanded={offen}>
              <Stack gap="xs">
                {weitere.map((z) => (
                  <Group key={z.id} justify="space-between" wrap="nowrap" align="flex-start">
                    <Text size="sm" c="dimmed">
                      <GezaehltVon z={z} />
                    </Text>
                    <Text size="sm" style={ZAHL}>
                      {centAnzeigen(z.summeCent)}
                    </Text>
                  </Group>
                ))}
              </Stack>
            </Collapse>
          </>
        )}
      </Stack>
    </Paper>
  );
}

/**
 * Section „Kasse“ of the event page for everyone who may count: the Kassen of the event (assigned by
 * the Kategorie default or set by the Finanzer:in) as one card each (Dienst-Zählung and Abrechnung, the
 * other counts collapsed), the sum and the buttons to count and, with `finanzen:buchen`, to set the Kassen. Shown only when there are active Kassen.
 * Setting and counting the Kassen closes a week after the event (`kassenzaehlungOffen`).
 */
export function EventKasse({ event }: Readonly<{ event: EventDto }>) {
  const api = useApi();
  const { can } = useAuth();
  const [offen, setOffen] = useState(false);
  const [festlegen, setFestlegen] = useState(false);
  const [jetzt] = useState(() => Date.now());
  const kassen = useQuery({
    queryKey: kassenKurzKey,
    queryFn: async () => unwrap(await api.kassen.$get()),
  });
  const daten = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: kassenzaehlungenKey(event.id),
    queryFn: async () => unwrap(await api.kassen.zaehlungen.$get({ query: { eventId: event.id } })),
  });
  const d = daten.data;
  const sumupCent = d?.sumupCent ?? null;
  const zaehlbar = !!kassen.data && kassen.data.length > 0;
  // Without an active Kasse the section only shows the card turnover.
  if (!kassen.data || (!zaehlbar && sumupCent === null)) return null;
  const begonnen = new Date(event.beginn).getTime() <= jetzt;
  const wartet = begonnen && !event.abgesagt;
  const abgelaufen = !kassenzaehlungOffen(event.ende, jetzt);
  const nurGesperrteFehlen = !!d?.kassen
    .filter((k) => k.zugewiesen && k.einnahmeCent === null)
    .every((k) => d.gesperrteKontoIds.includes(k.kontoId));
  const alleGesperrt = !!d && kassen.data.every((k) => d.gesperrteKontoIds.includes(k.kontoId));
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="wrap">
        <Group gap={2}>
          <Title order={3}>Kasse</Title>
          {zaehlbar && <InfoHinweis feld="Kasse zählen" text={HILFE.kassen.dienstZaehlung} />}
        </Group>
        <Group gap="xs" wrap="wrap">
          {zaehlbar && can('finanzen:buchen') && (
            <Button
              variant="default"
              size="md"
              onClick={() => setFestlegen(true)}
              disabled={!d || abgelaufen}
            >
              Kassen festlegen
            </Button>
          )}
          {zaehlbar && !event.abgesagt && (
            <Button
              leftSection={<IconCash size={18} />}
              onClick={() => setOffen(true)}
              size="md"
              disabled={daten.isPending || abgelaufen || alleGesperrt}
            >
              Kasse zählen
            </Button>
          )}
        </Group>
      </Group>
      {zaehlbar && abgelaufen && (!event.abgesagt || can('finanzen:buchen')) && (
        <Text size="sm" c="dimmed">
          {KASSENZAEHLUNG_FRIST_FEHLER}
        </Text>
      )}
      {daten.isError && <Alert color="red">Die Kassen konnten nicht geladen werden.</Alert>}
      {zaehlbar && d && d.kassen.length === 0 && (
        <Text size="sm" c="dimmed">
          Für dieses Event ist keine Kasse vorgesehen.
          {!abgelaufen &&
            !alleGesperrt &&
            !event.abgesagt &&
            ' Du kannst trotzdem eine Kasse zählen.'}
        </Text>
      )}
      {d?.kassen.map((k) => (
        <KasseKarte
          key={k.kontoId}
          k={k}
          zaehlungen={d.zaehlungen.filter((z) => z.kontoId === k.kontoId)}
          wartet={wartet}
          abgelaufen={abgelaufen}
          gesperrt={d.gesperrteKontoIds.includes(k.kontoId)}
        />
      ))}
      {d && d.kassen.length > 0 && (
        <Paper p="sm" bg="var(--mantine-color-default-hover)">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={0}>
              <Text fw={700}>Summe Bar-Einnahmen</Text>
              {d.unvollstaendig && (
                <Text size="xs" c="orange.8">
                  {abgelaufen || nurGesperrteFehlen
                    ? 'Unvollständig: Mindestens eine Kasse wurde nicht gezählt.'
                    : 'Unvollständig: Mindestens eine Kasse fehlt noch.'}
                </Text>
              )}
            </Stack>
            <Text fw={700} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              {centAnzeigen(d.summeCent)}
            </Text>
          </Group>
        </Paper>
      )}
      {zaehlbar && d && (
        <Text size="xs" c="dimmed">
          {d.angepasst
            ? 'Die Kassen dieses Events wurden festgelegt.'
            : 'Es gelten die Standard-Kassen der Kategorie.'}{' '}
          Einnahmen „vorläufig“ sind ein Vorschlag aus den Zählungen, „abgerechnet“ sind gebucht.
        </Text>
      )}
      {sumupCent !== null && (
        <Paper withBorder p="sm">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Text fw={600}>SumUp (Karte)</Text>
            <Text fw={600} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              {centAnzeigen(sumupCent)}
            </Text>
          </Group>
        </Paper>
      )}
      {offen && (
        <ZaehlFormular
          eventId={event.id}
          daten={d}
          kassen={[...kassen.data].sort(
            (a, b) =>
              Number(!!d?.kassen.find((k) => k.kontoId === b.kontoId)?.zugewiesen) -
                Number(!!d?.kassen.find((k) => k.kontoId === a.kontoId)?.zugewiesen) ||
              a.name.localeCompare(b.name),
          )}
          onClose={() => setOffen(false)}
        />
      )}
      {festlegen && d && (
        <KassenFestlegen
          eventId={event.id}
          angepasst={d.angepasst}
          aktuell={d.kassen.filter((k) => k.zugewiesen).map((k) => k.kontoId)}
          onClose={() => setFestlegen(false)}
        />
      )}
    </Stack>
  );
}
