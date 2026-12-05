import { Alert, Badge, Button, Group, Loader, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import type { ThemaListeDto } from '@c4/shared';
import { NeuerTabLink } from '../NeuerTabLink';
import { useThemenListe } from '../themen/themenDaten';
import { ThemenDrawer } from './ThemenDrawer';

/**
 * "Offene Themen" below the outline of the editor: every open Thema with a button "Einfügen" (adds an
 * "Eingereichtes Thema" block at the cursor). A title opens the Thema (description, comments, earlier notes);
 * one that already is in the protocol shows "Im Protokoll" instead (a tap jumps to its block).
 */
export function OffeneThemen({
  protokollId,
  imProtokoll,
  onEinfuegen,
  onSpringen,
}: Readonly<{
  protokollId: string | undefined;
  /** Ids of the Themen that already have a block in the document. */
  imProtokoll: ReadonlySet<string>;
  /** Inserts the Thema at the cursor (the caller closes the outline drawer). */
  onEinfuegen: (thema: ThemaListeDto) => void;
  /** Scrolls to the block of the Thema. */
  onSpringen: (themaId: string) => void;
}>) {
  const q = useThemenListe('offen');
  const [gewaehlt, setGewaehlt] = useState<ThemaListeDto | null>(null);
  const themen = q.data ?? [];
  return (
    <Stack gap="xs" mt="md" data-testid="offene-themen">
      <Text fw={700}>Offene Themen</Text>
      {q.isLoading && <Loader size="sm" />}
      {q.isError && <Alert color="red">Die Themen konnten nicht geladen werden.</Alert>}
      {q.data && themen.length === 0 && <Text c="dimmed">Keine offenen Themen.</Text>}
      {themen.map((t) => {
        const drin = imProtokoll.has(t.id);
        return (
          <Group key={t.id} gap="xs" wrap="nowrap" align="center">
            <UnstyledButton
              onClick={() => setGewaehlt(t)}
              style={{ flex: 1, minWidth: 0, minHeight: 42, textAlign: 'left' }}
              aria-label={`${t.titel} ansehen`}
            >
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                {t.titel}
              </Text>
            </UnstyledButton>
            {drin ? (
              <Badge
                component="button"
                type="button"
                variant="light"
                color="green"
                size="lg"
                style={{ cursor: 'pointer', minHeight: 42, flexShrink: 0 }}
                aria-label={`${t.titel}: Im Protokoll, zum Baustein springen`}
                onClick={() => onSpringen(t.id)}
              >
                Im Protokoll
              </Badge>
            ) : (
              <Button
                size="md"
                variant="light"
                px="xs"
                style={{ flexShrink: 0 }}
                leftSection={<IconPlus size={16} />}
                aria-label={`${t.titel} einfügen`}
                // Keeps the cursor position of the editor.
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => onEinfuegen(t)}
              >
                Einfügen
              </Button>
            )}
          </Group>
        );
      })}
      <NeuerTabLink to="/themen/neu" size="sm">
        Thema einreichen
      </NeuerTabLink>
      {gewaehlt && (
        <ThemenDrawer
          themaId={gewaehlt.id}
          titel={gewaehlt.titel}
          protokollId={protokollId}
          tab={'beschreibung'}
          onEinfuegen={
            imProtokoll.has(gewaehlt.id)
              ? undefined
              : () => {
                  onEinfuegen(gewaehlt);
                  setGewaehlt(null);
                }
          }
          onClose={() => setGewaehlt(null)}
        />
      )}
    </Stack>
  );
}
