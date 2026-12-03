import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { datumAnzeigen, type MeineOffeneBestaetigungDto } from '@c4/shared';
import { BestaetigenDialog } from './BestaetigenDialog';
import { SchulungZustandBadge } from './schulungAnzeige';
import { useMeineSchulungen, useSchulungAntwort } from './schulungDaten';

const eventLink = (eventId: string) => `/kalender/events/${encodeURIComponent(eventId)}`;

/** The open confirmations of the caller; each answer is single and final, so a dialog asks first. */
function OffeneBestaetigung({ b }: Readonly<{ b: MeineOffeneBestaetigungDto }>) {
  const antwort = useSchulungAntwort();
  const [frage, setFrage] = useState<boolean | null>(null);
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
        <Group grow preventGrowOverflow={false}>
          <Button color="green" onClick={() => setFrage(true)}>
            Ich habe teilgenommen
          </Button>
          <Button variant="default" onClick={() => setFrage(false)}>
            Ich war nicht dabei
          </Button>
        </Group>
      </Stack>
      {frage !== null && (
        <BestaetigenDialog
          titel={frage ? 'Teilnahme bestätigen?' : 'Teilnahme ablehnen?'}
          bestaetigenText={frage ? 'Ich habe teilgenommen' : 'Ich war nicht dabei'}
          color={frage ? 'green' : 'red'}
          onClose={() => setFrage(null)}
          onBestaetigt={() => antwort.mutateAsync({ terminId: b.terminId, teilgenommen: frage })}
        >
          <Text>
            {frage
              ? `Du bestätigst, dass du an der Schulung „${b.schulungName}“ vom ${datumAnzeigen(b.datum)} teilgenommen hast.`
              : `Du gibst an, dass du bei der Schulung „${b.schulungName}“ vom ${datumAnzeigen(b.datum)} nicht dabei warst.`}
          </Text>
          <Text fw={600}>
            Deine Antwort gilt einmalig und endgültig und kann nicht geändert werden.
          </Text>
        </BestaetigenDialog>
      )}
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
