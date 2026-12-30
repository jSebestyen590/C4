import { Alert, Badge, Button, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { datumAnzeigen, type Mitglied } from '@c4/shared';
import { unwrap, useApi } from '../api';
import { useAuth } from '../auth';
import { useVcardToken } from '../vcard';
import { anzeigename, kontaktangaben, nebenname } from '../mitglied';
import { ProfilbildAnzeige } from '../ProfilbildAnzeige';
import { KontaktSpeichernButton, KontaktkanalIcons } from '../KontaktkanalIcons';
import { DeaktivierenFeld } from '../DeaktivierenFeld';
import { PostenLinks } from '../PostenAnzeige';
import { RollenFeld } from '../RollenAnzeige';
import { StatusFeld, StatusTitel } from '../StatusAnzeige';
import { StatusHistorie } from '../StatusHistorie';
import { ProfilFormular } from './ProfilPage';
import { mitgliederKeys, ueberlassungKeys } from '../queryKeys';
import { RechteUeberlassungDialog } from '../RechteUeberlassungDialog';
import { RechteUeberlassungListe } from '../RechteUeberlassungListe';
import { ZurueckLink } from '../ZurueckLink';

/** Rights handed to this member; `rechte:vergeben` can grant more directly. */
function UeberlassungAbschnitt({
  mitglied,
  eigen,
}: Readonly<{ mitglied: Mitglied; eigen: boolean }>) {
  const api = useApi();
  const { can } = useAuth();
  const [offen, { open, close }] = useDisclosure(false);
  const liste = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: ueberlassungKeys.mitglied(mitglied.sub),
    queryFn: async () =>
      unwrap(await api['rechte-ueberlassungen'].$get({ query: { mitglied: mitglied.sub } })),
  });
  const darfVergeben = can('rechte:vergeben') && !eigen;
  const eintraege = liste.data ?? [];
  if (eintraege.length === 0 && !darfVergeben) return null;

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Title order={4}>Überlassene Rechte</Title>
        {darfVergeben && <Button onClick={open}>Rechte vergeben</Button>}
      </Group>
      {liste.isError && <Alert color="red">Die Überlassungen konnten nicht geladen werden.</Alert>}
      {liste.isSuccess && eintraege.length === 0 && (
        <Text c="dimmed">Diesem Mitglied sind keine Rechte überlassen.</Text>
      )}
      <RechteUeberlassungListe eintraege={eintraege} empfaengerZeigen={false} />
      {offen && (
        <RechteUeberlassungDialog
          empfaenger={{
            sub: mitglied.sub,
            username: mitglied.username ?? null,
            vorname: mitglied.vorname,
            nachname: mitglied.nachname,
            status: mitglied.status,
            anrede: mitglied.anrede,
          }}
          opened
          onClose={close}
        />
      )}
    </Stack>
  );
}

/** Detail page of one member; the owner edits their own profile here. */
export function MitgliedPage() {
  const { vcardLink } = useVcardToken();
  const { kennung = '' } = useParams();
  const navigate = useNavigate();
  const api = useApi();
  const qc = useQueryClient();
  const { can } = useAuth();
  const me = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.me,
    queryFn: async () => unwrap(await api.me.$get()),
  });
  const mitglied = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.eins(kennung),
    queryFn: async () => {
      const res = await api.mitglieder[':kennung'].$get({ param: { kennung } });
      if (res.status === 404) return null;
      return unwrap(res);
    },
  });

  if (mitglied.isPending || me.isPending)
    return <Loader m="md" aria-label="Mitglied wird geladen" />;
  if (mitglied.isError || me.isError)
    return <Alert color="red">Das Mitglied konnte nicht geladen werden.</Alert>;
  const m = mitglied.data;

  return (
    <Stack>
      <ZurueckLink to="/mitglieder">Zurück zur Liste</ZurueckLink>
      {m?.deaktiviert && <Alert color="gray">Dieser Account ist deaktiviert.</Alert>}
      {!m && <Alert color="yellow">Dieses Mitglied wurde nicht gefunden.</Alert>}
      {m && m.sub === me.data.sub && can('profil:bearbeiten') && (
        <ProfilFormular
          mitglied={m}
          username={me.data.preferredUsername}
          onGespeichert={(username) => {
            // A changed username changes this page's URL. Go by sub: other Lambda instances cache
            // accounts for up to 60 s and don't know the new name yet (404).
            if (username.toLowerCase() !== kennung.toLowerCase())
              navigate(`/mitglieder/${encodeURIComponent(m.sub)}`, { replace: true });
            void qc.invalidateQueries({ queryKey: mitgliederKeys.alle });
          }}
        />
      )}
      {m && !(m.sub === me.data.sub && can('profil:bearbeiten')) && (
        <Stack maw={520}>
          <Group wrap="nowrap">
            <ProfilbildAnzeige
              src={m.profilbildUrl}
              grossSrc={m.profilbildGrossUrl}
              size={96}
              alt="Profilbild"
            />
            <div style={{ minWidth: 0 }}>
              <StatusTitel status={m.status}>{anzeigename(m)}</StatusTitel>
              {nebenname(m) && (
                <Text c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                  {nebenname(m)}
                </Text>
              )}
              {!m.aktiviert && (
                <Badge color="yellow" variant="light" mt={4}>
                  Noch nicht aktiviert
                </Badge>
              )}
              {m.pushGeraete !== undefined && !m.deaktiviert && (
                <Badge color={m.pushGeraete === 0 ? 'orange' : 'gray'} variant="light" mt={4}>
                  {m.pushGeraete === 0
                    ? 'Keine Benachrichtigungen'
                    : m.pushGeraete === 1
                      ? 'Benachrichtigungen auf 1 Gerät'
                      : `Benachrichtigungen auf ${m.pushGeraete} Geräten`}
                </Badge>
              )}
            </div>
          </Group>
          <StatusFeld sub={m.sub} status={m.status} anrede={m.anrede} deaktiviert={m.deaktiviert} />
          {can('users:manage') && (
            <RollenFeld sub={m.sub} rollen={m.rollen ?? []} anrede={m.anrede} />
          )}
          {can('users:manage') && m.sub !== me.data.sub && <DeaktivierenFeld mitglied={m} />}
          {m.posten.length > 0 && (
            <div>
              <Text size="sm" c="dimmed" mb={4}>
                Posten
              </Text>
              <PostenLinks posten={m.posten} />
            </div>
          )}
          <UeberlassungAbschnitt mitglied={m} eigen={m.sub === me.data.sub} />
          <StatusHistorie
            sub={m.sub}
            username={m.username}
            anrede={m.anrede}
            deaktiviert={m.deaktiviert}
          />
          {m.email && (
            <div>
              <Text size="sm" c="dimmed">
                E-Mail
              </Text>
              <Text style={{ overflowWrap: 'anywhere' }}>{m.email}</Text>
            </div>
          )}
          <div>
            <Text size="sm" c="dimmed" mb={4}>
              Am besten erreichbar über
            </Text>
            <KontaktkanalIcons gewaehlt={m.kontaktkanaele} angaben={kontaktangaben(m)} />
            {m.kontaktkanaele.includes('discord') && m.discordName && (
              <Text size="sm" mt={4}>
                Discord: {m.discordName}
              </Text>
            )}
            {!m.deaktiviert && (
              <div style={{ marginTop: 8 }}>
                <KontaktSpeichernButton href={vcardLink?.(m)} />
              </div>
            )}
          </div>
          {m.telefon && (
            <div>
              <Text size="sm" c="dimmed">
                Telefonnummer
              </Text>
              <Text>{m.telefon}</Text>
            </div>
          )}
          {m.geburtsdatum && (
            <div>
              <Text size="sm" c="dimmed">
                Geburtstag
              </Text>
              <Text>{datumAnzeigen(m.geburtsdatum)}</Text>
            </div>
          )}
          {m.adresse && (
            <div>
              <Text size="sm" c="dimmed">
                Adresse
              </Text>
              <Text style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{m.adresse}</Text>
            </div>
          )}
          {m.ueberMich && (
            <div>
              <Text size="sm" c="dimmed">
                Über mich
              </Text>
              <Text style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
                {m.ueberMich}
              </Text>
            </div>
          )}
        </Stack>
      )}
    </Stack>
  );
}
