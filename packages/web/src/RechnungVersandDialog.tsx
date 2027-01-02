import {
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import type { RechnungDetailDto, RechnungVersandVorbelegungDto } from '@c4/shared';
import { BestaetigenDialog } from './BestaetigenDialog';
import { useGeaendert } from './startwerte';
import { AdressenFeld } from './AdressenFeld';
import { useApi } from './api';
import { finanzenKeys, jsonOderFehler, useRechnungVersandVorbelegung } from './finanzenDaten';
import { ModalFussleiste } from './ModalFussleiste';
import { adressenFehler } from './rechnungVersandLogik';
import { fehlerText } from './warenApi';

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
  onAbbrechen,
  onSendet,
  onGeaendert,
}: Readonly<{
  rechnung: RechnungDetailDto;
  vorbelegung: RechnungVersandVorbelegungDto;
  /** Closes without asking (after sending). */
  onClose: () => void;
  /** Closes, asking first when something was typed. */
  onAbbrechen: () => void;
  onSendet: (sendet: boolean) => void;
  onGeaendert: (geaendert: boolean) => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const [schritt, setSchritt] = useState<'bearbeiten' | 'vorschau'>('bearbeiten');
  const [an, setAn] = useState<string[]>(vorbelegung.an);
  const [cc, setCc] = useState<string[]>([]);
  const [betreff, setBetreff] = useState(vorbelegung.betreff);
  const [text, setText] = useState(vorbelegung.text);
  // Typed addresses that are not an entry yet count as input, too.
  const [anRest, setAnRest] = useState('');
  const [ccRest, setCcRest] = useState('');
  const geaendert = useGeaendert({ an, cc, betreff, text, anRest, ccRest });
  useEffect(() => onGeaendert(geaendert), [geaendert, onGeaendert]);
  // Gone together with the form, so the page no longer warns.
  useEffect(() => () => onGeaendert(false), [onGeaendert]);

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
        <ModalFussleiste>
          {senden.isError && (
            <Alert color="red">{fehlerText(senden.error, 'Das Senden ist fehlgeschlagen.')}</Alert>
          )}
          <Group grow wrap="nowrap">
            <Button
              size="md"
              variant="default"
              disabled={senden.isPending}
              onClick={() => {
                senden.reset();
                setSchritt('bearbeiten');
              }}
            >
              Zurück
            </Button>
            <Button size="md" loading={senden.isPending} onClick={() => senden.mutate()}>
              Senden
            </Button>
          </Group>
        </ModalFussleiste>
      </Stack>
    );
  }

  return (
    <Stack>
      {vorbelegung.emailFehlt && (
        <Alert color="yellow" title="E-Mail-Adresse fehlt">
          Trage die Adresse beim Empfänger nach oder gib sie hier ein.
        </Alert>
      )}
      <Text size="sm" c="dimmed">
        Von: {von}
      </Text>
      <AdressenFeld
        label="An"
        description="Mehrere Adressen mit Komma, Semikolon oder Leerzeichen trennen."
        value={an}
        onChange={setAn}
        onRest={setAnRest}
        fehler={(suche) => (an.length > 0 || suche === '' ? adressenFehler(an, true) : undefined)}
        data-autofocus
      />
      <AdressenFeld
        label="CC (optional)"
        value={cc}
        onChange={setCc}
        onRest={setCcRest}
        fehler={() => ccFehler}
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
      <ModalFussleiste>
        <Group grow wrap="nowrap">
          <Button size="md" variant="default" onClick={onAbbrechen}>
            Abbrechen
          </Button>
          <Button size="md" disabled={!bereit} onClick={() => setSchritt('vorschau')}>
            Vorschau
          </Button>
        </Group>
      </ModalFussleiste>
    </Stack>
  );
}

/** Sends the Rechnung PDF per mail. Mount it only while it is open. */
export function RechnungVersandDialog({
  rechnung,
  onClose,
  onGeaendert,
  seitenwarnungOffen = false,
}: Readonly<{
  rechnung: RechnungDetailDto;
  onClose: () => void;
  /** Tells the page whether there is typed input, for its `useVerwerfenWarnung`. */
  onGeaendert?: (geaendert: boolean) => void;
  /** The page warning lies on top: Escape must only close that one. */
  seitenwarnungOffen?: boolean;
}>) {
  const vorbelegung = useRechnungVersandVorbelegung(rechnung.id);
  const mobil = useMediaQuery('(max-width: 48em)');
  const [sendet, setSendet] = useState(false);
  const [geaendert, setGeaendert] = useState(false);
  const [verwerfenFrage, setVerwerfenFrage] = useState(false);
  const melden = useCallback(
    (wert: boolean) => {
      setGeaendert(wert);
      onGeaendert?.(wert);
    },
    [onGeaendert],
  );
  const schliessen = () => (geaendert ? setVerwerfenFrage(true) : onClose());
  return (
    <>
      <Modal
        opened
        onClose={sendet ? () => undefined : schliessen}
        closeOnEscape={!sendet && !verwerfenFrage && !seitenwarnungOffen}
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
            onAbbrechen={schliessen}
            onSendet={setSendet}
            onGeaendert={melden}
          />
        )}
      </Modal>
      {verwerfenFrage && (
        <BestaetigenDialog
          titel="Eingabe verwerfen?"
          bestaetigenText="Verwerfen"
          onClose={() => setVerwerfenFrage(false)}
          onBestaetigt={async () => onClose()}
        >
          <Text>
            Die Mail ist noch nicht gesendet. Beim Schließen gehen deine Eingaben verloren.
          </Text>
        </BestaetigenDialog>
      )}
    </>
  );
}
