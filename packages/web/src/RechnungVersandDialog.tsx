import {
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  TagsInput,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { RechnungDetailDto, RechnungVersandVorbelegungDto } from '@c4/shared';
import { useApi } from './api';
import { finanzenKeys, jsonOderFehler, useRechnungVersandVorbelegung } from './finanzenDaten';
import { adressenFehler, adressenTrennen } from './rechnungVersandLogik';
import { fehlerText } from './warenApi';

const TRENNER = [',', ';', ' '];

/** Test environment notice: the mail goes to a fixed address instead of the recipients. */
function UmleitungHinweis({ umleitungAn }: Readonly<{ umleitungAn: string | null }>) {
  if (!umleitungAn) return null;
  return (
    <Alert color="yellow">
      Testumgebung: Die Mail geht nicht an die Empfänger:innen, sondern an {umleitungAn}.
    </Alert>
  );
}

function ZeileWert({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text style={{ overflowWrap: 'anywhere' }}>{children}</Text>
    </div>
  );
}

function absenderText(v: RechnungVersandVorbelegungDto): string {
  return v.absender ? `${v.absender.name} <${v.absender.adresse}>` : '';
}

/** Two steps: edit the mail (To, CC, subject, text; the PDF is attached), then preview and send. */
function Formular({
  rechnung,
  vorbelegung,
  onClose,
  onSendet,
}: Readonly<{
  rechnung: RechnungDetailDto;
  vorbelegung: RechnungVersandVorbelegungDto;
  onClose: () => void;
  onSendet: (sendet: boolean) => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const [schritt, setSchritt] = useState<'bearbeiten' | 'vorschau'>('bearbeiten');
  const [an, setAn] = useState<string[]>(vorbelegung.an);
  const [cc, setCc] = useState<string[]>([]);
  const [betreff, setBetreff] = useState(vorbelegung.betreff);
  const [text, setText] = useState(vorbelegung.text);
  const [anSuche, setAnSuche] = useState('');
  const [ccSuche, setCcSuche] = useState('');

  const anFehler = adressenFehler(an, true);
  const ccFehler = adressenFehler(cc, false);
  const betreffFehlt = betreff.trim() === '';
  const textFehlt = text.trim() === '';
  const bereit = !anFehler && !ccFehler && !betreffFehlt && !textFehlt;

  const senden = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () =>
      jsonOderFehler<{ id: string }>(
        await api.finanzen.rechnungen[':id'].versand.$post({
          param: { id: rechnung.id },
          json: { an, cc, betreff: betreff.trim(), text: text.trim() },
        }),
      ),
    onSuccess: () => {
      notifications.show({ color: 'green', message: 'Rechnung gesendet' });
      void qc.invalidateQueries({ queryKey: finanzenKeys.rechnung(rechnung.id) });
      onClose();
    },
    // A failed send is logged too, so the detail shows the entry.
    onError: () => void qc.invalidateQueries({ queryKey: finanzenKeys.rechnung(rechnung.id) }),
  });

  const sendetGerade = senden.isPending;
  useEffect(() => onSendet(sendetGerade), [sendetGerade, onSendet]);

  if (!vorbelegung.eingerichtet) {
    return (
      <Stack>
        <Alert color="red">Die Rechnungs-Mail ist nicht eingerichtet.</Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Schließen
          </Button>
        </Group>
      </Stack>
    );
  }

  const von = absenderText(vorbelegung);

  if (schritt === 'vorschau') {
    return (
      <Stack>
        <UmleitungHinweis umleitungAn={vorbelegung.umleitungAn} />
        <ZeileWert label="Von">{von}</ZeileWert>
        <ZeileWert label="An">{an.join(', ')}</ZeileWert>
        {cc.length > 0 && <ZeileWert label="CC">{cc.join(', ')}</ZeileWert>}
        <ZeileWert label="Betreff">{betreff.trim()}</ZeileWert>
        <div>
          <Text size="sm" c="dimmed">
            Nachricht
          </Text>
          <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text.trim()}</Text>
        </div>
        <ZeileWert label="Anhang">{vorbelegung.anhangName}</ZeileWert>
        {senden.isError && (
          <Alert color="red">{fehlerText(senden.error, 'Das Senden ist fehlgeschlagen.')}</Alert>
        )}
        <Group justify="flex-end">
          <Button
            variant="default"
            disabled={senden.isPending}
            onClick={() => {
              senden.reset();
              setSchritt('bearbeiten');
            }}
          >
            Zurück
          </Button>
          <Button loading={senden.isPending} onClick={() => senden.mutate()}>
            Senden
          </Button>
        </Group>
      </Stack>
    );
  }

  return (
    <Stack>
      <UmleitungHinweis umleitungAn={vorbelegung.umleitungAn} />
      {vorbelegung.emailFehlt && (
        <Alert color="yellow" title="E-Mail-Adresse fehlt">
          Trage die Adresse beim Empfänger nach oder gib sie hier ein.
        </Alert>
      )}
      <Text size="sm" c="dimmed">
        Von: {von}
      </Text>
      <TagsInput
        label="An"
        description="Mehrere Adressen mit Komma, Semikolon oder Leerzeichen trennen."
        value={an}
        onChange={(w) => setAn(w.flatMap((e) => adressenTrennen(e)))}
        searchValue={anSuche}
        onSearchChange={setAnSuche}
        splitChars={TRENNER}
        acceptValueOnBlur
        inputMode="email"
        error={an.length > 0 || anSuche === '' ? adressenFehler(an, true) : undefined}
        data-autofocus
      />
      <TagsInput
        label="CC (optional)"
        value={cc}
        onChange={(w) => setCc(w.flatMap((e) => adressenTrennen(e)))}
        searchValue={ccSuche}
        onSearchChange={setCcSuche}
        splitChars={TRENNER}
        acceptValueOnBlur
        inputMode="email"
        error={ccFehler ?? undefined}
      />
      <TextInput
        label="Betreff"
        value={betreff}
        maxLength={200}
        onChange={(e) => setBetreff(e.currentTarget.value)}
        error={betreffFehlt ? 'Bitte gib einen Betreff an.' : undefined}
      />
      <Textarea
        label="Nachricht"
        autosize
        minRows={8}
        maxLength={10000}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        error={textFehlt ? 'Bitte gib eine Nachricht an.' : undefined}
      />
      <Text size="sm">
        <Text span c="dimmed">
          Anhang:{' '}
        </Text>
        {vorbelegung.anhangName}
      </Text>
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!bereit} onClick={() => setSchritt('vorschau')}>
          Vorschau
        </Button>
      </Group>
    </Stack>
  );
}

/** Sends the Rechnung PDF per mail. Mount it only while it is open. */
export function RechnungVersandDialog({
  rechnung,
  onClose,
}: Readonly<{ rechnung: RechnungDetailDto; onClose: () => void }>) {
  const vorbelegung = useRechnungVersandVorbelegung(rechnung.id);
  const mobil = useMediaQuery('(max-width: 48em)');
  const [sendet, setSendet] = useState(false);
  return (
    <Modal
      opened
      onClose={sendet ? () => undefined : onClose}
      closeOnEscape={!sendet}
      closeOnClickOutside={!sendet}
      withCloseButton={!sendet}
      title={`Rechnung ${rechnung.nummer} per Mail senden`}
      size="lg"
      fullScreen={mobil}
    >
      {vorbelegung.isPending ? (
        <Loader aria-label="Wird geladen" />
      ) : vorbelegung.isError ? (
        <Alert color="red">
          {fehlerText(vorbelegung.error, 'Die Vorbelegung konnte nicht geladen werden.')}
        </Alert>
      ) : (
        <Formular
          rechnung={rechnung}
          vorbelegung={vorbelegung.data}
          onClose={onClose}
          onSendet={setSendet}
        />
      )}
    </Modal>
  );
}
