import { Anchor, Button, Group, Paper, Stack, Text, Textarea } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FEEDBACK_TEXT_MAX, type FeedbackEintragDto, type ProtokollMitgliedDto } from '@c4/shared';
import { AktionsMenue } from './AktionsMenue';
import { BestaetigenDialog } from './BestaetigenDialog';
import { formatDatumZeit } from './datum';
import { mitgliedLink, mitgliedName } from './mitglied';
import { StatusName } from './StatusAnzeige';
import { fehlerText } from './warenApi';

export function MitgliedErwaehnung({ m }: Readonly<{ m: ProtokollMitgliedDto | null }>) {
  if (!m) return <Text span>unbekannt</Text>;
  return (
    <Anchor component={Link} to={mitgliedLink(m)} underline="never">
      <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
    </Anchor>
  );
}

/** One entry of the thread: a comment (own ones editable while open) or a close/reopen event. */
export function FeedbackEintrag({
  eintrag,
  speichern,
  loeschen,
}: Readonly<{
  eintrag: FeedbackEintragDto;
  speichern: (text: string) => Promise<void>;
  loeschen: () => Promise<void>;
}>) {
  const [bearbeitet, setBearbeitet] = useState(false);
  const [text, setText] = useState(eintrag.text ?? '');
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [loeschenOffen, setLoeschenOffen] = useState(false);
  const ereignis = eintrag.typ !== 'kommentar';

  const sichern = async () => {
    setLaeuft(true);
    setFehler(null);
    try {
      await speichern(text);
      setBearbeitet(false);
    } catch (e) {
      setFehler(fehlerText(e));
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <Paper withBorder p="sm" bg={ereignis ? 'var(--mantine-color-gray-light)' : undefined}>
      <Stack gap={6}>
        <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
          <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
            <MitgliedErwaehnung m={eintrag.autor} />
            {eintrag.typ === 'abgeschlossen' && ' hat das Feedback abgeschlossen'}
            {eintrag.typ === 'wiedergeoeffnet' && ' hat das Feedback wieder geöffnet'}
            <Text span c="dimmed">
              {' '}
              · {formatDatumZeit(eintrag.erstelltAm, 'kurz')}
              {eintrag.bearbeitetAm && ' · bearbeitet'}
            </Text>
          </Text>
          {!ereignis && (
            <AktionsMenue
              label="Kommentar-Aktionen"
              aktionen={[
                {
                  text: 'Bearbeiten',
                  icon: <IconPencil size={18} />,
                  onClick: () => setBearbeitet(true),
                  sichtbar: eintrag.darfBearbeiten,
                },
                {
                  text: 'Löschen',
                  icon: <IconTrash size={18} />,
                  color: 'red',
                  onClick: () => setLoeschenOffen(true),
                  sichtbar: eintrag.darfBearbeiten,
                },
              ]}
            />
          )}
        </Group>
        {bearbeitet ? (
          <Stack gap="xs">
            <Textarea
              aria-label="Kommentar"
              autosize
              minRows={2}
              maxRows={10}
              maxLength={FEEDBACK_TEXT_MAX}
              value={text}
              onChange={(e) => setText(e.currentTarget.value)}
              error={fehler}
            />
            <Group grow preventGrowOverflow={false}>
              <Button
                variant="default"
                onClick={() => {
                  setBearbeitet(false);
                  setText(eintrag.text ?? '');
                  setFehler(null);
                }}
              >
                Abbrechen
              </Button>
              <Button loading={laeuft} disabled={!text.trim()} onClick={() => void sichern()}>
                Speichern
              </Button>
            </Group>
          </Stack>
        ) : (
          eintrag.text && (
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{eintrag.text}</Text>
          )
        )}
      </Stack>
      {loeschenOffen && (
        <BestaetigenDialog
          titel="Kommentar löschen?"
          bestaetigenText="Löschen"
          onClose={() => setLoeschenOffen(false)}
          onBestaetigt={loeschen}
        >
          <Text>Der Kommentar wird endgültig gelöscht.</Text>
        </BestaetigenDialog>
      )}
    </Paper>
  );
}

/** Close or reopen a Feedback, with an optional comment shown in the thread. */
export function FeedbackStatusDialog({
  abschliessen,
  onClose,
  onBestaetigt,
}: Readonly<{
  abschliessen: boolean;
  onClose: () => void;
  onBestaetigt: (kommentar: string | null) => Promise<void>;
}>) {
  const [kommentar, setKommentar] = useState('');
  return (
    <BestaetigenDialog
      titel={abschliessen ? 'Feedback abschließen?' : 'Feedback wieder öffnen?'}
      bestaetigenText={abschliessen ? 'Abschließen' : 'Wieder öffnen'}
      color={abschliessen ? 'green' : 'blue'}
      onClose={onClose}
      onBestaetigt={() => onBestaetigt(kommentar.trim() || null)}
    >
      <Textarea
        label="Kommentar (optional)"
        autosize
        minRows={2}
        maxRows={8}
        maxLength={FEEDBACK_TEXT_MAX}
        value={kommentar}
        onChange={(e) => setKommentar(e.currentTarget.value)}
        data-autofocus
      />
    </BestaetigenDialog>
  );
}
