import { Anchor, Badge, Button, Checkbox, Group, Stack, Text } from '@mantine/core';
import { IconHistory, IconMessage } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { BausteinSitzungsthemaDaten, ThemaListeDto } from '@c4/shared';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { useMitgliederListe } from '../organisator';
import { StatusName } from '../StatusAnzeige';
import { useThemenAlle } from '../themen/themenDaten';
import type { FormularProps } from './BausteinFormulare';
import { useProtokollKontext } from './kontext';
import { ThemenDrawer, type ThemenDrawerTab } from './ThemenDrawer';

/** The current Thema of a block: undefined while loading, null = deleted (or not visible). */
export function useSitzungsthema(themaId: string): ThemaListeDto | null | undefined {
  const alle = useThemenAlle();
  return alle === undefined ? undefined : (alle.find((t) => t.id === themaId) ?? null);
}

/** Buttons "Kommentare (n)" / "Frühere Notizen" that open the Themen drawer (not part of the PDF). */
export function ThemaKnoepfe({
  themaId,
  titel,
  protokollId,
}: Readonly<{ themaId: string; titel: string; protokollId: string | undefined }>) {
  const thema = useSitzungsthema(themaId);
  const [tab, setTab] = useState<ThemenDrawerTab | null>(null);
  // Deleted Themen have nothing to show.
  if (thema === null) return null;
  return (
    <Group gap="xs" className="protokoll-nicht-drucken" data-druck="aus">
      <Button
        variant="light"
        size="md"
        leftSection={<IconMessage size={18} />}
        onClick={() => setTab('kommentare')}
      >
        {thema ? `Kommentare (${thema.kommentarAnzahl})` : 'Kommentare'}
      </Button>
      <Button
        variant="light"
        size="md"
        leftSection={<IconHistory size={18} />}
        onClick={() => setTab('notizen')}
      >
        Frühere Notizen
      </Button>
      <ThemenDrawer
        themaId={themaId}
        titel={thema?.titel ?? titel}
        protokollId={protokollId}
        tab={tab}
        onClose={() => setTab(null)}
      />
    </Group>
  );
}

/** Title of a submitted Thema (header of the card): display only, it is edited at the Thema. */
export function SitzungsthemaKopfFeld({
  daten,
}: Readonly<FormularProps<BausteinSitzungsthemaDaten>>) {
  return (
    <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
      {daten.titel || 'Thema ohne Titel'}
    </Text>
  );
}

function Einreicher({
  sub,
  thema,
}: Readonly<{ sub: string; thema: ThemaListeDto | null | undefined }>) {
  const liste = useMitgliederListe().data;
  const m = thema?.erstelltVon ?? liste?.find((x) => x.sub === sub);
  if (!m) return null;
  return (
    <Anchor component={Link} to={mitgliedLink(m)} underline="never">
      <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
    </Anchor>
  );
}

/**
 * The body of an "Eingereichtes Thema" card: description and submitter (display only), the checkbox
 * "Im Protokoll abschließen" and the buttons of the Themen drawer.
 */
export function SitzungsthemaFormular({
  daten,
  aendern,
  editierbar,
}: Readonly<FormularProps<BausteinSitzungsthemaDaten>>) {
  const { protokollId } = useProtokollKontext();
  const thema = useSitzungsthema(daten.themaId);
  const ausserhalbGeschlossen =
    thema?.status === 'geschlossen' &&
    (thema.geschlossenDurch === null || thema.geschlossenDurch.protokollId !== protokollId);
  return (
    <Stack gap="xs">
      {(thema === null || ausserhalbGeschlossen) && (
        <Group gap="xs">
          {thema === null && (
            <Badge color="red" variant="light">
              Thema gelöscht
            </Badge>
          )}
          {ausserhalbGeschlossen && (
            <Badge color="green" variant="light">
              Bereits geschlossen
            </Badge>
          )}
        </Group>
      )}
      {daten.beschreibung && (
        <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {daten.beschreibung}
        </Text>
      )}
      <Text size="sm" c="dimmed">
        Eingereicht von <Einreicher sub={daten.eingereichtVon} thema={thema} />
      </Text>
      <Checkbox
        size="md"
        label="Im Protokoll abschließen"
        checked={daten.erledigt}
        disabled={!editierbar || thema === null}
        onChange={(e) => {
          const erledigt = e.currentTarget.checked;
          aendern((d) => ({ ...d, erledigt }));
        }}
      />
      <ThemaKnoepfe themaId={daten.themaId} titel={daten.titel} protokollId={protokollId} />
    </Stack>
  );
}
