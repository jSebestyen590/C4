import {
  Alert,
  Anchor,
  Button,
  Group,
  Image,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPhoto, IconTrash } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  FEEDBACK_ART_LABELS,
  FEEDBACK_ARTEN,
  FEEDBACK_TEXT_MAX,
  FEEDBACK_TITEL_MAX,
  feedbackAnlegenSchema,
  type FeedbackArt,
  type FeedbackDto,
} from '@c4/shared';
import { useApi } from '../api';
import {
  feedbackBildHochladen,
  feedbackInvalidieren,
  feedbackLink,
  useFeedback,
} from '../feedbackDaten';
import { BILD_FEHLER, istBilddatei } from '../bildLogik';
import { useGeaendert } from '../startwerte';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { fehlerText, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** New Feedback (opened from the menu, remembers the page it came from) or edit of an own open one. */
export function FeedbackFormularPage() {
  const { id } = useParams();
  const feedback = useFeedback(id);

  if (id && feedback.isPending) return <Loader m="md" aria-label="Feedback wird geladen" />;
  if (id && feedback.isError) {
    return (
      <Stack>
        <ZurueckLink to="/feedback">Alle Feedbacks</ZurueckLink>
        <Alert color="red">Das Feedback konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  if (id && feedback.data && !feedback.data.darfBearbeiten) {
    return (
      <Stack>
        <ZurueckLink to={feedbackLink(id)}>Zum Feedback</ZurueckLink>
        <Alert color="gray">
          Dieses Feedback kannst du nicht bearbeiten. Nur die Ersteller:in kann es, solange es offen
          ist.
        </Alert>
      </Stack>
    );
  }
  return <FeedbackFormular bearbeiten={id ? feedback.data : undefined} />;
}

function FeedbackFormular({ bearbeiten }: Readonly<{ bearbeiten?: FeedbackDto }>) {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const dateiRef = useRef<HTMLInputElement>(null);
  const [art, setArt] = useState<FeedbackArt>(bearbeiten?.art ?? 'problem');
  const [titel, setTitel] = useState(bearbeiten?.titel ?? '');
  const [text, setText] = useState(bearbeiten?.text ?? '');
  const [datei, setDatei] = useState<File | null>(null);
  const [bildEntfernt, setBildEntfernt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  // A chosen or removed picture counts as input too (a File is not comparable as JSON).
  const textGeaendert = useGeaendert({ art, titel, text });
  const warnung = useVerwerfenWarnung(textGeaendert || datei !== null || bildEntfernt);

  const vorschau = useMemo(() => (datei ? URL.createObjectURL(datei) : null), [datei]);
  useEffect(() => () => (vorschau ? URL.revokeObjectURL(vorschau) : undefined), [vorschau]);

  const bildUrl = vorschau ?? (bildEntfernt ? null : (bearbeiten?.bildUrl ?? null));
  const seite = (location.state as { seite?: unknown } | null)?.seite;

  const dateiGewaehlt = (neu: File | undefined) => {
    if (!neu) return;
    if (!istBilddatei(neu)) return setFehler(BILD_FEHLER.keinBild);
    setFehler(null);
    setDatei(neu);
    setBildEntfernt(false);
  };

  const bildEntfernen = () => {
    setDatei(null);
    setBildEntfernt(true);
    if (dateiRef.current) dateiRef.current.value = '';
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const eingabe = { art, titel, text };
    const pruefung = feedbackAnlegenSchema.safeParse(eingabe);
    if (!pruefung.success)
      return setFehler(pruefung.error.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    setLaeuft(true);
    try {
      const bildKey = datei ? await feedbackBildHochladen(api, datei) : undefined;
      let id = bearbeiten?.id ?? '';
      if (bearbeiten) {
        await pruefen(
          await api.feedback[':id'].$patch({
            param: { id },
            json: { ...pruefung.data, bildKey: bildKey ?? (bildEntfernt ? null : undefined) },
          }),
        );
      } else {
        const res = await api.feedback.$post({
          json: {
            ...pruefung.data,
            seite: typeof seite === 'string' ? seite : null,
            geraet: `${navigator.userAgent} · ${window.innerWidth}×${window.innerHeight}`,
            bildKey,
          },
        });
        await pruefen(res);
        id = ((await res.json()) as { id: string }).id;
      }
      await feedbackInvalidieren(qc);
      warnung.abgeschlossen();
      notifications.show({
        color: 'green',
        message: bearbeiten ? 'Das Feedback wurde gespeichert.' : 'Das Feedback wurde gesendet.',
      });
      void navigate(feedbackLink(id), { replace: true });
    } catch (err) {
      setFehler(fehlerText(err));
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <form onSubmit={(e) => void onSubmit(e)}>
      <Stack maw="40rem">
        {warnung.dialog}
        <Anchor component={Link} to="/feedback" size="sm" display="block" py={{ base: 11, md: 0 }}>
          Alle Feedbacks
        </Anchor>
        <Title order={2}>{bearbeiten ? 'Feedback bearbeiten' : 'Feedback geben'}</Title>
        {!bearbeiten && (
          <Text size="sm" c="dimmed">
            Etwas funktioniert nicht oder du hast eine Idee? Schreib es kurz auf. Die Seite, von der
            du kommst, und dein Gerät werden mitgeschickt.
          </Text>
        )}
        <SegmentedControl
          fullWidth
          size="md"
          aria-label="Art"
          value={art}
          onChange={(wert) => setArt(wert as FeedbackArt)}
          data={FEEDBACK_ARTEN.map((a) => ({ value: a, label: FEEDBACK_ART_LABELS[a] }))}
        />
        <TextInput
          label="Titel"
          required
          maxLength={FEEDBACK_TITEL_MAX}
          value={titel}
          onChange={(e) => setTitel(e.currentTarget.value)}
          data-autofocus
        />
        <Textarea
          label="Beschreibung"
          required
          autosize
          minRows={4}
          maxRows={14}
          maxLength={FEEDBACK_TEXT_MAX}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
        />
        <Stack gap="xs">
          <Text size="sm" fw={500}>
            Screenshot oder Foto (optional)
          </Text>
          <input
            ref={dateiRef}
            type="file"
            accept="image/*"
            hidden
            data-testid="feedback-bild"
            onChange={(e) => dateiGewaehlt(e.currentTarget.files?.[0])}
          />
          {bildUrl && <Image src={bildUrl} alt="Vorschau" mah={240} fit="contain" radius="sm" />}
          <Group gap="xs">
            <Button
              variant="default"
              leftSection={<IconPhoto size={18} />}
              onClick={() => dateiRef.current?.click()}
            >
              {bildUrl ? 'Anderes Bild wählen' : 'Bild wählen'}
            </Button>
            {bildUrl && (
              <Button
                variant="subtle"
                color="red"
                leftSection={<IconTrash size={18} />}
                onClick={bildEntfernen}
              >
                Bild entfernen
              </Button>
            )}
          </Group>
        </Stack>
        {fehler && <Alert color="red">{fehler}</Alert>}
        <Group grow preventGrowOverflow={false}>
          <Button
            variant="default"
            component={Link}
            to={bearbeiten ? feedbackLink(bearbeiten.id) : '/feedback'}
          >
            Abbrechen
          </Button>
          <Button type="submit" loading={laeuft}>
            {bearbeiten ? 'Speichern' : 'Absenden'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
