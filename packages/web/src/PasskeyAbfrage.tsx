import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { unwrap, useApi } from './api';
import { useAuth } from './auth';
import {
  PASSKEY_NEIN_KEY,
  PASSKEY_SPAETER_KEY,
  schreiben,
  usePasskeyAbfrageOffen,
} from './erstAbfragen';
import { mitgliederKeys } from './queryKeys';
import { useQuery } from '@tanstack/react-query';

/**
 * Asks after sign-in whether to set up a passkey, as long as the member has none. Mounted once in the
 * app shell, before `PushAbfrage`, which waits until this one is settled.
 */
export function PasskeyAbfrage() {
  const api = useApi();
  const { user, can, passkeyHinzufuegenUrl } = useAuth();
  const { pathname } = useLocation();
  const darf = !!user && can('profil:bearbeiten');
  const me = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.me,
    enabled: darf,
    queryFn: async () => unwrap(await api.me.$get()),
  });
  const mitglied = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.mitglied,
    enabled: darf,
    queryFn: async () => {
      const res = await api.me.mitglied.$get();
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('Profil konnte nicht geladen werden');
      return res.json();
    },
  });
  const offen = usePasskeyAbfrageOffen();
  const [ausgeblendet, setAusgeblendet] = useState(false);

  const profilVorhanden =
    !!me.data?.preferredUsername && !!mitglied.data && mitglied.data.vorname !== '';
  if (!darf || !profilVorhanden || ausgeblendet || offen !== true) return null;
  if (pathname.startsWith('/auth/')) return null;

  const spaeter = () => {
    schreiben(() => sessionStorage, PASSKEY_SPAETER_KEY);
    setAusgeblendet(true);
  };
  const nein = () => {
    schreiben(() => localStorage, PASSKEY_NEIN_KEY);
    setAusgeblendet(true);
  };

  return (
    <Modal opened onClose={spaeter} title="Passkey einrichten?" centered padding="md">
      <Stack>
        <Text>
          Mit einem Passkey meldest du dich per Fingerabdruck, Gesichtserkennung oder Geräte-PIN an,
          ohne Passwort und ohne Code per E-Mail.
        </Text>
        <Button component="a" href={passkeyHinzufuegenUrl} fullWidth size="md">
          Passkey einrichten
        </Button>
        <Group grow>
          <Button variant="default" size="md" onClick={spaeter}>
            Später
          </Button>
          <Button variant="subtle" size="md" onClick={nein}>
            Nein danke
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
