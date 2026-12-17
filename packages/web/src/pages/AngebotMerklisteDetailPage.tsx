import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  TagsInput,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconPinned, IconTrash, IconBan } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  formatInhalt,
  gebindePreis,
  inhaltUnbekannt,
  SUCHBEGRIFF_MAX_LAENGE,
  SUCHBEGRIFFE_MAX,
  marktVon,
  type AngebotDto,
  type MerklisteEintragDto,
  type ZuordnungArt,
} from '@c4/shared';
import { unwrap, useApi } from '../api';
import { AngebotPreis, AngebotTitel } from '../AngebotAnzeige';
import { angeboteKeys, standardGebindeText } from '../angeboteDaten';
import { AktionsMenue } from '../AktionsMenue';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { fehlerAnzeigen, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** One Ware of the Merkliste: search terms, current matches with assignments, removal. */
export function AngebotMerklisteDetailPage() {
  const { wareId } = useParams<{ wareId: string }>();
  const api = useApi();
  const merkliste = useQuery({
    queryKey: angeboteKeys.merkliste,
    queryFn: async () => unwrap(await api.angebote.merkliste.$get()),
  });
  const zurueck = <ZurueckLink to="/angebote/merkliste">Merkliste</ZurueckLink>;

  if (merkliste.isPending) return <Loader m="md" aria-label="Ware wird geladen" />;
  const eintrag = merkliste.data?.find((e) => e.ware.id === wareId);
  if (merkliste.isError || !eintrag || !wareId)
    return (
      <Stack>
        {zurueck}
        <Alert color="red">Die Ware steht nicht auf der Merkliste.</Alert>
      </Stack>
    );
  return <Detail key={wareId} eintrag={eintrag} zurueck={zurueck} />;
}

function Detail({
  eintrag,
  zurueck,
}: Readonly<{ eintrag: MerklisteEintragDto; zurueck: React.ReactNode }>) {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const wareId = eintrag.ware.id;
  const [begriffe, setBegriffe] = useState<string[]>(eintrag.suchbegriffe);
  const [loeschen, setLoeschen] = useState(false);
  const geaendert = begriffe.join('\n') !== eintrag.suchbegriffe.join('\n');

  const treffer = useQuery({
    queryKey: angeboteKeys.treffer(wareId),
    queryFn: async () =>
      unwrap(await api.angebote.merkliste[':wareId'].treffer.$get({ param: { wareId } })),
  });
  const neuLaden = () => qc.invalidateQueries({ queryKey: angeboteKeys.alle });

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () =>
      pruefen(
        await api.angebote.merkliste[':wareId'].$put({
          param: { wareId },
          json: { suchbegriffe: begriffe },
        }),
      ),
    onSuccess: async () => {
      await neuLaden();
      notifications.show({ color: 'green', message: 'Die Suchbegriffe sind gespeichert.' });
    },
    onError: (e) => fehlerAnzeigen(e),
  });

  const zuordnen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (v: { angebot: AngebotDto; art: ZuordnungArt }) =>
      pruefen(
        await api.angebote.zuordnungen.$post({
          json: {
            wareId,
            markt: v.angebot.markt,
            marktArtikelId: v.angebot.marktArtikelId,
            art: v.art,
            titel: v.angebot.titel,
          },
        }),
      ),
    onSuccess: neuLaden,
    onError: (e) => fehlerAnzeigen(e),
  });
  const aufheben = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (id: string) =>
      pruefen(await api.angebote.zuordnungen[':id'].$delete({ param: { id } })),
    onSuccess: neuLaden,
    onError: (e) => fehlerAnzeigen(e),
  });

  const fest = new Set(
    eintrag.zuordnungen
      .filter((z) => z.art === 'fest')
      .map((z) => `${z.markt}:${z.marktArtikelId}`),
  );

  return (
    <Stack maw={900}>
      {zurueck}
      <Title order={2} style={{ overflowWrap: 'anywhere' }}>
        {eintrag.ware.name}
      </Title>

      <Stack gap="xs">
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
            onClick={() => speichern.mutate()}
          >
            Speichern
          </Button>
        </Group>
      </Stack>

      <Title order={3}>Aktuelle Treffer</Title>
      {treffer.isPending ? (
        <Loader m="md" aria-label="Treffer werden geladen" />
      ) : treffer.isError ? (
        <Alert color="red">Die Treffer konnten nicht geladen werden.</Alert>
      ) : treffer.data.length === 0 ? (
        <Text c="dimmed">Aktuell gibt es keine passenden Angebote.</Text>
      ) : (
        <Stack gap="xs">
          {treffer.data.map((a) => {
            const istFest = fest.has(`${a.markt}:${a.marktArtikelId}`);
            return (
              <Paper key={a.id} withBorder p="sm">
                <Group wrap="nowrap" align="flex-start" gap="sm">
                  <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
                    <AngebotTitel angebot={a} />
                    <Group gap="xs">
                      <Text size="sm" fw={600}>
                        {marktVon(a.markt).label}
                      </Text>
                      {istFest && (
                        <Badge variant="light" color="green">
                          Fest zugeordnet
                        </Badge>
                      )}
                      {inhaltUnbekannt(eintrag.ware, a) && (
                        <Badge variant="light" color="gray">
                          Inhalt unbekannt
                        </Badge>
                      )}
                    </Group>
                    <AngebotPreis
                      angebot={a}
                      gebindePreis={gebindePreis(a, eintrag.ware.standardGebinde)}
                      standardGebinde={eintrag.ware.standardGebinde}
                    />
                  </Stack>
                  <AktionsMenue
                    label={`Aktionen für ${a.titel}`}
                    aktionen={[
                      {
                        text: 'Fest zuordnen',
                        icon: <IconPinned size={18} />,
                        sichtbar: !istFest,
                        onClick: () => zuordnen.mutate({ angebot: a, art: 'fest' }),
                      },
                      {
                        text: 'Ausschließen',
                        icon: <IconBan size={18} />,
                        color: 'red',
                        onClick: () => zuordnen.mutate({ angebot: a, art: 'ausgeschlossen' }),
                      },
                    ]}
                  />
                </Group>
              </Paper>
            );
          })}
        </Stack>
      )}

      {eintrag.zuordnungen.length > 0 && (
        <>
          <Title order={3}>Feste und ausgeschlossene Angebote</Title>
          <Stack gap="xs">
            {eintrag.zuordnungen.map((z) => (
              <Paper key={z.id} withBorder p="sm">
                <Group justify="space-between" wrap="nowrap" gap="sm">
                  <div style={{ minWidth: 0 }}>
                    <Text style={{ overflowWrap: 'anywhere' }}>{z.titel}</Text>
                    <Group gap="xs">
                      <Text size="sm" c="dimmed">
                        {marktVon(z.markt).label}
                      </Text>
                      <Badge
                        variant="light"
                        color={z.art === 'fest' ? 'green' : 'red'}
                        leftSection={
                          z.art === 'fest' ? <IconCheck size={12} /> : <IconBan size={12} />
                        }
                      >
                        {z.art === 'fest' ? 'Fest' : 'Ausgeschlossen'}
                      </Badge>
                    </Group>
                  </div>
                  <Button
                    variant="default"
                    loading={aufheben.isPending && aufheben.variables === z.id}
                    onClick={() => aufheben.mutate(z.id)}
                  >
                    Aufheben
                  </Button>
                </Group>
              </Paper>
            ))}
          </Stack>
        </>
      )}

      <Group>
        <Button
          variant="light"
          color="red"
          leftSection={<IconTrash size={18} />}
          onClick={() => setLoeschen(true)}
        >
          Von der Merkliste nehmen
        </Button>
      </Group>
      {loeschen && (
        <BestaetigenDialog
          titel="Von der Merkliste nehmen?"
          bestaetigenText="Von der Merkliste nehmen"
          onClose={() => setLoeschen(false)}
          onBestaetigt={async () => {
            await pruefen(await api.angebote.merkliste[':wareId'].$delete({ param: { wareId } }));
            await neuLaden();
            void navigate('/angebote/merkliste');
          }}
        >
          <Text>
            „{eintrag.ware.name}“ wird nicht mehr mit den Angeboten verglichen. Die Suchbegriffe und
            Zuordnungen gehen verloren. Die Ware selbst bleibt erhalten.
          </Text>
        </BestaetigenDialog>
      )}
    </Stack>
  );
}
