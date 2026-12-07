import { Alert, Anchor, Button, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { IconEdit, IconPlayerPlay, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { datumAnzeigen, datumBerlin, type AnleitungMitglied } from '@c4/shared';
import { AktionsMenue } from '../AktionsMenue';
import {
  anleitungLesenLink,
  anleitungLink,
  useAnleitung,
  useAnleitungLoeschen,
} from '../anleitungDaten';
import { textVorschau } from '../anleitungLogik';
import { useAuth } from '../auth';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';
import { ZurueckLink } from '../ZurueckLink';

function Wer({ m, am }: Readonly<{ m: AnleitungMitglied | null; am: string }>) {
  return (
    <>
      {m ? (
        <Anchor component={Link} to={mitgliedLink(m)} underline="never">
          <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
        </Anchor>
      ) : (
        '–'
      )}
      {', '}
      {datumAnzeigen(datumBerlin(am))}
    </>
  );
}

/** Overview of one Anleitung: description, steps with a short preview, start of the reading mode. */
export function AnleitungPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const navigate = useNavigate();
  const abfrage = useAnleitung(id);
  const loeschen = useAnleitungLoeschen(id ?? '');
  const [loeschenOffen, setLoeschenOffen] = useState(false);
  const a = abfrage.data;
  const schreiben = can('anleitungen:schreiben');

  return (
    <Stack maw="50rem">
      <ZurueckLink to="/anleitungen">Anleitungen</ZurueckLink>
      {abfrage.isPending && <Loader m="md" aria-label="Anleitung wird geladen" />}
      {abfrage.isError && <Alert color="red">Die Anleitung konnte nicht geladen werden.</Alert>}
      {a && (
        <>
          <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
            <Title order={2} style={{ overflowWrap: 'anywhere' }}>
              {a.titel}
            </Title>
            <AktionsMenue
              label="Aktionen"
              aktionen={[
                {
                  text: 'Bearbeiten',
                  icon: <IconEdit size={18} />,
                  onClick: () => void navigate(`${anleitungLink(a.id)}/bearbeiten`),
                  sichtbar: schreiben,
                },
                {
                  text: 'Löschen',
                  icon: <IconTrash size={18} />,
                  color: 'red',
                  onClick: () => setLoeschenOffen(true),
                  sichtbar: schreiben,
                  trenner: true,
                },
              ]}
            />
          </Group>
          {a.beschreibung && (
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {a.beschreibung}
            </Text>
          )}
          <Stack gap={2}>
            <Text size="sm" c="dimmed">
              Erstellt von <Wer m={a.erstelltVon} am={a.erstelltAm} />
            </Text>
            <Text size="sm" c="dimmed">
              Zuletzt geändert von <Wer m={a.geaendertVon} am={a.geaendertAm} />
            </Text>
          </Stack>
          {a.schritte.length === 0 ? (
            <Text c="dimmed">
              Diese Anleitung hat noch keine Schritte.
              {schreiben ? ' Füge sie über „Bearbeiten“ hinzu.' : ''}
            </Text>
          ) : (
            <>
              <Button
                component={Link}
                to={anleitungLesenLink(a.id)}
                state={{ vonUebersicht: true }}
                size="lg"
                leftSection={<IconPlayerPlay size={22} />}
                fullWidth
              >
                Lesemodus starten
              </Button>
              <Stack gap="sm">
                {a.schritte.map((s, i) => {
                  const vorschau = textVorschau(s.inhalt);
                  return (
                    <Paper key={s.id} withBorder p="md">
                      <Stack gap={6}>
                        <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
                          {i + 1}. {s.titel ?? `Schritt ${i + 1}`}
                        </Text>
                        {vorschau && (
                          <Text size="sm" c="dimmed" lineClamp={2}>
                            {vorschau}
                          </Text>
                        )}
                        {s.bilder.length > 0 && (
                          <Text size="sm" c="dimmed">
                            {s.bilder.length === 1 ? '1 Bild' : `${s.bilder.length} Bilder`}
                          </Text>
                        )}
                        <Button
                          component={Link}
                          to={anleitungLesenLink(a.id, i + 1)}
                          state={{ vonUebersicht: true }}
                          variant="light"
                          leftSection={<IconPlayerPlay size={18} />}
                          style={{ alignSelf: 'flex-start' }}
                        >
                          Ab hier lesen
                        </Button>
                      </Stack>
                    </Paper>
                  );
                })}
              </Stack>
            </>
          )}
          {loeschenOffen && (
            <BestaetigenDialog
              titel="Anleitung löschen"
              bestaetigenText="Löschen"
              onClose={() => setLoeschenOffen(false)}
              onBestaetigt={async () => {
                await loeschen.mutateAsync();
                void navigate('/anleitungen', { replace: true });
              }}
            >
              <Text>
                Möchtest du „{a.titel}“ mit allen Schritten und Bildern endgültig löschen?
              </Text>
            </BestaetigenDialog>
          )}
        </>
      )}
    </Stack>
  );
}
