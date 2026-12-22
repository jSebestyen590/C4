import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconCheck, IconPinned, IconBan } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import {
  gebindePreis,
  inhaltUnbekannt,
  marktVon,
  type AngebotDto,
  type MerklisteEintragDto,
  type ZuordnungArt,
} from '@c4/shared';
import { unwrap, useApi } from '../api';
import { AngebotPreis, AngebotTitel } from '../AngebotAnzeige';
import { angeboteKeys } from '../angeboteDaten';
import { AktionsMenue } from '../AktionsMenue';
import { KartenOderTabelle } from '../KartenOderTabelle';
import { AngebotWareEinstellungen } from '../AngebotWareEinstellungen';
import { fehlerAnzeigen, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** One Ware of the Angebote comparison: search terms, opt-out, current matches with assignments. */
export function AngebotMerklisteDetailPage() {
  const { wareId } = useParams<{ wareId: string }>();
  const api = useApi();
  const merkliste = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: angeboteKeys.merkliste,
    queryFn: async () => unwrap(await api.angebote.merkliste.$get()),
  });
  const zurueck = <ZurueckLink to="/angebote/merkliste">Waren im Vergleich</ZurueckLink>;

  if (merkliste.isPending) return <Loader m="md" aria-label="Ware wird geladen" />;
  const eintrag = merkliste.data?.find((e) => e.ware.id === wareId);
  if (merkliste.isError || !eintrag || !wareId)
    return (
      <Stack>
        {zurueck}
        <Alert color="red">Die Ware gibt es nicht oder sie ist archiviert.</Alert>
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
  const wareId = eintrag.ware.id;

  const treffer = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: angeboteKeys.treffer(wareId),
    queryFn: async () =>
      unwrap(await api.angebote.merkliste[':wareId'].treffer.$get({ param: { wareId } })),
  });
  const neuLaden = () => qc.invalidateQueries({ queryKey: angeboteKeys.alle });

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

  const trefferAktionen = (angebot: AngebotDto, istFest: boolean) => (
    <AktionsMenue
      label={`Aktionen für ${angebot.titel}`}
      aktionen={[
        {
          text: 'Fest zuordnen',
          icon: <IconPinned size={18} />,
          sichtbar: !istFest,
          onClick: () => zuordnen.mutate({ angebot, art: 'fest' }),
        },
        {
          text: 'Ausschließen',
          icon: <IconBan size={18} />,
          color: 'red',
          onClick: () => zuordnen.mutate({ angebot, art: 'ausgeschlossen' }),
        },
      ]}
    />
  );

  return (
    <Stack maw={{ base: 900, md: 'none' }}>
      {zurueck}
      <Title order={2} style={{ overflowWrap: 'anywhere' }}>
        {eintrag.ware.name}
      </Title>

      <AngebotWareEinstellungen eintrag={eintrag} />

      <Title order={3}>Aktuelle Treffer</Title>
      {treffer.isPending ? (
        <Loader m="md" aria-label="Treffer werden geladen" />
      ) : treffer.isError ? (
        <Alert color="red">Die Treffer konnten nicht geladen werden.</Alert>
      ) : treffer.data.length === 0 ? (
        <Text c="dimmed">Aktuell gibt es keine passenden Angebote.</Text>
      ) : (
        <KartenOderTabelle
          ab="md"
          zeilen={treffer.data}
          zeilenKey={(a) => a.id}
          kartenAlsStapel
          minWidth={640}
          karte={(a) => {
            const istFest = fest.has(`${a.markt}:${a.marktArtikelId}`);
            return (
              <Paper withBorder p="sm">
                <Group wrap="nowrap" align="flex-start" gap="sm">
                  <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
                    <AngebotTitel angebot={a} />
                    <Group gap="xs">
                      <Text size="sm" fw={600}>
                        {marktVon(a.markt).label}
                      </Text>
                      <TrefferBadges
                        istFest={istFest}
                        unbekannt={inhaltUnbekannt(eintrag.ware, a)}
                      />
                    </Group>
                    <AngebotPreis
                      angebot={a}
                      gebindePreis={gebindePreis(a, eintrag.ware.standardGebinde)}
                      standardGebinde={eintrag.ware.standardGebinde}
                    />
                  </Stack>
                  {trefferAktionen(a, istFest)}
                </Group>
              </Paper>
            );
          }}
          kopf={
            <Table.Tr>
              <Table.Th>Markt</Table.Th>
              <Table.Th>Angebot</Table.Th>
              <Table.Th>Preis</Table.Th>
              <Table.Th w={1} aria-label="Aktionen" />
            </Table.Tr>
          }
          zeile={(a) => {
            const istFest = fest.has(`${a.markt}:${a.marktArtikelId}`);
            return (
              <Table.Tr>
                <Table.Td>
                  <Stack gap={4} align="flex-start">
                    <Text fw={600}>{marktVon(a.markt).label}</Text>
                    <TrefferBadges istFest={istFest} unbekannt={inhaltUnbekannt(eintrag.ware, a)} />
                  </Stack>
                </Table.Td>
                <Table.Td>
                  <AngebotTitel angebot={a} />
                </Table.Td>
                <Table.Td>
                  <AngebotPreis
                    angebot={a}
                    gebindePreis={gebindePreis(a, eintrag.ware.standardGebinde)}
                    standardGebinde={eintrag.ware.standardGebinde}
                  />
                </Table.Td>
                <Table.Td>{trefferAktionen(a, istFest)}</Table.Td>
              </Table.Tr>
            );
          }}
        />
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
                    style={{ flexShrink: 0 }}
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
    </Stack>
  );
}

function TrefferBadges({ istFest, unbekannt }: Readonly<{ istFest: boolean; unbekannt: boolean }>) {
  return (
    <>
      {istFest && (
        <Badge variant="light" color="green">
          Fest zugeordnet
        </Badge>
      )}
      {unbekannt && (
        <Badge variant="light" color="gray">
          Inhalt unbekannt
        </Badge>
      )}
    </>
  );
}
