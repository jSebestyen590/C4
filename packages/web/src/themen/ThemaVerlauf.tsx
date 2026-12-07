import { Badge, Group, Paper, Stack, Text } from '@mantine/core';
import { datumAnzeigen, type ThemaVerlaufEintrag } from '@c4/shared';
import { useAuth } from '../auth';
import { NeuerTabLink } from '../NeuerTabLink';
import { ProtokollNotizenAnsicht } from '../protokoll/ProtokollDokumentAnsicht';

/**
 * "In Protokollen": the protocols that dealt with a Thema, oldest first, each with its notes and a
 * badge when the Thema was closed there. `ohneProtokollId` leaves one protocol out (the Themen drawer
 * of a protocol shows the earlier notes only).
 */
export function ThemaVerlauf({
  verlauf,
  ohneProtokollId,
}: Readonly<{ verlauf: readonly ThemaVerlaufEintrag[]; ohneProtokollId?: string }>) {
  const { can } = useAuth();
  const eintraege = verlauf.filter((e) => e.protokollId !== ohneProtokollId);
  if (eintraege.length === 0) return <Text c="dimmed">Noch in keinem Protokoll besprochen.</Text>;
  const hatNotizen = (e: ThemaVerlaufEintrag) => JSON.stringify(e.notizen).includes('"text"');
  return (
    <Stack gap="sm">
      {eintraege.map((e) => {
        const titel = `${e.sitzungTitel} ${datumAnzeigen(e.sitzungDatum)}`.trim();
        return (
          <Paper key={e.protokollId} withBorder p="sm" data-testid="thema-verlauf-eintrag">
            <Stack gap="xs">
              <Group gap="xs">
                {can('protokolle:lesen') ? (
                  <NeuerTabLink to={`/protokolle/${encodeURIComponent(e.protokollId)}`} fw={600}>
                    {titel}
                  </NeuerTabLink>
                ) : (
                  <Text fw={600}>{titel}</Text>
                )}
                {e.erledigt && (
                  <Badge color="green" variant="light">
                    hier abgeschlossen
                  </Badge>
                )}
              </Group>
              {hatNotizen(e) ? (
                <ProtokollNotizenAnsicht knoten={e.notizen} />
              ) : (
                <Text size="sm" c="dimmed">
                  Keine Notizen.
                </Text>
              )}
            </Stack>
          </Paper>
        );
      })}
    </Stack>
  );
}
