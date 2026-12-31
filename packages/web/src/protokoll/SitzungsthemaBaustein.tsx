import { Badge, Button, Checkbox, Group, Stack, Text } from '@mantine/core';
import { IconHistory, IconMessage } from '@tabler/icons-react';
import { useMediaQuery } from '@mantine/hooks';
import { useState } from 'react';
import type { BausteinSitzungsthemaDaten, ThemaListeDto } from '@c4/shared';
import { mitgliedName } from '../mitglied';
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

/** Both buttons stay in one row even in a narrow card: single-line labels, no icons on a phone. */
const KNOPF_STILE = {
  label: { whiteSpace: 'nowrap', fontSize: 14 },
  section: { marginInlineEnd: 6 },
} as const;

/** Buttons "Kommentare (n)" / "Frühere Notizen" that open the Themen drawer (not part of the PDF). */
export function ThemaKnoepfe({
  themaId,
  titel,
  protokollId,
}: Readonly<{ themaId: string; titel: string; protokollId: string | undefined }>) {
  const thema = useSitzungsthema(themaId);
  const [tab, setTab] = useState<ThemenDrawerTab | null>(null);
  // Icons only from `sm`: on a phone the labels need the room to stay on one line.
  const breit = useMediaQuery('(min-width: 48em)', false);
  // Deleted Themen have nothing to show.
  if (thema === null) return null;
  return (
    <Group gap="xs" wrap="nowrap" className="protokoll-nicht-drucken" data-druck="aus">
      <Button
        variant="light"
        size="md"
        flex="1 1 0"
        miw={0}
        px="xs"
        py={6}
        h="auto"
        mih={42}
        leftSection={breit ? <IconMessage size={16} /> : undefined}
        onClick={() => setTab('kommentare')}
        styles={KNOPF_STILE}
      >
        {thema ? `Kommentare (${thema.kommentarAnzahl})` : 'Kommentare'}
      </Button>
      <Button
        variant="light"
        size="md"
        flex="1 1 0"
        miw={0}
        px="xs"
        py={6}
        h="auto"
        mih={42}
        leftSection={breit ? <IconHistory size={16} /> : undefined}
        onClick={() => setTab('notizen')}
        styles={KNOPF_STILE}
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
  return <StatusName status={m.status}>{mitgliedName(m)}</StatusName>;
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
              Bereits abgeschlossen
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
