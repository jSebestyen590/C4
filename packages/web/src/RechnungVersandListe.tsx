import { Badge, Group, Paper, Spoiler, Stack, Text, Tooltip } from '@mantine/core';
import type { RechnungVersandDto } from '@c4/shared';
import { BereichLink } from './BereichLink';
import { formatDatumZeit } from './datum';
import { mitgliedLink, mitgliedName } from './mitglied';
import { StatusName } from './StatusAnzeige';

/** True when at least one entry went out successfully (mail without error, or marked as sent). */
export function istVersendet(versand: readonly RechnungVersandDto[]): boolean {
  return versand.some((v) => !v.fehler);
}

function Eintrag({ v }: Readonly<{ v: RechnungVersandDto }>) {
  const manuell = v.art === 'manuell';
  return (
    <Paper withBorder p="sm">
      <Stack gap={4}>
        <Group gap="xs" align="center">
          <Text fw={600}>{formatDatumZeit(v.gesendetAm)}</Text>
          <Badge variant="light" color={manuell ? 'gray' : 'blue'}>
            {manuell ? 'Selbst versendet' : 'Mail'}
          </Badge>
          {v.fehler && (
            <Badge variant="light" color="red">
              Fehler
            </Badge>
          )}
          {v.umgeleitetAn && (
            <Tooltip
              multiline
              w={280}
              events={{ hover: true, focus: true, touch: true }}
              label={`Ursprüngliche Adressen: ${v.umgeleitetAn.join(', ')}`}
            >
              <Badge variant="light" color="yellow" tabIndex={0}>
                umgeleitet (Test)
              </Badge>
            </Tooltip>
          )}
        </Group>
        {v.gesendetVon && (
          <Text size="sm">
            <Text span c="dimmed">
              Von:{' '}
            </Text>
            <BereichLink to={mitgliedLink(v.gesendetVon)} underline="never">
              <StatusName status={v.gesendetVon.status}>{mitgliedName(v.gesendetVon)}</StatusName>
            </BereichLink>
          </Text>
        )}
        {manuell ? (
          v.text.trim() !== '' && (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              <Text span c="dimmed">
                Notiz:{' '}
              </Text>
              {v.text}
            </Text>
          )
        ) : (
          <>
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              <Text span c="dimmed">
                An:{' '}
              </Text>
              {v.an.join(', ')}
              {v.cc.length > 0 && (
                <>
                  <Text span c="dimmed">
                    {' '}
                    · CC:{' '}
                  </Text>
                  {v.cc.join(', ')}
                </>
              )}
            </Text>
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              <Text span c="dimmed">
                Betreff:{' '}
              </Text>
              {v.betreff}
            </Text>
            {v.fehler && (
              <Text size="sm" c="red" style={{ overflowWrap: 'anywhere' }}>
                {v.fehler}
              </Text>
            )}
            <Spoiler maxHeight={0} showLabel="Nachricht anzeigen" hideLabel="Nachricht ausblenden">
              <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {v.text}
              </Text>
            </Spoiler>
          </>
        )}
      </Stack>
    </Paper>
  );
}

/** The dispatch log of a Rechnung, newest first; stacked cards (no horizontal scroll). */
export function RechnungVersandListe({
  versand,
}: Readonly<{ versand: readonly RechnungVersandDto[] }>) {
  if (versand.length === 0) return <Text c="dimmed">Noch nicht versendet.</Text>;
  return (
    <Stack gap="xs">
      {versand.map((v) => (
        <Eintrag key={v.id} v={v} />
      ))}
    </Stack>
  );
}
