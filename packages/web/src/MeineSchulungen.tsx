import { Alert, Anchor, Badge, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';
import { datumAnzeigen, type MeineOffeneBestaetigungDto } from '@c4/shared';
import { SchulungAntwortButtons, SchulungZustandBadge } from './schulungAnzeige';
import { useMeineSchulungen } from './schulungDaten';

const eventLink = (eventId: string) => `/kalender/events/${encodeURIComponent(eventId)}`;

/** The open confirmations of the caller; each answer is single and final, so a dialog asks first. */
function OffeneBestaetigung({ b }: Readonly<{ b: MeineOffeneBestaetigungDto }>) {
  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <div>
          <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
            {b.schulungName}
          </Text>
          <Text size="sm" c="dimmed">
            Schulung vom{' '}
            <Anchor component={Link} to={eventLink(b.eventId)} inherit>
              {datumAnzeigen(b.datum)}
            </Anchor>
            . Bitte bestätige deine Teilnahme.
          </Text>
        </div>
        <SchulungAntwortButtons
          terminId={b.terminId}
          schulungName={b.schulungName}
          datum={b.datum}
        />
      </Stack>
    </Paper>
  );
}

/** "Meine Schulungen": open confirmations first, then the own validity per Schulung. */
export function MeineSchulungen() {
  const meine = useMeineSchulungen();
  return (
    <Stack>
      <Title order={3}>Meine Schulungen</Title>
      {meine.isPending && <Loader m="md" aria-label="Schulungen werden geladen" />}
      {meine.isError && <Alert color="red">Deine Schulungen konnten nicht geladen werden.</Alert>}
      {meine.data && (
        <>
          {meine.data.offen.length > 0 && (
            <Stack gap="sm">
              <Group gap="xs">
                <Text fw={600}>Bitte bestätigen</Text>
                <Badge color="blue" variant="light">
                  {meine.data.offen.length}
                </Badge>
              </Group>
              {meine.data.offen.map((b) => (
                <OffeneBestaetigung key={b.terminId} b={b} />
              ))}
            </Stack>
          )}
          {meine.data.schulungen.length === 0 && meine.data.offen.length === 0 && (
            <Text c="dimmed">Es gibt noch keine Schulungen.</Text>
          )}
          {meine.data.schulungen.map((s) => (
            <Paper key={s.schulungId} withBorder p="md">
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <div style={{ minWidth: 0 }}>
                  <Anchor
                    component={Link}
                    to={`/schulungen/${encodeURIComponent(s.schulungId)}`}
                    fw={600}
                    c="inherit"
                    underline="never"
                    style={{ overflowWrap: 'anywhere' }}
                  >
                    {s.name}
                  </Anchor>
                  <Text size="sm" c="dimmed">
                    {s.zustand === 'nie' || s.zustand === 'abgelaufen'
                      ? 'keine gültige Schulung'
                      : `gültig bis ${s.gueltigBis ? datumAnzeigen(s.gueltigBis) : ''}`}
                    {s.zustand === 'abgelaufen' && s.gueltigBis
                      ? ` (abgelaufen am ${datumAnzeigen(s.gueltigBis)})`
                      : ''}
                  </Text>
                </div>
                <SchulungZustandBadge zustand={s.zustand} />
              </Group>
            </Paper>
          ))}
        </>
      )}
    </Stack>
  );
}
