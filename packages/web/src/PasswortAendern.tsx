import { Alert, Button, PasswordInput, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { passwortAendernSchema } from '@c4/shared';
import { useApi } from './api';
import { useAuth } from './auth';
import { usePasskeyAnzahl } from './erstAbfragen';

/** Sets or changes the own password; the current one is only needed if a password already exists. */
export function PasswortAendern() {
  const api = useApi();
  const { logout } = useAuth();
  const [aktuell, setAktuell] = useState('');
  const [neu, setNeu] = useState('');
  const [wiederholung, setWiederholung] = useState('');
  const [fehler, setFehler] = useState<string | null>(null);
  const [anmeldenNoetig, setAnmeldenNoetig] = useState(false);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: { aktuellesPasswort?: string; neuesPasswort: string }) =>
      api.me.passwort.$put({ json }),
    onSuccess: async (res) => {
      if (res.ok) {
        notifications.show({
          color: 'green',
          message: 'Passwort gespeichert. Du kannst dich jetzt auch mit Passwort anmelden.',
        });
        setFehler(null);
        setAnmeldenNoetig(false);
        setAktuell('');
        setNeu('');
        setWiederholung('');
        return;
      }
      if (res.status === 403) {
        setAnmeldenNoetig(true);
        return setFehler(
          'Bitte melde dich einmal ab und wieder an, dann kannst du dein Passwort ändern.',
        );
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setFehler(body?.error ?? 'Das Passwort konnte nicht gespeichert werden.');
    },
    onError: () => setFehler('Das Passwort konnte nicht gespeichert werden.'),
  });

  const absenden = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (neu !== wiederholung) return setFehler('Die Passwörter stimmen nicht überein');
    const parsed = passwortAendernSchema.safeParse({
      aktuellesPasswort: aktuell === '' ? undefined : aktuell,
      neuesPasswort: neu,
    });
    if (!parsed.success)
      return setFehler(parsed.error.issues[0]?.message ?? 'Bitte prüfe deine Eingaben.');
    setFehler(null);
    setAnmeldenNoetig(false);
    speichern.mutate(parsed.data);
  };

  return (
    <Stack maw={520} gap="sm">
      <Title order={3}>Passwort festlegen oder ändern</Title>
      <form onSubmit={absenden} noValidate>
        <Stack>
          <PasswordInput
            label="Aktuelles Passwort"
            description="Leer lassen, wenn du dich bisher nur mit Code anmeldest."
            autoComplete="current-password"
            value={aktuell}
            onChange={(e) => setAktuell(e.currentTarget.value)}
          />
          <PasswordInput
            required
            label="Neues Passwort"
            description="Mindestens 12 Zeichen, Groß- und Kleinbuchstaben und eine Ziffer."
            autoComplete="new-password"
            value={neu}
            onChange={(e) => setNeu(e.currentTarget.value)}
          />
          <PasswordInput
            required
            label="Neues Passwort wiederholen"
            autoComplete="new-password"
            value={wiederholung}
            onChange={(e) => setWiederholung(e.currentTarget.value)}
          />
          {fehler && <Alert color="red">{fehler}</Alert>}
          {anmeldenNoetig && (
            <Button variant="default" onClick={logout}>
              Jetzt abmelden
            </Button>
          )}
          <Button type="submit" loading={speichern.isPending} fullWidth>
            Passwort speichern
          </Button>
        </Stack>
      </form>
    </Stack>
  );
}

/** Registers a passkey on the Cognito Managed Login page; it returns to the profile afterwards. */
export function PasskeyHinzufuegen() {
  const { passkeyHinzufuegenUrl } = useAuth();
  const { anzahl } = usePasskeyAnzahl();
  return (
    <Stack maw={520} gap="sm">
      <Title order={3}>Passkey</Title>
      <Text>
        Mit einem Passkey meldest du dich per Fingerabdruck, Gesicht oder Geräte-PIN an, ohne Code
        und Passwort.
      </Text>
      {anzahl !== undefined && (
        <Text fw={600}>
          {anzahl === 0
            ? 'Du hast noch keinen Passkey.'
            : `Du hast ${anzahl} ${anzahl === 1 ? 'Passkey' : 'Passkeys'}.`}
        </Text>
      )}
      <Button
        component="a"
        href={passkeyHinzufuegenUrl}
        variant={anzahl === 0 ? 'filled' : 'default'}
      >
        {anzahl ? 'Weiteren Passkey hinzufügen' : 'Passkey hinzufügen'}
      </Button>
    </Stack>
  );
}
