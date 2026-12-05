import { Button, Drawer, Loader, Stack, Tabs, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { zeitpunktAnzeigen } from '@c4/shared';
import { MitgliedName } from '../themen/ThemaAnzeige';
import { ThemaKommentare } from '../themen/KommentarListe';
import { ThemaVerlauf } from '../themen/ThemaVerlauf';
import { useThema } from '../themen/themenDaten';

export type ThemenDrawerTab = 'beschreibung' | 'kommentare' | 'notizen';

/**
 * The Themen drawer (Thema block in the editor and document view, list "Offene Themen"): description with
 * submitter, the comments of the Thema (writable by every member) and the notes of the earlier protocols,
 * without the current one. With `onEinfuegen` a button adds the Thema to the protocol.
 */
export function ThemenDrawer({
  themaId,
  titel,
  protokollId,
  tab,
  onEinfuegen,
  onClose,
}: Readonly<{
  themaId: string;
  titel: string;
  protokollId: string | undefined;
  /** The tab to open; null = drawer closed. */
  tab: ThemenDrawerTab | null;
  /** Shows the button "An aktueller Position einfügen" (list "Offene Themen"). */
  onEinfuegen?: () => void;
  onClose: () => void;
}>) {
  const offen = tab !== null;
  const q = useThema(offen ? themaId : undefined);
  const fruehere = q.data?.verlauf.filter((e) => e.protokollId !== protokollId) ?? [];
  return (
    <Drawer
      opened={offen}
      onClose={onClose}
      position="right"
      size="min(52rem, 100%)"
      title={titel || 'Thema'}
      zIndex={300}
      // Inserting puts the cursor into the new block: the focus must not jump back to the list.
      returnFocus={!onEinfuegen}
      padding="sm"
    >
      {q.isLoading && <Loader size="sm" />}
      {q.isError && <Text c="red">Das Thema konnte nicht geladen werden.</Text>}
      {q.data && tab && (
        <Tabs defaultValue={tab} keepMounted={false}>
          <Tabs.List grow>
            <Tabs.Tab value="beschreibung" style={{ minHeight: 42 }}>
              Beschreibung
            </Tabs.Tab>
            <Tabs.Tab value="kommentare" style={{ minHeight: 42 }}>
              Kommentare ({q.data.kommentare.length})
            </Tabs.Tab>
            <Tabs.Tab value="notizen" style={{ minHeight: 42 }}>
              Frühere Notizen ({fruehere.length})
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="beschreibung" pt="sm">
            <Stack gap="sm">
              {q.data.beschreibung ? (
                <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {q.data.beschreibung}
                </Text>
              ) : (
                <Text c="dimmed">Keine Beschreibung.</Text>
              )}
              <Text size="sm" c="dimmed" component="div">
                Eingereicht von <MitgliedName m={q.data.erstelltVon} /> am{' '}
                {zeitpunktAnzeigen(q.data.erstelltAm)}
              </Text>
              {onEinfuegen && (
                <Button size="md" leftSection={<IconPlus size={18} />} onClick={onEinfuegen}>
                  An aktueller Position einfügen
                </Button>
              )}
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="kommentare" pt="sm">
            <ThemaKommentare themaId={themaId} kommentare={q.data.kommentare} />
          </Tabs.Panel>
          <Tabs.Panel value="notizen" pt="sm">
            <ThemaVerlauf verlauf={q.data.verlauf} ohneProtokollId={protokollId} />
          </Tabs.Panel>
        </Tabs>
      )}
    </Drawer>
  );
}
