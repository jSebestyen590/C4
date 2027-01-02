import { Alert, Anchor, Button, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../api';
import { DetailAktionen, TitelZeile } from '../AktionsMenue';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { PrivatpartyListe } from '../PrivatpartyAnzeige';
import { PrivatpartyPersonFormular } from '../PrivatpartyPersonFormular';
import { privatpartysInvalidieren, usePrivatpartyPerson } from '../privatpartyDaten';
import { pruefen } from '../warenApi';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { ZurueckLink } from '../ZurueckLink';

/** One person with contact data, notes and their Privatpartys. */
export function PrivatpartyPersonPage() {
  const { id } = useParams();
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const person = usePrivatpartyPerson(id, { eigeneFehlermeldung: true });
  const [dialog, setDialog] = useState<'bearbeiten' | 'loeschen' | null>(null);
  const [personGeaendert, setPersonGeaendert] = useState(false);
  const warnung = useVerwerfenWarnung(personGeaendert);

  if (person.isPending) return <Loader m="md" aria-label="Person wird geladen" />;
  if (person.isError) {
    return (
      <Stack>
        <ZurueckLink to="/privatpartys/personen">Personen</ZurueckLink>
        <Alert color="red">Die Person konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  const p = person.data;

  return (
    <Stack maw="60rem">
      <ZurueckLink to="/privatpartys/personen">Personen</ZurueckLink>
      <TitelZeile
        aktionen={
          <DetailAktionen
            bearbeiten={{ onClick: () => setDialog('bearbeiten') }}
            label="Personen-Aktionen"
            aktionen={[
              {
                text: 'Löschen',
                icon: <IconTrash size={18} />,
                color: 'red',
                trenner: true,
                onClick: () => setDialog('loeschen'),
              },
            ]}
          />
        }
      >
        <Title order={2} style={{ overflowWrap: 'anywhere' }}>
          {p.name}
        </Title>
      </TitelZeile>
      <Stack gap={4}>
        {p.email && (
          <Text>
            E-Mail:{' '}
            <Anchor href={`mailto:${p.email}`} style={{ overflowWrap: 'anywhere' }}>
              {p.email}
            </Anchor>
          </Text>
        )}
        {p.kontakt && <Text style={{ overflowWrap: 'anywhere' }}>Kontakt: {p.kontakt}</Text>}
        {p.notizen && <Text style={{ whiteSpace: 'pre-wrap' }}>{p.notizen}</Text>}
      </Stack>
      <Group justify="space-between" gap="xs">
        <Title order={3}>Privatpartys</Title>
        <Button
          size="md"
          mih={42}
          component={Link}
          to={`/privatpartys/neu?person=${encodeURIComponent(p.id)}`}
          variant="default"
          leftSection={<IconPlus size={18} />}
        >
          Privatparty anlegen
        </Button>
      </Group>
      {p.privatpartys.length === 0 ? (
        <Text c="dimmed">Noch keine Privatpartys.</Text>
      ) : (
        <PrivatpartyListe liste={p.privatpartys} />
      )}
      {dialog === 'bearbeiten' && (
        <PrivatpartyPersonFormular
          person={p}
          onClose={() => setDialog(null)}
          onGeaendert={setPersonGeaendert}
          seitenwarnungOffen={warnung.offen}
        />
      )}
      {dialog === 'loeschen' && (
        <BestaetigenDialog
          titel="Person löschen?"
          bestaetigenText="Löschen"
          onClose={() => setDialog(null)}
          onBestaetigt={async () => {
            await pruefen(await api.privatpartys.personen[':id'].$delete({ param: { id: p.id } }));
            await privatpartysInvalidieren(qc);
            notifications.show({ color: 'green', message: 'Die Person wurde gelöscht.' });
            void navigate('/privatpartys/personen', { replace: true });
          }}
        >
          <Text>
            „{p.name}“ wird endgültig gelöscht. Das geht nur, wenn es keine Privatpartys der Person
            gibt.
          </Text>
        </BestaetigenDialog>
      )}
      {warnung.dialog}
    </Stack>
  );
}
