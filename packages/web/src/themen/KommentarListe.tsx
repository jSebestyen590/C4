import { Anchor, Button, Group, Paper, Stack, Text, Textarea } from '@mantine/core';
import { IconPencil, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  THEMA_KOMMENTAR_MAX,
  themaKommentarEingabeSchema,
  zeitpunktAnzeigen,
  type ThemaKommentarDto,
} from '@c4/shared';
import { AktionsMenue } from '../AktionsMenue';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';
import { fehlerText } from '../warenApi';
import { useThemaKommentarAktionen } from './themenDaten';

const FEHLER = 'Das hat nicht geklappt. Bitte versuch es noch einmal.';

/** Text field with a button; used for writing and editing a comment. */
function KommentarEingabe({
  startText = '',
  button,
  placeholder,
  onSenden,
  onAbbrechen,
}: Readonly<{
  startText?: string;
  button: string;
  placeholder?: string;
  onSenden: (text: string) => Promise<void>;
  onAbbrechen?: () => void;
}>) {
  const [text, setText] = useState(startText);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const senden = async () => {
    const ergebnis = themaKommentarEingabeSchema.safeParse({ text });
    if (!ergebnis.success) {
      setFehler(ergebnis.error.issues[0]?.message ?? FEHLER);
      return;
    }
    setLaeuft(true);
    setFehler(null);
    try {
      await onSenden(ergebnis.data.text);
      if (!onAbbrechen) setText('');
    } catch (e) {
      setFehler(fehlerText(e));
    } finally {
      setLaeuft(false);
    }
  };
  return (
    <Stack gap="xs">
      <Textarea
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        placeholder={placeholder}
        aria-label={placeholder ?? 'Kommentar'}
        autosize
        minRows={2}
        maxRows={10}
        maxLength={THEMA_KOMMENTAR_MAX}
        error={fehler}
      />
      <Group gap="xs">
        <Button size="md" onClick={senden} loading={laeuft}>
          {button}
        </Button>
        {onAbbrechen && (
          <Button size="md" variant="default" onClick={onAbbrechen} disabled={laeuft}>
            Abbrechen
          </Button>
        )}
      </Group>
    </Stack>
  );
}

function Kommentar({
  kommentar: k,
  onAendern,
  onLoeschen,
}: Readonly<{
  kommentar: ThemaKommentarDto;
  onAendern: (id: string, text: string) => Promise<void>;
  onLoeschen: (id: string) => Promise<void>;
}>) {
  const [bearbeiten, setBearbeiten] = useState(false);
  const [loeschen, setLoeschen] = useState(false);
  return (
    <Paper withBorder p="sm" data-testid="thema-kommentar">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
        <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
          <Text size="sm">
            <Anchor component={Link} to={mitgliedLink(k.verfasstVon)} underline="never">
              <StatusName status={k.verfasstVon.status}>{mitgliedName(k.verfasstVon)}</StatusName>
            </Anchor>
            <Text span c="dimmed">
              {' '}
              · {zeitpunktAnzeigen(k.erstelltAm)}
              {k.geaendertAm && ' · bearbeitet'}
            </Text>
          </Text>
          {!bearbeiten && (
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{k.text}</Text>
          )}
        </Stack>
        {!bearbeiten && (
          <AktionsMenue
            label="Aktionen für den Kommentar"
            aktionen={[
              {
                text: 'Bearbeiten',
                icon: <IconPencil size={18} />,
                onClick: () => setBearbeiten(true),
                sichtbar: k.eigener,
              },
              {
                text: 'Löschen',
                icon: <IconTrash size={18} />,
                color: 'red',
                onClick: () => setLoeschen(true),
                sichtbar: k.loeschbar,
              },
            ]}
          />
        )}
      </Group>
      {bearbeiten && (
        <KommentarEingabe
          startText={k.text}
          button="Speichern"
          onSenden={async (text) => {
            await onAendern(k.id, text);
            setBearbeiten(false);
          }}
          onAbbrechen={() => setBearbeiten(false)}
        />
      )}
      {loeschen && (
        <BestaetigenDialog
          titel="Kommentar löschen"
          bestaetigenText="Löschen"
          onClose={() => setLoeschen(false)}
          onBestaetigt={() => onLoeschen(k.id)}
        >
          <Text>Der Kommentar wird endgültig gelöscht.</Text>
        </BestaetigenDialog>
      )}
    </Paper>
  );
}

/**
 * Comments under an entry: list (author as `StatusName`, time, "bearbeitet"), input at the bottom,
 * own comments editable and deletable via the menu (`loeschbar` also for admins). Generic: the caller
 * does the saving (`ThemaKommentare` wires it to the Thema API).
 */
export function KommentarListe({
  kommentare,
  onKommentieren,
  onAendern,
  onLoeschen,
}: Readonly<{
  kommentare: readonly ThemaKommentarDto[];
  onKommentieren: (text: string) => Promise<void>;
  onAendern: (id: string, text: string) => Promise<void>;
  onLoeschen: (id: string) => Promise<void>;
}>) {
  return (
    <Stack gap="sm">
      {kommentare.length === 0 && <Text c="dimmed">Noch keine Kommentare.</Text>}
      {kommentare.map((k) => (
        <Kommentar key={k.id} kommentar={k} onAendern={onAendern} onLoeschen={onLoeschen} />
      ))}
      <KommentarEingabe
        button="Kommentieren"
        placeholder="Kommentar schreiben"
        onSenden={onKommentieren}
      />
    </Stack>
  );
}

/** `KommentarListe` of a Thema, wired to the API (also used in the Themen drawer of the protocol). */
export function ThemaKommentare({
  themaId,
  kommentare,
}: Readonly<{ themaId: string; kommentare: readonly ThemaKommentarDto[] }>) {
  const aktionen = useThemaKommentarAktionen(themaId);
  return (
    <KommentarListe
      kommentare={kommentare}
      onKommentieren={(text) => aktionen.kommentieren({ text })}
      onAendern={(id, text) => aktionen.aendern(id, { text })}
      onLoeschen={aktionen.loeschen}
    />
  );
}
