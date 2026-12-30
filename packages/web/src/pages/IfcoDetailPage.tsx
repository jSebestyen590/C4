import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import {
  IconArchive,
  IconArchiveOff,
  IconEdit,
  IconListDetails,
  IconSwitchHorizontal,
  IconTruckDelivery,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ifcoPlatzText, pfad } from '@c4/shared';
import { AktionsMenue } from '../AktionsMenue';
import { useApi } from '../api';
import { useAuth } from '../auth';
import { IfcoFormular } from '../IfcoFormular';
import { IfcoInhaltModal } from '../IfcoInhaltModal';
import { IfcoUmstellenModal } from '../IfcoUmstellenModal';
import { ifcoPlatzMasse, typAnzeige } from '../ifcoPlatz';
import { anzahlText, ifcoAusleiheText } from '../inventarAnzeige';
import { inventarKeys, useAufraeumen, useAusleihen, useInventar } from '../inventarDaten';
import { IfcoAufraeumen } from '../Aufraeumen';
import { LoeschenDialog } from '../LoeschenDialog';
import { PlatzAusleihHinweise } from '../PlatzAusleihHinweise';
import { fehlerAnzeigen, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** Detail of one IFCO: place (movable) and content. */
export function IfcoDetailPage() {
  const { id = '' } = useParams();
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can } = useAuth();
  const darfVerwalten = can('inventar:verwalten');
  const darfUmraeumen = can('inventar:umraeumen');
  const inv = useInventar({ eigeneFehlermeldung: true });
  const ausleihenDaten = useAusleihen(true);
  const aufraeumen = useAufraeumen();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [umstellen, setUmstellen] = useState(false);
  const [inhalt, setInhalt] = useState(false);
  const [loeschen, setLoeschen] = useState(false);

  const archivieren = async (archiviert: boolean) => {
    await pruefen(
      await api.inventar.ifcos[':id'].archiv.$put({ param: { id }, json: { archiviert } }),
    );
    await qc.invalidateQueries({ queryKey: inventarKeys.alle });
  };
  const archivMutation = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: archivieren,
    onError: (e) => fehlerAnzeigen(e),
  });

  const zurueck = <ZurueckLink to="/inventar?ansicht=ifcos">Alle IFCOs</ZurueckLink>;

  if (inv.laedt) return <Loader m="md" aria-label="IFCO wird geladen" />;
  const ifco = inv.ifcos.find((x) => x.id === id);
  if (inv.fehler || !ifco)
    return (
      <Stack>
        {zurueck}
        <Alert color="red">
          {inv.fehler ? 'Die IFCO konnte nicht geladen werden.' : 'Die IFCO wurde nicht gefunden.'}
        </Alert>
      </Stack>
    );
  const platzMasse = ifco.lagerortId
    ? (() => {
        const ort = inv.lagerorte.find((l) => l.id === ifco.lagerortId);
        return ort ? ifcoPlatzMasse(ort) : null;
      })()
    : null;
  const zeilen = ifco.inhalt
    .map((p) => {
      const g = inv.gegenstaende.find((x) => x.id === p.gegenstandId);
      const platz = g?.plaetze.find((x) => x.ifcoId === ifco.id);
      return {
        ...p,
        name: g?.name ?? 'Unbekannt',
        verliehen: platz?.verliehen ?? 0,
        vorgemerkt: platz?.vorgemerkt ?? 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  return (
    <Stack maw={900}>
      {zurueck}
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap={4}>
        <Stack gap={4} style={{ minWidth: 0 }}>
          <Title order={2} style={{ overflowWrap: 'anywhere' }}>
            {ifco.name}
          </Title>
          <Text size="sm" fw={600}>
            {typAnzeige(ifco.typId, inv.ifcoTypen)}
          </Text>
          {ifco.beschreibung && (
            <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
              {ifco.beschreibung}
            </Text>
          )}
          {(ifco.archiviert || ifco.ausleihe) && (
            <Group gap="xs">
              {ifco.archiviert && (
                <Badge color="gray" variant="light">
                  Archiviert
                </Badge>
              )}
              {ifco.ausleihe && (
                <Badge
                  component={Link}
                  to={`/inventar/ausleihen/${encodeURIComponent(ifco.ausleihe.id)}`}
                  color={ifco.ausleihe.status === 'geplant' ? 'cyan' : 'grape'}
                  variant="light"
                  size="lg"
                  style={{ cursor: 'pointer', maxWidth: '100%', height: 'auto', minHeight: 28 }}
                  styles={{ label: { whiteSpace: 'normal', overflowWrap: 'anywhere', padding: 4 } }}
                >
                  {ifcoAusleiheText(ifco.ausleihe)}
                </Badge>
              )}
            </Group>
          )}
        </Stack>
        <AktionsMenue
          label={`Aktionen für ${ifco.name}`}
          aktionen={[
            {
              text: 'Bearbeiten',
              icon: <IconEdit size={18} />,
              onClick: () => setBearbeiten(true),
              sichtbar: darfVerwalten,
            },
            {
              text: ifco.archiviert ? 'Wiederherstellen' : 'Archivieren',
              icon: ifco.archiviert ? <IconArchiveOff size={18} /> : <IconArchive size={18} />,
              onClick: () => archivMutation.mutate(!ifco.archiviert),
              sichtbar: darfVerwalten,
              trenner: true,
            },
            {
              text: 'Löschen',
              icon: <IconTrash size={18} />,
              color: 'red',
              onClick: () => setLoeschen(true),
              sichtbar: darfVerwalten,
            },
          ]}
        />
      </Group>

      {aufraeumen.aktion && !ifco.archiviert && (
        <IfcoAufraeumen ifcoId={ifco.id} f={aufraeumen.fertig.get(ifco.id)} />
      )}

      <Title order={3}>Platz</Title>
      <Paper withBorder p="sm">
        {ifco.lagerortId ? (
          <Stack gap={2}>
            <Text style={{ overflowWrap: 'anywhere' }}>{pfad(inv.lagerorte, ifco.lagerortId)}</Text>
            {platzMasse && (
              <Text size="sm" c="dimmed">
                IFCO-Lagerplatz · {ifcoPlatzText(platzMasse)}
              </Text>
            )}
          </Stack>
        ) : (
          <Text c="orange">Ohne Platz</Text>
        )}
      </Paper>
      {darfUmraeumen && (
        <Button
          size="lg"
          mih={48}
          variant="light"
          leftSection={<IconSwitchHorizontal size={20} />}
          disabled={ifco.archiviert}
          onClick={() => setUmstellen(true)}
        >
          Umstellen
        </Button>
      )}

      <Title order={3}>Inhalt</Title>
      {zeilen.length === 0 && <Text c="dimmed">Die IFCO ist leer.</Text>}
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {zeilen.map((z) => (
          <Paper key={z.gegenstandId} withBorder p="sm">
            <Group justify="space-between" wrap="nowrap" gap="xs" align="flex-start">
              <Anchor
                component={Link}
                to={`/inventar/gegenstaende/${encodeURIComponent(z.gegenstandId)}`}
                py={{ base: 9, md: 0 }}
                style={{ overflowWrap: 'anywhere', minWidth: 0 }}
              >
                {z.name}
              </Anchor>
              {anzahlText(z.anzahl) && (
                <Text fw={600} style={{ flex: 'none' }}>
                  {anzahlText(z.anzahl)}
                </Text>
              )}
            </Group>
            <PlatzAusleihHinweise
              ausleihen={ausleihenDaten.ausleihen}
              gegenstandId={z.gegenstandId}
              ziel={{ lagerortId: null, ifcoId: ifco.id }}
              einzeln={inv.gegenstaende.find((x) => x.id === z.gegenstandId)?.anzahl === 1}
            />
          </Paper>
        ))}
      </SimpleGrid>
      {darfUmraeumen && (
        <Button
          size="lg"
          mih={48}
          leftSection={<IconListDetails size={20} />}
          disabled={ifco.archiviert}
          onClick={() => setInhalt(true)}
        >
          Inhalt bearbeiten
        </Button>
      )}
      {darfUmraeumen && !ifco.archiviert && (
        <Button
          component={Link}
          to={`/inventar/ausleihen/neu?ifco=${encodeURIComponent(ifco.id)}`}
          size="lg"
          mih={48}
          variant="light"
          leftSection={<IconTruckDelivery size={20} />}
          disabled={zeilen.every((z) => z.anzahl - z.verliehen - z.vorgemerkt <= 0)}
        >
          Ganze IFCO verleihen
        </Button>
      )}

      {bearbeiten && (
        <IfcoFormular
          ifco={ifco}
          lagerorte={inv.lagerorte}
          ifcos={inv.ifcos}
          typen={inv.ifcoTypen}
          onClose={() => setBearbeiten(false)}
        />
      )}
      {umstellen && (
        <IfcoUmstellenModal
          ifco={ifco}
          lagerorte={inv.lagerorte}
          ifcos={inv.ifcos}
          typen={inv.ifcoTypen}
          onClose={() => setUmstellen(false)}
        />
      )}
      {inhalt && (
        <IfcoInhaltModal
          ifco={ifco}
          gegenstaende={inv.gegenstaende}
          kategorien={inv.kategorien}
          lagerorte={inv.lagerorte}
          ifcos={inv.ifcos}
          onClose={() => setInhalt(false)}
        />
      )}
      {loeschen && (
        <LoeschenDialog
          titel="IFCO löschen"
          name={ifco.name}
          onClose={() => setLoeschen(false)}
          loeschen={async () => {
            await pruefen(await api.inventar.ifcos[':id'].$delete({ param: { id } }));
            await qc.invalidateQueries({ queryKey: inventarKeys.alle });
            navigate('/inventar?ansicht=ifcos');
          }}
          archivieren={() => archivieren(true)}
        />
      )}
    </Stack>
  );
}
