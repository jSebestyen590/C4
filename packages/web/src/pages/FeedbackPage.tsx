import {
  Alert,
  Anchor,
  Box,
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  Textarea,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconPencil, IconRestore, IconTrash } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FEEDBACK_TEXT_MAX, type FeedbackDto } from '@c4/shared';
import { useApi } from '../api';
import { AktionsMenue } from '../AktionsMenue';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { formatDatumZeit } from '../datum';
import { FeedbackArtBadge, FeedbackStatusBadge } from '../FeedbackAnzeige';
import { feedbackInvalidieren, feedbackKeys, useFeedback } from '../feedbackDaten';
import { FeedbackEintrag, FeedbackStatusDialog, MitgliedErwaehnung } from '../FeedbackVerlauf';
import { fehlerText, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

type Dialog = 'abschliessen' | 'oeffnen' | 'loeschen' | null;

/** One Feedback: text, image, thread of comments and status events, actions. */
export function FeedbackPage() {
  const { id } = useParams();
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const feedback = useFeedback(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [bildGross, setBildGross] = useState(false);
  const [kommentar, setKommentar] = useState('');
  const [kommentarFehler, setKommentarFehler] = useState<string | null>(null);
  const [sendet, setSendet] = useState(false);

  if (feedback.isPending) return <Loader m="md" aria-label="Feedback wird geladen" />;
  if (feedback.isError) {
    return (
      <Stack>
        <ZurueckLink to="/feedback">Alle Feedbacks</ZurueckLink>
        <Alert color="red">Das Feedback konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  const f = feedback.data;
  const offen = f.status === 'offen';

  /** Every mutation of the thread returns the whole Feedback. */
  const uebernehmen = async (res: Response & { json: () => Promise<unknown> }) => {
    await pruefen(res);
    qc.setQueryData(feedbackKeys.detail(f.id), (await res.json()) as FeedbackDto);
    await feedbackInvalidieren(qc);
  };

  const kommentieren = async () => {
    setSendet(true);
    setKommentarFehler(null);
    try {
      await uebernehmen(
        await api.feedback[':id'].kommentare.$post({
          param: { id: f.id },
          json: { text: kommentar },
        }),
      );
      setKommentar('');
    } catch (e) {
      setKommentarFehler(fehlerText(e));
    } finally {
      setSendet(false);
    }
  };

  const statusSetzen = async (status: 'offen' | 'abgeschlossen', kommentarText: string | null) =>
    uebernehmen(
      await api.feedback[':id'].status.$post({
        param: { id: f.id },
        json: { status, kommentar: kommentarText },
      }),
    );

  return (
    <Stack maw="50rem">
      <ZurueckLink to="/feedback">Alle Feedbacks</ZurueckLink>
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Title order={2} style={{ overflowWrap: 'anywhere' }}>
          {f.titel}
        </Title>
        <AktionsMenue
          label="Feedback-Aktionen"
          aktionen={[
            {
              text: 'Abschließen',
              icon: <IconCheck size={18} />,
              onClick: () => setDialog('abschliessen'),
              sichtbar: f.darfVerwalten && offen,
            },
            {
              text: 'Wieder öffnen',
              icon: <IconRestore size={18} />,
              onClick: () => setDialog('oeffnen'),
              sichtbar: f.darfVerwalten && !offen,
            },
            {
              text: 'Bearbeiten',
              icon: <IconPencil size={18} />,
              onClick: () => void navigate(`/feedback/${encodeURIComponent(f.id)}/bearbeiten`),
              sichtbar: f.darfBearbeiten,
              trenner: f.darfVerwalten,
            },
            {
              text: 'Löschen',
              icon: <IconTrash size={18} />,
              color: 'red',
              onClick: () => setDialog('loeschen'),
              sichtbar: f.darfBearbeiten,
            },
          ]}
        />
      </Group>
      <Group gap="xs">
        <FeedbackArtBadge art={f.art} />
        <FeedbackStatusBadge status={f.status} />
      </Group>
      <Text size="sm">
        <MitgliedErwaehnung m={f.ersteller} />
        <Text span c="dimmed">
          {' '}
          · {formatDatumZeit(f.erstelltAm, 'kurz')}
          {f.bearbeitetAm && ' · bearbeitet'}
        </Text>
      </Text>
      {f.status === 'abgeschlossen' && f.abgeschlossenVon && f.abgeschlossenAm && (
        <Text size="sm" c="dimmed">
          Abgeschlossen von <MitgliedErwaehnung m={f.abgeschlossenVon} /> am{' '}
          {formatDatumZeit(f.abgeschlossenAm, 'kurz')}
        </Text>
      )}
      {f.seite && (
        <Text size="sm">
          Seite:{' '}
          <Anchor component={Link} to={f.seite} style={{ overflowWrap: 'anywhere' }}>
            {f.seite}
          </Anchor>
        </Text>
      )}
      <Paper withBorder p="md">
        <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{f.text}</Text>
      </Paper>
      {f.bildUrl && (
        <>
          <UnstyledButton onClick={() => setBildGross(true)} aria-label="Bild groß anzeigen">
            <Box
              component="img"
              src={f.bildUrl}
              alt="Bild zum Feedback"
              maw="100%"
              mah={320}
              style={{
                display: 'block',
                borderRadius: 4,
                border: '1px solid var(--mantine-color-default-border)',
              }}
            />
          </UnstyledButton>
          <Modal opened={bildGross} onClose={() => setBildGross(false)} size="xl" title="Bild">
            <Box component="img" src={f.bildUrl} alt="Bild zum Feedback" w="100%" />
          </Modal>
        </>
      )}
      {f.geraet && (
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          Gerät: {f.geraet}
        </Text>
      )}

      <Title order={3}>Verlauf</Title>
      {f.eintraege.length === 0 && <Text c="dimmed">Noch keine Kommentare.</Text>}
      {f.eintraege.map((e) => (
        <FeedbackEintrag
          key={e.id}
          eintrag={e}
          speichern={async (text) =>
            uebernehmen(
              await api.feedback[':id'].kommentare[':eintragId'].$patch({
                param: { id: f.id, eintragId: e.id },
                json: { text },
              }),
            )
          }
          loeschen={async () =>
            uebernehmen(
              await api.feedback[':id'].kommentare[':eintragId'].$delete({
                param: { id: f.id, eintragId: e.id },
              }),
            )
          }
        />
      ))}
      {offen ? (
        <Stack gap="xs">
          <Textarea
            label="Kommentar schreiben"
            autosize
            minRows={2}
            maxRows={10}
            maxLength={FEEDBACK_TEXT_MAX}
            value={kommentar}
            onChange={(e) => setKommentar(e.currentTarget.value)}
            error={kommentarFehler}
          />
          <Button loading={sendet} disabled={!kommentar.trim()} onClick={() => void kommentieren()}>
            Kommentieren
          </Button>
        </Stack>
      ) : (
        <Text size="sm" c="dimmed">
          Das Feedback ist abgeschlossen. Zum Kommentieren muss es wieder geöffnet werden.
        </Text>
      )}

      {dialog === 'abschliessen' && (
        <FeedbackStatusDialog
          abschliessen
          onClose={() => setDialog(null)}
          onBestaetigt={(k) => statusSetzen('abgeschlossen', k)}
        />
      )}
      {dialog === 'oeffnen' && (
        <FeedbackStatusDialog
          abschliessen={false}
          onClose={() => setDialog(null)}
          onBestaetigt={(k) => statusSetzen('offen', k)}
        />
      )}
      {dialog === 'loeschen' && (
        <BestaetigenDialog
          titel="Feedback löschen?"
          bestaetigenText="Löschen"
          onClose={() => setDialog(null)}
          onBestaetigt={async () => {
            await pruefen(await api.feedback[':id'].$delete({ param: { id: f.id } }));
            notifications.show({ color: 'green', message: 'Das Feedback wurde gelöscht.' });
            void navigate('/feedback', { replace: true });
            qc.removeQueries({ queryKey: feedbackKeys.detail(f.id) });
            await feedbackInvalidieren(qc);
          }}
        >
          <Text>Das Feedback wird samt Kommentaren und Bild endgültig gelöscht.</Text>
        </BestaetigenDialog>
      )}
    </Stack>
  );
}
