import { Alert, Button, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconLock, IconLockOpen, IconPencil, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { zeitpunktAnzeigen } from '@c4/shared';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { GeschlossenText, MitgliedName, ThemaStatusBadge } from '../themen/ThemaAnzeige';
import { ThemaKommentare } from '../themen/KommentarListe';
import { ThemaVerlauf } from '../themen/ThemaVerlauf';
import { useThema, useThemaAktion } from '../themen/themenDaten';
import { fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** A Thema: head with actions, "In Protokollen" (notes of the protocols) and the comments. */
export function ThemaDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const thema = useThema(id);
  const aktion = useThemaAktion(id);
  const [loeschen, setLoeschen] = useState(false);
  const zurueck = <ZurueckLink to="/themen">Alle Themen</ZurueckLink>;

  if (thema.isPending) return <Loader m="md" aria-label="Thema wird geladen" />;
  if (thema.isError || !thema.data) {
    return (
      <Stack>
        {zurueck}
        <Alert color="red">Das Thema konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  const t = thema.data;
  const statusFehler = aktion.schliessen.error ?? aktion.oeffnen.error;

  return (
    <Stack maw={{ base: '100%', md: 720 }}>
      {zurueck}
      <Stack gap="xs">
        <Title order={2} style={{ overflowWrap: 'anywhere' }}>
          {t.titel}
        </Title>
        <Group gap="xs">
          <ThemaStatusBadge status={t.status} />
        </Group>
        <Text size="sm" component="div">
          Eingereicht von <MitgliedName m={t.erstelltVon} /> am {zeitpunktAnzeigen(t.erstelltAm)}
        </Text>
        <GeschlossenText thema={t} mitMitglied link />
        {t.beschreibung && (
          <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t.beschreibung}</Text>
        )}
      </Stack>

      {(t.kannBearbeiten || t.kannStatusAendern || t.kannLoeschen) && (
        <Group gap="xs">
          {t.kannBearbeiten && (
            <Button
              size="md"
              variant="default"
              leftSection={<IconPencil size={18} />}
              onClick={() => navigate(`/themen/${encodeURIComponent(t.id)}/bearbeiten`)}
            >
              Bearbeiten
            </Button>
          )}
          {t.kannStatusAendern &&
            (t.status === 'offen' ? (
              <Button
                size="md"
                variant="default"
                leftSection={<IconLock size={18} />}
                loading={aktion.schliessen.isPending}
                onClick={() => aktion.schliessen.mutate()}
              >
                Abschließen
              </Button>
            ) : (
              <Button
                size="md"
                variant="default"
                leftSection={<IconLockOpen size={18} />}
                loading={aktion.oeffnen.isPending}
                onClick={() => aktion.oeffnen.mutate()}
              >
                Wieder öffnen
              </Button>
            ))}
          {t.kannLoeschen && (
            <Button
              size="md"
              variant="default"
              color="red"
              leftSection={<IconTrash size={18} />}
              onClick={() => setLoeschen(true)}
            >
              Löschen
            </Button>
          )}
        </Group>
      )}
      {statusFehler && <Alert color="red">{fehlerText(statusFehler)}</Alert>}

      <Title order={3}>In Protokollen</Title>
      <ThemaVerlauf verlauf={t.verlauf} />

      <Title order={3}>Kommentare</Title>
      <ThemaKommentare themaId={t.id} kommentare={t.kommentare} />

      {loeschen && (
        <BestaetigenDialog
          titel="Thema löschen"
          bestaetigenText="Löschen"
          onClose={() => setLoeschen(false)}
          onBestaetigt={async () => {
            await aktion.loeschen();
            notifications.show({ color: 'green', message: 'Das Thema wurde gelöscht.' });
            navigate('/themen', { replace: true });
          }}
        >
          <Text>
            „{t.titel}“ wird samt Kommentaren endgültig gelöscht. Das lässt sich nicht rückgängig
            machen.
          </Text>
        </BestaetigenDialog>
      )}
    </Stack>
  );
}
