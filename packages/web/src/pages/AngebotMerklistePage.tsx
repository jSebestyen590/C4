import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { unwrap, useApi } from '../api';
import { AbrufStand } from '../AngebotAnzeige';
import { angeboteKeys } from '../angeboteDaten';
import { InventurLeiste } from '../InventurLeiste';
import { KartenOderTabelle } from '../KartenOderTabelle';
import { ApiFehler, fehlerAnzeigen, pruefen } from '../warenApi';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { ZurueckLink } from '../ZurueckLink';

type Filter = 'alle' | 'treffer' | 'aus';

/** Waren of the Angebote comparison (all active ones): search, filter, start a fetch by hand. */
export function AngebotMerklistePage() {
  const api = useApi();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [suche, setSuche] = useState('');
  const [filter, setFilter] = useState<Filter>('alle');
  // Unsaved switch changes (only entries that differ from the server value).
  const [aenderungen, setAenderungen] = useState<Record<string, boolean>>({});
  const anzahlAenderungen = Object.keys(aenderungen).length;
  const warnung = useVerwerfenWarnung(anzahlAenderungen > 0);

  const merkliste = useQuery({
    queryKey: angeboteKeys.merkliste,
    queryFn: async () => unwrap(await api.angebote.merkliste.$get()),
  });
  const vergleich = useQuery({
    queryKey: angeboteKeys.vergleich,
    queryFn: async () => unwrap(await api.angebote.vergleich.$get()),
  });
  const abrufen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => pruefen(await api.angebote.abruf.$post()),
    onSuccess: async () => {
      notifications.show({
        color: 'green',
        message: 'Der Abruf läuft. Die Angebote sind in wenigen Minuten aktuell.',
      });
      await qc.invalidateQueries({ queryKey: angeboteKeys.alle });
    },
    onError: (e) => {
      if (e instanceof ApiFehler && e.status === 409)
        notifications.show({ color: 'yellow', message: 'Es läuft bereits ein Abruf.' });
      else fehlerAnzeigen(e);
    },
  });

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () =>
      pruefen(
        await api.angebote.merkliste.$patch({
          json: {
            aenderungen: Object.entries(aenderungen).map(([wareId, vergleichen]) => ({
              wareId,
              vergleichen,
            })),
          },
        }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: angeboteKeys.alle });
      setAenderungen({});
      notifications.show({ color: 'green', message: 'Die Einstellungen sind gespeichert.' });
    },
    onError: (e) => fehlerAnzeigen(e),
  });

  const eintraege = merkliste.data ?? [];
  const anzahl = (id: string) =>
    vergleich.data?.vergleich
      .find((v) => v.wareId === id)
      ?.treffer.reduce((summe, t) => summe + t.anzahl, 0) ?? 0;
  const suchbegriffeText = (e: (typeof eintraege)[number]) =>
    e.suchbegriffe.length > 0 ? e.suchbegriffe.join(', ') : 'Suche nach Name und Aliasen';
  const trefferText = (e: (typeof eintraege)[number]) =>
    !e.vergleichen
      ? 'nicht verglichen'
      : anzahl(e.ware.id) === 1
        ? '1 Treffer'
        : `${anzahl(e.ware.id)} Treffer`;
  const umschalten = (e: (typeof eintraege)[number], an: boolean) =>
    setAenderungen((alt) => {
      const neu = { ...alt };
      if (an === e.vergleichen) delete neu[e.ware.id];
      else neu[e.ware.id] = an;
      return neu;
    });
  const geaendert = (e: (typeof eintraege)[number]) => e.ware.id in aenderungen;
  const geaendertBadge = (e: (typeof eintraege)[number]) =>
    geaendert(e) && (
      <Badge color="yellow" variant="light" size="sm" style={{ flexShrink: 0 }}>
        geändert
      </Badge>
    );
  const schalter = (e: (typeof eintraege)[number]) => (
    <Switch
      size="md"
      aria-label={`${e.ware.name} in Angeboten vergleichen`}
      checked={aenderungen[e.ware.id] ?? e.vergleichen}
      disabled={speichern.isPending}
      onChange={(ev) => umschalten(e, ev.currentTarget.checked)}
    />
  );
  const q = suche.trim().toLowerCase();
  const sichtbar = eintraege.filter(
    (e) =>
      (q === '' ||
        e.ware.name.toLowerCase().includes(q) ||
        e.ware.aliase.some((a) => a.toLowerCase().includes(q))) &&
      (filter === 'alle' ||
        (filter === 'aus' ? !e.vergleichen : e.vergleichen && anzahl(e.ware.id) > 0)),
  );

  return (
    <Stack maw={{ base: 900, md: 'none' }}>
      <ZurueckLink to="/angebote">Angebote</ZurueckLink>
      <Title order={2}>Waren im Angebotsvergleich</Title>
      <Text c="dimmed" size="sm">
        Alle aktiven Waren werden mit den Angeboten verglichen. Hier pflegst du Suchbegriffe und
        nimmst einzelne Waren aus dem Vergleich.
      </Text>

      <Stack gap="xs">
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Button variant="light" loading={abrufen.isPending} onClick={() => abrufen.mutate()}>
            Jetzt abrufen
          </Button>
        </Group>
        {vergleich.data && <AbrufStand stand={vergleich.data.stand} />}
      </Stack>

      {merkliste.isPending ? (
        <Loader m="md" aria-label="Waren werden geladen" />
      ) : merkliste.isError ? (
        <Alert color="red">Die Waren konnten nicht geladen werden.</Alert>
      ) : (
        <Stack gap="sm">
          <TextInput
            aria-label="Ware suchen"
            placeholder="Ware suchen (Name oder Alias)"
            leftSection={<IconSearch size={18} />}
            value={suche}
            onChange={(e) => setSuche(e.currentTarget.value)}
          />
          <SegmentedControl
            fullWidth
            size="md"
            aria-label="Filter"
            value={filter}
            onChange={(v) => setFilter(v as Filter)}
            styles={{ label: { minHeight: 42, display: 'grid', placeItems: 'center' } }}
            data={[
              { value: 'alle', label: 'Alle' },
              { value: 'treffer', label: 'Mit Treffern' },
              { value: 'aus', label: 'Nicht verglichen' },
            ]}
          />
          {sichtbar.length === 0 && <Text c="dimmed">Keine Ware gefunden.</Text>}
          <KartenOderTabelle
            ab="md"
            zeilen={sichtbar}
            zeilenKey={(e) => e.ware.id}
            kartenAlsStapel
            minWidth={560}
            karte={(e) => (
              <Paper
                withBorder
                p="md"
                style={{ cursor: 'pointer' }}
                onClick={() => void navigate(`/angebote/merkliste/${e.ware.id}`)}
              >
                <Group justify="space-between" wrap="nowrap" gap="sm">
                  <div style={{ minWidth: 0 }}>
                    <Anchor
                      component={Link}
                      to={`/angebote/merkliste/${e.ware.id}`}
                      c="inherit"
                      fw={600}
                      style={{ overflowWrap: 'anywhere' }}
                      onClick={(ev) => ev.stopPropagation()}
                    >
                      {e.ware.name}
                    </Anchor>
                    <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                      {suchbegriffeText(e)}
                    </Text>
                    <Group gap="xs" wrap="wrap">
                      <Text size="sm" c={e.vergleichen ? undefined : 'dimmed'}>
                        {trefferText(e)}
                      </Text>
                      {geaendertBadge(e)}
                    </Group>
                  </div>
                  <div style={{ flex: '0 0 auto' }} onClick={(ev) => ev.stopPropagation()}>
                    {schalter(e)}
                  </div>
                </Group>
              </Paper>
            )}
            kopf={
              <Table.Tr>
                <Table.Th>Ware</Table.Th>
                <Table.Th>Suchbegriffe</Table.Th>
                <Table.Th>Treffer</Table.Th>
                <Table.Th>Vergleichen</Table.Th>
              </Table.Tr>
            }
            zeile={(e) => (
              <Table.Tr
                style={{ cursor: 'pointer' }}
                onClick={() => void navigate(`/angebote/merkliste/${e.ware.id}`)}
              >
                <Table.Td fw={600} style={{ overflowWrap: 'anywhere' }}>
                  <Anchor
                    component={Link}
                    to={`/angebote/merkliste/${e.ware.id}`}
                    c="inherit"
                    onClick={(ev) => ev.stopPropagation()}
                  >
                    {e.ware.name}
                  </Anchor>
                </Table.Td>
                <Table.Td c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                  {suchbegriffeText(e)}
                </Table.Td>
                <Table.Td c={e.vergleichen ? undefined : 'dimmed'}>{trefferText(e)}</Table.Td>
                <Table.Td onClick={(ev) => ev.stopPropagation()}>
                  <Group gap="xs" wrap="nowrap">
                    {schalter(e)}
                    {geaendertBadge(e)}
                  </Group>
                </Table.Td>
              </Table.Tr>
            )}
          />
        </Stack>
      )}
      {anzahlAenderungen > 0 && (
        <InventurLeiste>
          <Button
            size="md"
            variant="default"
            disabled={speichern.isPending}
            onClick={() => setAenderungen({})}
          >
            Verwerfen
          </Button>
          <Button size="md" loading={speichern.isPending} onClick={() => speichern.mutate()}>
            Speichern ({anzahlAenderungen})
          </Button>
        </InventurLeiste>
      )}
      {warnung.dialog}
    </Stack>
  );
}
