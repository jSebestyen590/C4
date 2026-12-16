import {
  Alert,
  Button,
  Group,
  Loader,
  Select,
  Stack,
  Text,
  Title,
  type ComboboxItem,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { unwrap, useApi } from '../api';
import { AbrufStand } from '../AngebotAnzeige';
import { angeboteKeys } from '../angeboteDaten';
import { KlickKarte } from '../KartenOderTabelle';
import { warenKeys, type WareEintrag } from '../warenDaten';
import { ApiFehler, fehlerAnzeigen, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** Merkliste of the Angebote: Waren to watch, add new ones, start a fetch by hand. */
export function AngebotMerklistePage() {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [wareId, setWareId] = useState<string | null>(null);

  const merkliste = useQuery({
    queryKey: angeboteKeys.merkliste,
    queryFn: async () => unwrap(await api.angebote.merkliste.$get()),
  });
  const vergleich = useQuery({
    queryKey: angeboteKeys.vergleich,
    queryFn: async () => unwrap(await api.angebote.vergleich.$get()),
  });
  const waren = useQuery({
    queryKey: warenKeys.liste(true),
    queryFn: async () => unwrap(await api.waren.$get({ query: { archiv: '1' } })),
  });

  const hinzufuegen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (id: string) => {
      await pruefen(
        await api.angebote.merkliste[':wareId'].$put({
          param: { wareId: id },
          json: { suchbegriffe: [] },
        }),
      );
      return id;
    },
    onSuccess: async (id) => {
      await qc.invalidateQueries({ queryKey: angeboteKeys.alle });
      setWareId(null);
      void navigate(`/angebote/merkliste/${id}`);
    },
    onError: (e) => fehlerAnzeigen(e),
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

  const eintraege = merkliste.data ?? [];
  const vorhanden = new Set(eintraege.map((e) => e.ware.id));
  const verfuegbar = (waren.data ?? []).filter(
    (w: WareEintrag) => !w.archiviert && !vorhanden.has(w.id),
  );
  const anzahl = (id: string) =>
    vergleich.data?.vergleich
      .find((v) => v.wareId === id)
      ?.treffer.reduce((summe, t) => summe + t.anzahl, 0) ?? 0;

  return (
    <Stack maw={900}>
      <ZurueckLink to="/angebote">Angebote</ZurueckLink>
      <Title order={2}>Merkliste pflegen</Title>

      <Group align="flex-end" wrap="wrap" gap="sm">
        <Select
          label="Ware hinzufügen"
          placeholder="Name oder Alias suchen"
          searchable
          nothingFoundMessage="Keine Ware gefunden"
          data={verfuegbar.map((w) => ({ value: w.id, label: w.name }))}
          value={wareId}
          onChange={setWareId}
          style={{ flex: '1 1 14rem' }}
          filter={({ options, search }) => {
            const q = search.trim().toLowerCase();
            return (options as ComboboxItem[]).filter(
              (o) =>
                q === '' ||
                o.label.toLowerCase().includes(q) ||
                (verfuegbar.find((w) => w.id === o.value)?.aliase ?? []).some((a) =>
                  a.toLowerCase().includes(q),
                ),
            );
          }}
        />
        <Button
          disabled={!wareId}
          loading={hinzufuegen.isPending}
          onClick={() => wareId && hinzufuegen.mutate(wareId)}
        >
          Hinzufügen
        </Button>
      </Group>

      <Stack gap="xs">
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
          <Button variant="light" loading={abrufen.isPending} onClick={() => abrufen.mutate()}>
            Jetzt abrufen
          </Button>
        </Group>
        {vergleich.data && <AbrufStand stand={vergleich.data.stand} />}
      </Stack>

      {merkliste.isPending ? (
        <Loader m="md" aria-label="Merkliste wird geladen" />
      ) : merkliste.isError ? (
        <Alert color="red">Die Merkliste konnte nicht geladen werden.</Alert>
      ) : eintraege.length === 0 ? (
        <Text c="dimmed">Die Merkliste ist leer. Füge oben eine Ware hinzu.</Text>
      ) : (
        <Stack gap="xs">
          {eintraege.map((e) => (
            <KlickKarte key={e.ware.id} to={`/angebote/merkliste/${e.ware.id}`}>
              <Group justify="space-between" wrap="nowrap" gap="sm">
                <div style={{ minWidth: 0 }}>
                  <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                    {e.ware.name}
                  </Text>
                  <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                    {e.suchbegriffe.length > 0
                      ? e.suchbegriffe.join(', ')
                      : 'Suche nach Name und Aliasen'}
                  </Text>
                </div>
                <Text size="sm" style={{ flex: '0 0 auto' }}>
                  {anzahl(e.ware.id) === 1 ? '1 Treffer' : `${anzahl(e.ware.id)} Treffer`}
                </Text>
              </Group>
            </KlickKarte>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
