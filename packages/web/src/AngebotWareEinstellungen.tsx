import { Alert, Button, Group, Loader, Paper, Stack, Switch, TagsInput, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  formatInhalt,
  gebindePreis,
  marktVon,
  SUCHBEGRIFF_MAX_LAENGE,
  SUCHBEGRIFFE_MAX,
  type MerklisteEintragDto,
} from '@c4/shared';
import { unwrap, useApi } from './api';
import { AngebotPreis, AngebotTitel } from './AngebotAnzeige';
import { angeboteKeys, standardGebindeText } from './angeboteDaten';
import { fehlerAnzeigen, pruefen } from './warenApi';

/** Opt-out switch of a Ware in the Angebote comparison; saves on change (Ware page, Merkliste detail and list). */
export function VergleichenSchalter({
  eintrag,
  label,
  description,
  ariaLabel,
}: Readonly<{
  eintrag: MerklisteEintragDto;
  label?: string;
  description?: string;
  ariaLabel?: string;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (vergleichen: boolean) =>
      pruefen(
        await api.angebote.merkliste[':wareId'].$put({
          param: { wareId: eintrag.ware.id },
          json: { suchbegriffe: eintrag.suchbegriffe, vergleichen },
        }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: angeboteKeys.alle });
      notifications.show({ color: 'green', message: 'Die Einstellungen sind gespeichert.' });
    },
    onError: (e) => fehlerAnzeigen(e),
  });
  return (
    <Switch
      size="md"
      label={label}
      description={description}
      aria-label={ariaLabel}
      // optimistic: show the new state while saving and refetching (~2 s)
      checked={speichern.isPending ? speichern.variables : eintrag.vergleichen}
      disabled={speichern.isPending}
      onChange={(e) => speichern.mutate(e.currentTarget.checked)}
    />
  );
}

/** Search terms and the opt-out switch of a Ware in the Angebote comparison (Merkliste detail and Ware page). */
export function AngebotWareEinstellungen({ eintrag }: Readonly<{ eintrag: MerklisteEintragDto }>) {
  const api = useApi();
  const qc = useQueryClient();
  const wareId = eintrag.ware.id;
  const [begriffe, setBegriffe] = useState<string[]>(eintrag.suchbegriffe);
  const geaendert = begriffe.join('\n') !== eintrag.suchbegriffe.join('\n');

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (v: { suchbegriffe: string[]; vergleichen: boolean }) =>
      pruefen(await api.angebote.merkliste[':wareId'].$put({ param: { wareId }, json: v })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: angeboteKeys.alle });
      notifications.show({ color: 'green', message: 'Die Einstellungen sind gespeichert.' });
    },
    onError: (e) => fehlerAnzeigen(e),
  });

  return (
    <Stack gap="xs">
      <VergleichenSchalter
        eintrag={eintrag}
        label="In Angeboten vergleichen"
        description="Aus: Die Ware taucht im Angebotsvergleich nicht auf."
      />
      <TagsInput
        label="Suchbegriffe"
        description="Ein Angebot passt, wenn alle Wörter eines Suchbegriffs im Titel oder in der Marke stehen."
        placeholder={
          eintrag.suchbegriffe.length > 0
            ? undefined
            : [eintrag.ware.name, ...eintrag.ware.aliase].join(', ')
        }
        value={begriffe}
        onChange={setBegriffe}
        maxTags={SUCHBEGRIFFE_MAX}
        maxLength={SUCHBEGRIFF_MAX_LAENGE}
        splitChars={[',']}
      />
      {eintrag.suchbegriffe.length === 0 && begriffe.length === 0 && (
        <Text size="sm" c="dimmed">
          Ohne eigene Suchbegriffe wird nach dem Namen und den Aliasen der Ware gesucht.
        </Text>
      )}
      <Text size="sm" c="dimmed">
        {eintrag.ware.inhalte.length > 0
          ? `Inhalt laut Gebinden der Ware: ${eintrag.ware.inhalte.map(formatInhalt).join(', ')}`
          : 'Kein Inhalt-Filter (die Ware hat keine Gebinde in l oder kg).'}
      </Text>
      <Text size="sm" c="dimmed">
        {eintrag.ware.standardGebinde
          ? `Preise je Standard-Gebinde: ${standardGebindeText(eintrag.ware.standardGebinde)}`
          : 'Kein Standard-Gebinde in l oder kg, Preise je Angebot.'}
      </Text>
      <Group>
        <Button
          disabled={!geaendert}
          loading={speichern.isPending}
          onClick={() =>
            speichern.mutate({ suchbegriffe: begriffe, vergleichen: eintrag.vergleichen })
          }
        >
          Speichern
        </Button>
      </Group>
    </Stack>
  );
}

/** Loads the Merkliste entry of one Ware (undefined while loading or when the Ware is archived/unknown). */
export function useAngebotEintrag(wareId: string | undefined) {
  const api = useApi();
  const merkliste = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: angeboteKeys.merkliste,
    queryFn: async () => unwrap(await api.angebote.merkliste.$get()),
  });
  return { merkliste, eintrag: merkliste.data?.find((e) => e.ware.id === wareId) };
}

/** Kurzer Abschnitt "Angebote" einer Ware: Einstellungen plus Ladezustand. */
export function AngebotWareAbschnitt({ wareId }: Readonly<{ wareId: string }>) {
  const { merkliste, eintrag } = useAngebotEintrag(wareId);
  if (merkliste.isPending) return <Loader m="md" aria-label="Angebote werden geladen" />;
  if (merkliste.isError || !eintrag)
    return <Alert color="red">Die Angebote-Einstellungen konnten nicht geladen werden.</Alert>;
  return (
    <Stack>
      <AngebotWareEinstellungen key={wareId} eintrag={eintrag} />
      <AngebotTrefferKompakt eintrag={eintrag} />
      <Button component={Link} to={`/angebote/merkliste/${wareId}`} variant="default">
        Alle Treffer und Zuordnungen
      </Button>
    </Stack>
  );
}

const TREFFER_KOMPAKT = 3;

/** The cheapest current matches of a Ware (at most three). */
function AngebotTrefferKompakt({ eintrag }: Readonly<{ eintrag: MerklisteEintragDto }>) {
  const api = useApi();
  const wareId = eintrag.ware.id;
  const treffer = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: angeboteKeys.treffer(wareId),
    queryFn: async () =>
      unwrap(await api.angebote.merkliste[':wareId'].treffer.$get({ param: { wareId } })),
  });
  if (treffer.isPending) return <Loader m="md" aria-label="Treffer werden geladen" />;
  if (treffer.isError) return <Alert color="red">Die Treffer konnten nicht geladen werden.</Alert>;
  if (treffer.data.length === 0)
    return <Text c="dimmed">Aktuell gibt es keine passenden Angebote.</Text>;
  return (
    <Stack gap="xs">
      <Text fw={600}>
        {treffer.data.length === 1
          ? '1 aktueller Treffer'
          : `${treffer.data.length} aktuelle Treffer`}
      </Text>
      {treffer.data.slice(0, TREFFER_KOMPAKT).map((a) => (
        <Paper key={a.id} withBorder p="sm">
          <Stack gap={4}>
            <AngebotTitel angebot={a} />
            <Text size="sm" fw={600}>
              {marktVon(a.markt).label}
            </Text>
            <AngebotPreis
              angebot={a}
              gebindePreis={gebindePreis(a, eintrag.ware.standardGebinde)}
              standardGebinde={eintrag.ware.standardGebinde}
            />
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
