import { Drawer, Loader, Tabs, Text } from '@mantine/core';
import { ThemaKommentare } from '../themen/KommentarListe';
import { ThemaVerlauf } from '../themen/ThemaVerlauf';
import { useThema } from '../themen/themenDaten';

export type ThemenDrawerTab = 'kommentare' | 'notizen';

/**
 * The Themen drawer of an "Eingereichtes Thema" block (editor and document view): the comments of the
 * Thema (writable by every member) and the notes of the earlier protocols, without the current one.
 */
export function ThemenDrawer({
  themaId,
  titel,
  protokollId,
  tab,
  onClose,
}: Readonly<{
  themaId: string;
  titel: string;
  protokollId: string | undefined;
  /** The tab to open; null = drawer closed. */
  tab: ThemenDrawerTab | null;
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
      padding="sm"
    >
      {q.isLoading && <Loader size="sm" />}
      {q.isError && <Text c="red">Das Thema konnte nicht geladen werden.</Text>}
      {q.data && tab && (
        <Tabs defaultValue={tab} keepMounted={false}>
          <Tabs.List grow>
            <Tabs.Tab value="kommentare" style={{ minHeight: 42 }}>
              Kommentare ({q.data.kommentare.length})
            </Tabs.Tab>
            <Tabs.Tab value="notizen" style={{ minHeight: 42 }}>
              Frühere Notizen ({fruehere.length})
            </Tabs.Tab>
          </Tabs.List>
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
