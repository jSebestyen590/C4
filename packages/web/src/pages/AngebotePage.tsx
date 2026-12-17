import {
  Alert,
  Anchor,
  Badge,
  Button,
  Chip,
  Collapse,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconChevronDown, IconChevronUp, IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatEuro, marktVon, wirksamerPreis, type VergleichDto } from '@c4/shared';
import { unwrap, useApi } from '../api';
import { useAuth } from '../auth';
import { AbrufStand, AngebotPreis, AngebotTitel, AppBadge } from '../AngebotAnzeige';
import { AKTIVE_MAERKTE, angeboteKeys, gueltigText, grundpreisText } from '../angeboteDaten';
import { AngebotTagesUebersicht } from '../AngebotTagesUebersicht';
import { KartenOderTabelle } from '../KartenOderTabelle';

/** Offers of the markets: Merkliste comparison and a free search. */
export function AngebotePage() {
  const api = useApi();
  const darfVerwalten = useAuth().can('angebote:verwalten');
  const [params, setParams] = useSearchParams();
  const nachTag = params.get('ansicht') === 'tag';
  const ansichtWechseln = (neu: string) =>
    setParams(neu === 'tag' ? { ansicht: 'tag' } : {}, { replace: true });
  const vergleich = useQuery({
    queryKey: angeboteKeys.vergleich,
    queryFn: async () => unwrap(await api.angebote.vergleich.$get()),
  });

  return (
    <Stack maw={900}>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
        <Title order={2}>Angebote</Title>
        {darfVerwalten && (
          <Button component={Link} to="/angebote/merkliste" variant="light">
            Merkliste pflegen
          </Button>
        )}
      </Group>
      {vergleich.isPending ? (
        <Loader m="md" aria-label="Angebote werden geladen" />
      ) : vergleich.isError ? (
        <Alert color="red">Die Angebote konnten nicht geladen werden.</Alert>
      ) : (
        <>
          <AbrufStand stand={vergleich.data.stand} />
          <Title order={3}>Merkliste</Title>
          {vergleich.data.vergleich.length === 0 ? (
            <Text c="dimmed">
              Auf der Merkliste stehen noch keine Waren.{' '}
              {darfVerwalten && (
                <Anchor component={Link} to="/angebote/merkliste">
                  Merkliste pflegen
                </Anchor>
              )}
            </Text>
          ) : (
            <>
              <SegmentedControl
                fullWidth
                size="md"
                aria-label="Ansicht der Merkliste"
                styles={{ label: { minHeight: 42, display: 'grid', placeItems: 'center' } }}
                value={nachTag ? 'tag' : 'ware'}
                onChange={ansichtWechseln}
                data={[
                  { value: 'ware', label: 'Nach Ware' },
                  { value: 'tag', label: 'Nach Tag' },
                ]}
              />
              {nachTag ? (
                <AngebotTagesUebersicht vergleiche={vergleich.data.vergleich} />
              ) : (
                <Stack gap="xs">
                  {vergleich.data.vergleich.map((v) => (
                    <MerklisteKarte key={v.wareId} eintrag={v} />
                  ))}
                </Stack>
              )}
            </>
          )}
        </>
      )}
      <Title order={3}>Suche</Title>
      <AngebotSuche />
    </Stack>
  );
}

function MerklisteKarte({ eintrag }: Readonly<{ eintrag: VergleichDto }>) {
  const [offen, setOffen] = useState(false);
  const [bester, ...weitere] = eintrag.treffer;
  return (
    <Paper withBorder p="md">
      <Stack gap="xs">
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {eintrag.name}
        </Text>
        {bester ? (
          <TrefferZeile treffer={bester} standardGebinde={eintrag.standardGebinde} gross />
        ) : (
          <Text c="dimmed">Aktuell kein Angebot.</Text>
        )}
        {weitere.length > 0 && (
          <>
            <Button
              variant="subtle"
              color="gray"
              justify="space-between"
              rightSection={offen ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
              onClick={() => setOffen(!offen)}
              aria-expanded={offen}
            >
              Weitere Märkte ({weitere.length})
            </Button>
            <Collapse expanded={offen}>
              <Stack gap="sm">
                {weitere.map((t) => (
                  <TrefferZeile
                    key={t.markt}
                    treffer={t}
                    standardGebinde={eintrag.standardGebinde}
                  />
                ))}
              </Stack>
            </Collapse>
          </>
        )}
      </Stack>
    </Paper>
  );
}

function TrefferZeile({
  treffer,
  standardGebinde,
  gross = false,
}: Readonly<{
  treffer: VergleichDto['treffer'][number];
  standardGebinde: VergleichDto['standardGebinde'];
  gross?: boolean;
}>) {
  const { angebot } = treffer;
  return (
    <Group wrap="nowrap" align="flex-start" gap="sm">
      <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
        <Group gap="xs">
          <Text fw={600} size="sm">
            {marktVon(treffer.markt).label}
          </Text>
          {treffer.anzahl > 1 && (
            <Badge variant="light" color="gray">
              {treffer.anzahl} Treffer
            </Badge>
          )}
          {treffer.inhaltUnbekannt && (
            <Badge variant="light" color="gray">
              Inhalt unbekannt
            </Badge>
          )}
        </Group>
        <AngebotPreis
          angebot={angebot}
          gross={gross}
          gebindePreis={treffer.gebindePreis}
          standardGebinde={standardGebinde}
        />
        <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {angebot.titel}
        </Text>
      </Stack>
    </Group>
  );
}

function AngebotSuche() {
  const api = useApi();
  const [text, setText] = useState('');
  const [maerkte, setMaerkte] = useState<string[]>(AKTIVE_MAERKTE.map((m) => m.id));
  const [q] = useDebouncedValue(text.trim(), 300);
  const suche = useQuery({
    queryKey: angeboteKeys.suche(q, maerkte),
    enabled: q !== '' && maerkte.length > 0,
    queryFn: async () => {
      const query = { q, markt: maerkte.join(',') };
      return unwrap(await api.angebote.$get({ query }));
    },
  });
  const ergebnisse = suche.data ?? [];

  return (
    <Stack>
      <TextInput
        placeholder="Angebote durchsuchen, z. B. Milch"
        aria-label="Angebote durchsuchen"
        leftSection={<IconSearch size={18} />}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
      />
      <Chip.Group multiple value={maerkte} onChange={setMaerkte}>
        <Group gap="xs">
          {AKTIVE_MAERKTE.map((m) => (
            <Chip
              key={m.id}
              value={m.id}
              size="md"
              styles={{ label: { minHeight: 42, display: 'inline-flex', alignItems: 'center' } }}
            >
              {m.label}
            </Chip>
          ))}
        </Group>
      </Chip.Group>
      {q === '' ? (
        <Text c="dimmed">Gib einen Suchbegriff ein.</Text>
      ) : maerkte.length === 0 ? (
        <Text c="dimmed">Wähle mindestens einen Markt.</Text>
      ) : suche.isPending ? (
        <Loader m="md" aria-label="Suche läuft" />
      ) : suche.isError ? (
        <Alert color="red">Die Suche hat nicht geklappt.</Alert>
      ) : ergebnisse.length === 0 ? (
        <Text c="dimmed">Keine Angebote gefunden.</Text>
      ) : (
        <KartenOderTabelle
          zeilen={ergebnisse}
          zeilenKey={(a) => a.id}
          kartenAlsStapel
          minWidth={640}
          karte={(a) => (
            <Paper withBorder p="sm">
              <Group wrap="nowrap" align="flex-start" gap="sm">
                <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
                  <AngebotTitel angebot={a} />
                  <Text size="sm" fw={600}>
                    {marktVon(a.markt).label}
                  </Text>
                  <AngebotPreis angebot={a} />
                </Stack>
              </Group>
            </Paper>
          )}
          kopf={
            <Table.Tr>
              <Table.Th>Angebot</Table.Th>
              <Table.Th>Markt</Table.Th>
              <Table.Th>Preis</Table.Th>
              <Table.Th>Statt</Table.Th>
              <Table.Th>Gültig</Table.Th>
            </Table.Tr>
          }
          zeile={(a) => (
            <Table.Tr>
              <Table.Td></Table.Td>
              <Table.Td>
                <AngebotTitel angebot={a} />
              </Table.Td>
              <Table.Td>{marktVon(a.markt).label}</Table.Td>
              <Table.Td>
                <Group gap="xs" wrap="nowrap">
                  <Text fw={700}>{formatEuro(wirksamerPreis(a))}</Text>
                  {a.appPreisCent !== null && <AppBadge />}
                </Group>
                {a.appPreisCent !== null && (
                  <Text size="sm" c="dimmed">
                    ohne App {formatEuro(a.preisCent)}
                  </Text>
                )}
                <Text size="sm" c="dimmed">
                  {grundpreisText(a)}
                </Text>
              </Table.Td>
              <Table.Td>
                {a.stattPreisCent !== null && (
                  <Text c="dimmed" td="line-through">
                    {formatEuro(a.stattPreisCent)}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>{gueltigText(a) ?? ''}</Table.Td>
            </Table.Tr>
          )}
        />
      )}
    </Stack>
  );
}
