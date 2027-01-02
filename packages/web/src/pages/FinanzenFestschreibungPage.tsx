import {
  Alert,
  Anchor,
  Button,
  Group,
  List,
  Loader,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { BereichLink } from '../BereichLink';
import { IconLock } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  datumAnzeigen,
  heuteBerlin,
  monatAnzeigen,
  monatsEnde,
  type FestschreibungDto,
  type FestschreibungErgebnisDto,
  type FestschreibungHinweisArt,
  type FestschreibungHinweisDto,
} from '@c4/shared';
import { useApi } from '../api';
import { useAuth } from '../auth';
import { formatDatumZeit } from '../datum';
import { monatName, nichtsFestzuschreibenText } from '../FestschreibungHinweise';
import { finanzenKeys, jsonOderFehler, useFestschreibungen, useSumup } from '../finanzenDaten';
import { HILFE } from '../finanzenHilfe';
import { HashAnzeige } from '../HashAnzeige';
import { FeldLabel, InfoHinweis } from '../InfoHinweis';
import { KartenOderTabelle } from '../KartenOderTabelle';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';
import { fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

const HINWEIS_ZIEL: Record<FestschreibungHinweisArt, string> = {
  beleg_entwurf: '/finanzen/belege',
  kassenzaehlung: '/finanzen/kassen',
  posteingang_offen: '/finanzen/belege?reiter=posteingang',
};

/** What is still open in the month, with links; nothing of it blocks the Festschreibung. */
function OffenePunkte({
  titel,
  monat,
  hinweise,
}: Readonly<{ titel: string; monat: string; hinweise: FestschreibungHinweisDto[] }>) {
  const sumup = useSumup();
  const tage = new Set(
    (sumup.data?.gruppen ?? [])
      .map((g) => g.geschaeftstag)
      .filter((t) => t.slice(0, 7) === monat.slice(0, 7)),
  ).size;
  const punkte: { key: string; to: string; text: string }[] = hinweise.map((h) => ({
    key: h.art,
    to: HINWEIS_ZIEL[h.art],
    text: h.text,
  }));
  if (tage > 0) {
    punkte.push({
      key: 'sumup',
      to: '/finanzen/sumup',
      text:
        tage === 1
          ? `Ein Tag mit SumUp-Zahlungen im Monat ${monatAnzeigen(monat)} ist noch nicht gebucht.`
          : `${tage} Tage mit SumUp-Zahlungen im Monat ${monatAnzeigen(monat)} sind noch nicht gebucht.`,
    });
  }
  if (punkte.length === 0 && sumup.isSuccess) return null;
  return (
    <Alert color="orange" title={titel}>
      <Stack gap={4}>
        {punkte.length > 0 && (
          <List size="sm" spacing={4}>
            {punkte.map((p) => (
              <List.Item key={p.key}>
                <Anchor component={Link} to={p.to} inherit>
                  {p.text}
                </Anchor>
              </List.Item>
            ))}
          </List>
        )}
        {sumup.isPending && <Text size="sm">SumUp-Tage werden geprüft …</Text>}
        {sumup.isError && <Text size="sm">Die SumUp-Tage konnten nicht geprüft werden.</Text>}
      </Stack>
    </Alert>
  );
}

function Von({ f }: Readonly<{ f: FestschreibungDto }>) {
  const m = f.festgeschriebenVon;
  if (!m) return <>–</>;
  return (
    <BereichLink to={mitgliedLink(m)} underline="never" inherit>
      <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
    </BereichLink>
  );
}

/** Closed months (Festschreibung): shows the state and closes the next month, one after the other. */
export function FinanzenFestschreibungPage() {
  const api = useApi();
  const qc = useQueryClient();
  const { can } = useAuth();
  const uebersicht = useFestschreibungen(true, { eigeneFehlermeldung: true });
  const [offen, setOffen] = useState(false);
  const schluessel = useRef<string | null>(null);
  const u = uebersicht.data;

  const festschreiben = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (monat: string) => {
      schluessel.current ??= crypto.randomUUID();
      return jsonOderFehler<FestschreibungErgebnisDto>(
        await api.finanzen.festschreibungen.$post({
          json: { monat, idempotenzSchluessel: schluessel.current },
        }),
      );
    },
    onSuccess: async () => {
      schluessel.current = null;
      setOffen(false);
      await qc.invalidateQueries({ queryKey: finanzenKeys.alle });
    },
  });

  const monat = u?.naechsterMonat ?? null;
  const schliessen = () => {
    if (festschreiben.isPending) return;
    festschreiben.reset();
    setOffen(false);
  };

  return (
    <Stack maw={900}>
      <ZurueckLink to="/finanzen">Finanzen</ZurueckLink>
      <Group gap={4}>
        <Title order={2}>Festschreibung</Title>
        <InfoHinweis feld="Festschreibung" text={HILFE.festschreibung.monat} />
      </Group>
      {uebersicht.isPending && <Loader m="md" aria-label="Wird geladen" />}
      {uebersicht.isError && (
        <Alert color="red">{fehlerText(uebersicht.error, 'Das Laden ist fehlgeschlagen.')}</Alert>
      )}
      {u && (
        <>
          <Group gap={4}>
            <Text fw={600}>
              {u.festgeschriebenBis
                ? `Festgeschrieben bis ${datumAnzeigen(u.festgeschriebenBis)}`
                : 'Noch kein Monat festgeschrieben'}
            </Text>
            <InfoHinweis feld="Festgeschrieben bis" text={HILFE.festschreibung.bis} />
          </Group>
          <Paper withBorder p="md">
            {monat ? (
              <Stack>
                <Text fw={600}>{monatName(monat)}</Text>
                <OffenePunkte
                  titel="Noch offen in diesem Monat"
                  monat={monat}
                  hinweise={u.hinweise}
                />
                {can('finanzen:verwalten') ? (
                  <Button
                    leftSection={<IconLock size={18} />}
                    onClick={() => setOffen(true)}
                    w={{ base: '100%', sm: 'fit-content' }}
                  >
                    Monat {monatAnzeigen(monat)} festschreiben
                  </Button>
                ) : (
                  <Text size="sm" c="dimmed">
                    Festschreiben darf nur, wer Finanzen verwalten darf.
                  </Text>
                )}
              </Stack>
            ) : (
              <Text c="dimmed">
                {nichtsFestzuschreibenText(u.festgeschriebenBis, heuteBerlin())}
              </Text>
            )}
          </Paper>
          <Title order={3}>Festgeschriebene Monate</Title>
          {u.liste.length === 0 && <Text c="dimmed">Noch nichts festgeschrieben.</Text>}
          <KartenOderTabelle
            zeilen={u.liste}
            zeilenKey={(f) => f.id}
            minWidth={760}
            karte={(f) => (
              <Paper withBorder p="md">
                <Stack gap={4}>
                  <Text fw={600}>{monatName(f.monat)}</Text>
                  <Text size="sm" c="dimmed">
                    {f.anzahl} Buchungen, bis Nr. {f.bisSeq}
                  </Text>
                  <HashAnzeige label="Kopf-Hash" wert={f.kopfHash} />
                  <Text size="sm">
                    Von <Von f={f} /> · {formatDatumZeit(f.festgeschriebenAm, 'mittel')}
                  </Text>
                </Stack>
              </Paper>
            )}
            kopf={
              <Table.Tr>
                <Table.Th>Monat</Table.Th>
                <Table.Th>Buchungen</Table.Th>
                <Table.Th>Bis Nr.</Table.Th>
                <Table.Th>
                  <FeldLabel text="Kopf-Hash" hilfe={HILFE.festschreibung.kopfHash} />
                </Table.Th>
                <Table.Th>Von</Table.Th>
                <Table.Th>Am</Table.Th>
              </Table.Tr>
            }
            zeile={(f) => (
              <Table.Tr>
                <Table.Td style={{ whiteSpace: 'nowrap' }}>{monatAnzeigen(f.monat)}</Table.Td>
                <Table.Td>{f.anzahl}</Table.Td>
                <Table.Td>{f.bisSeq}</Table.Td>
                <Table.Td style={{ maxWidth: 260 }}>
                  <HashAnzeige label="" wert={f.kopfHash} />
                </Table.Td>
                <Table.Td>
                  <Von f={f} />
                </Table.Td>
                <Table.Td style={{ whiteSpace: 'nowrap' }}>
                  {formatDatumZeit(f.festgeschriebenAm, 'mittel')}
                </Table.Td>
              </Table.Tr>
            )}
          />
        </>
      )}
      <Modal
        opened={offen && monat !== null}
        onClose={schliessen}
        title={monat ? `Monat ${monatAnzeigen(monat)} festschreiben?` : ''}
        centered
      >
        {monat && (
          <Stack>
            <Text>
              Danach kannst du keine Buchung mit Datum im {monatName(monat)} mehr anlegen (bis{' '}
              {datumAnzeigen(monatsEnde(monat))}). Das lässt sich nicht rückgängig machen.
            </Text>
            <OffenePunkte titel="Noch offen" monat={monat} hinweise={u?.hinweise ?? []} />
            {festschreiben.isError && (
              <Alert color="red">
                {fehlerText(festschreiben.error, 'Das Festschreiben ist fehlgeschlagen.')}
              </Alert>
            )}
            <Group grow preventGrowOverflow={false}>
              <Button variant="default" onClick={schliessen}>
                Abbrechen
              </Button>
              <Button loading={festschreiben.isPending} onClick={() => festschreiben.mutate(monat)}>
                Endgültig festschreiben
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
