import {
  Alert,
  Anchor,
  Center,
  Checkbox,
  Loader,
  Modal,
  Group,
  Paper,
  Stack,
  Text,
  Title,
  Button,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AKTIVE_STATI, datumAnzeigen, datumBerlin, type EventDto } from '@c4/shared';
import { BestaetigenDialog } from './BestaetigenDialog';
import { personAnzeigename } from './KalenderAnzeige';
import { MitgliederMultiSelect } from './MitgliedSelect';
import { useMitgliederListe } from './organisator';
import { SchulungAntwortBadge, SchulungAntwortButtons } from './schulungAnzeige';
import { useSchulungAbschluss } from './schulungDaten';
import { abschlussAuswahl, abschlussKandidaten } from './schulungHilfen';
import { StatusName } from './StatusAnzeige';
import { mitgliedLink, mitgliedName } from './mitglied';
import { useAuth } from './auth';

/** Dialog to close a Termin (preselecting the effective participants) or to add forgotten people. */
function AbschlussDialog(
  props: Readonly<{ event: EventDto; nachtrag: boolean; onClose: () => void }>,
) {
  const mitglieder = useMitgliederListe();
  if (!mitglieder.data) {
    return (
      <Modal opened onClose={props.onClose} title="Schulung">
        <Center py="md">
          <Loader />
        </Center>
      </Modal>
    );
  }
  return <AbschlussInhalt {...props} mitglieder={mitglieder.data} />;
}

function AbschlussInhalt({
  event: e,
  nachtrag,
  onClose,
  mitglieder,
}: Readonly<{
  event: EventDto;
  nachtrag: boolean;
  onClose: () => void;
  mitglieder: NonNullable<ReturnType<typeof useMitgliederListe>['data']>;
}>) {
  const s = e.schulung!;
  const abschluss = useSchulungAbschluss();
  const bereits = new Set((s.teilnehmende ?? []).map((t) => t.mitglied.sub));
  const aktive = new Set(
    mitglieder
      .filter((m) => !m.deaktiviert && (AKTIVE_STATI as readonly string[]).includes(m.status))
      .map((m) => m.sub),
  );
  const kandidaten = abschlussKandidaten(e.teilnahmen, bereits, personAnzeigename, (sub) =>
    aktive.has(sub),
  );
  const ausgelassen = e.teilnahmen.filter(
    (t) => t.zustand === 'teilnahme' && !bereits.has(t.person.sub) && !aktive.has(t.person.sub),
  ).length;
  const [abgehakt, setAbgehakt] = useState<string[]>(nachtrag ? [] : kandidaten.map((p) => p.sub));
  const [weitere, setWeitere] = useState<string[]>([]);
  const gewaehlt = abschlussAuswahl(abgehakt, weitere);
  const ausgeschlossen = new Set([...bereits, ...kandidaten.map((p) => p.sub)]);
  const waehlbar = mitglieder.filter((m) => aktive.has(m.sub) && !ausgeschlossen.has(m.sub));
  return (
    <BestaetigenDialog
      titel={nachtrag ? 'Teilnehmende nachtragen' : 'Schulung abschließen'}
      bestaetigenText={nachtrag ? 'Nachtragen' : 'Schulung abschließen'}
      color="blue"
      gesperrt={gewaehlt.length === 0}
      onClose={onClose}
      onBestaetigt={async () => {
        await abschluss.mutateAsync({
          terminId: s.terminId,
          teilnehmende: gewaehlt,
          nachtrag,
        });
        notifications.show({
          color: 'green',
          message: nachtrag
            ? 'Die Teilnehmenden wurden nachgetragen.'
            : 'Die Schulung ist abgeschlossen.',
        });
      }}
    >
      <Stack gap="sm">
        {kandidaten.length > 0 && (
          <Checkbox.Group value={abgehakt} onChange={setAbgehakt} label="Teilnehmende des Events">
            <Stack gap="xs" mt="xs">
              {kandidaten.map((p) => (
                <Checkbox
                  key={p.sub}
                  size="md"
                  value={p.sub}
                  label={<StatusName status={p.status}>{personAnzeigename(p)}</StatusName>}
                />
              ))}
            </Stack>
          </Checkbox.Group>
        )}
        {ausgelassen > 0 && (
          <Text size="sm" c="dimmed">
            Nur aktive Mitglieder (Anwärter:innen und Mitglieder) können geschult werden.
            Eingeladene EM, Externe und deaktivierte Mitglieder ({ausgelassen}) sind nicht
            aufgeführt.
          </Text>
        )}
        <MitgliederMultiSelect
          label="Weitere Mitglieder"
          placeholder={weitere.length === 0 ? 'Mitglieder wählen' : undefined}
          clearable
          hidePickedOptions
          mitglieder={waehlbar}
          value={weitere}
          onChange={setWeitere}
        />
        <Text size="sm">
          Kann nicht rückgängig gemacht werden. Die Ausgewählten werden gebeten, ihre Teilnahme zu
          bestätigen.
        </Text>
      </Stack>
    </BestaetigenDialog>
  );
}

/** "Schulung: <Name>" section of an event: state, own answer, and (for managers) Abschluss and participants. */
export function EventSchulung({ event: e }: Readonly<{ event: EventDto }>) {
  const { can } = useAuth();
  const mitgliederLesen = can('mitglieder:lesen');
  const [dialog, setDialog] = useState<'abschluss' | 'nachtrag' | null>(null);
  const [jetzt] = useState(() => Date.now());
  const s = e.schulung;
  if (!s) return null;
  const begonnen = new Date(e.beginn).getTime() <= jetzt;
  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap="sm">
        <Title order={4} style={{ overflowWrap: 'anywhere' }}>
          Schulung:{' '}
          <Anchor component={Link} to={`/schulungen/${encodeURIComponent(s.schulungId)}`} inherit>
            {s.schulungName}
          </Anchor>
        </Title>
        <Text size="sm">
          {s.abgeschlossen
            ? `Abgeschlossen${s.gueltigBis ? `, gültig bis ${datumAnzeigen(s.gueltigBis)}` : ''}.`
            : 'Noch nicht abgeschlossen.'}
        </Text>
        {s.abgeschlossen && (
          <Text size="sm" c="dimmed">
            Das Event kann nicht mehr gelöscht, abgesagt oder verschoben werden.
          </Text>
        )}
        {s.meineAntwort === 'offen' && (
          <Stack gap="xs">
            <Text size="sm">Bitte bestätige deine Teilnahme.</Text>
            <SchulungAntwortButtons
              terminId={s.terminId}
              schulungName={s.schulungName}
              datum={datumBerlin(e.beginn)}
            />
          </Stack>
        )}
        {(s.meineAntwort === 'bestaetigt' || s.meineAntwort === 'abgelehnt') && (
          <Group gap="xs">
            <Text size="sm">Deine Antwort:</Text>
            <SchulungAntwortBadge antwort={s.meineAntwort} />
          </Group>
        )}
        {s.darfVerwalten && !s.abgeschlossen && !e.abgesagt && begonnen && (
          <Button onClick={() => setDialog('abschluss')}>Schulung abschließen</Button>
        )}
        {s.darfVerwalten && !s.abgeschlossen && !e.abgesagt && !begonnen && (
          <Text size="sm" c="dimmed">
            Abschließen kannst du die Schulung ab Beginn des Events.
          </Text>
        )}
        {s.darfVerwalten && s.abgeschlossen && (
          <Button variant="default" onClick={() => setDialog('nachtrag')}>
            Teilnehmende nachtragen
          </Button>
        )}
        {s.darfVerwalten && s.teilnehmende && s.teilnehmende.length > 0 && (
          <Stack gap={6}>
            <Text fw={600}>Teilnehmende ({s.teilnehmende.length})</Text>
            {[...s.teilnehmende]
              .sort((a, b) =>
                mitgliedName(a.mitglied).localeCompare(mitgliedName(b.mitglied), 'de'),
              )
              .map((t) => {
                const name = (
                  <StatusName status={t.mitglied.status}>{mitgliedName(t.mitglied)}</StatusName>
                );
                return (
                  <Group key={t.mitglied.sub} justify="space-between" wrap="nowrap" gap="xs">
                    {mitgliederLesen ? (
                      <Anchor
                        component={Link}
                        to={mitgliedLink(t.mitglied)}
                        underline="hover"
                        style={{ minWidth: 0 }}
                      >
                        {name}
                      </Anchor>
                    ) : (
                      name
                    )}
                    <SchulungAntwortBadge antwort={t.antwort} />
                  </Group>
                );
              })}
          </Stack>
        )}
        {s.darfVerwalten && s.abgeschlossen && s.teilnehmende?.length === 0 && (
          <Alert color="gray">Es sind keine Teilnehmenden eingetragen.</Alert>
        )}
      </Stack>
      {dialog && (
        <AbschlussDialog
          event={e}
          nachtrag={dialog === 'nachtrag'}
          onClose={() => setDialog(null)}
        />
      )}
    </Paper>
  );
}
