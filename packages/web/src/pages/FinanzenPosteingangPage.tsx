import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BelegVorschau } from '../BelegDatei';
import { BereichLink } from '../BereichLink';
import { useAuth } from '../auth';
import { formatDatumZeit } from '../datum';
import { ERechnungAnsicht } from '../ERechnungAnsicht';
import {
  belegEntwurfPfad,
  belegPfad,
  usePosteingangAktion,
  usePosteingangEintrag,
} from '../finanzenDaten';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { PosteingangGrundDialog } from '../PosteingangGrundDialog';
import {
  anhangText,
  doppelteNummerText,
  ENTSCHEIDUNG_LABELS,
  groesseText,
  kannUebernehmen,
  kannVerwerfen,
  kannWiederOeffnen,
  POSTEINGANG_LISTE_PFAD,
  posteingangPfad,
  STATUS_BADGE,
} from '../posteingangLogik';
import { PosteingangMailKopf } from '../PosteingangMailKopf';
import { PruefstufeBadge } from '../PosteingangReiter';
import { StatusName } from '../StatusAnzeige';
import { fehlerAnzeigen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** One mail of the Rechnungs-Postfach: mail, file, e-invoice, decision history and the actions. */
export function FinanzenPosteingangPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const navigate = useNavigate();
  const eintrag = usePosteingangEintrag(id, { eigeneFehlermeldung: true });
  const aktion = usePosteingangAktion();
  const [dialog, setDialog] = useState<'verwerfen' | 'wieder-oeffnen' | null>(null);
  const kopf = <ZurueckLink to={POSTEINGANG_LISTE_PFAD}>Posteingang</ZurueckLink>;

  if (eintrag.isPending)
    return (
      <Stack>
        {kopf}
        <Loader m="md" aria-label="Eingang wird geladen" />
      </Stack>
    );
  if (eintrag.isError || !eintrag.data)
    return (
      <Stack>
        {kopf}
        <Alert color="red">Der Eingang konnte nicht geladen werden.</Alert>
      </Stack>
    );

  const e = eintrag.data;
  const mail = e.mail;
  const darfBuchen = can('finanzen:buchen');
  const status = STATUS_BADGE[e.status];
  const doppelt = e.doppelteNummer;
  const uebernehmen = () =>
    aktion.mutate(
      { art: 'uebernehmen', id: e.id },
      {
        onSuccess: (r) => void navigate(belegEntwurfPfad((r as { id: string }).id)),
        onError: (err) => fehlerAnzeigen(err, 'Das Übernehmen ist fehlgeschlagen.'),
      },
    );
  const entscheiden = async (art: 'verwerfen' | 'wieder-oeffnen', grund: string) => {
    await aktion.mutateAsync({ art, id: e.id, grund });
    notifications.show({
      color: 'green',
      message:
        art === 'verwerfen' ? 'Der Eingang wurde verworfen.' : 'Der Eingang ist wieder offen.',
    });
    if (art === 'verwerfen') void navigate(POSTEINGANG_LISTE_PFAD, { replace: true });
  };

  return (
    <Stack maw={1400}>
      {kopf}
      <Group justify="space-between" align="center">
        <Group gap="xs">
          <Title order={2} style={{ overflowWrap: 'anywhere' }}>
            {mail?.betreff || 'Eingang ohne Betreff'}
          </Title>
          {status && (
            <Badge color={status.color} variant="light">
              {status.label}
            </Badge>
          )}
          {anhangText(e) && (
            <Badge color="gray" variant="outline">
              {anhangText(e)}
            </Badge>
          )}
          <PruefstufeBadge stufe={e.pruefstufe} />
        </Group>
        {darfBuchen && (
          <Group>
            {kannUebernehmen(e) && (
              <Button loading={aktion.isPending} onClick={uebernehmen}>
                Übernehmen
              </Button>
            )}
            {e.status === 'entwurf' && (
              <Button variant="default" component={Link} to={belegEntwurfPfad(e.id)}>
                Zum Beleg-Entwurf
              </Button>
            )}
            {kannVerwerfen(e) && (
              <Button variant="default" color="red" onClick={() => setDialog('verwerfen')}>
                Verwerfen
              </Button>
            )}
            {kannWiederOeffnen(e) && (
              <Button variant="default" onClick={() => setDialog('wieder-oeffnen')}>
                Wieder öffnen
              </Button>
            )}
          </Group>
        )}
      </Group>
      {e.status === 'eingegangen' && !e.hatDatei && (
        <Alert color="yellow">
          Die Mail hat keinen verwertbaren Anhang. Du kannst sie nur verwerfen.
        </Alert>
      )}
      {doppelt && (
        <Alert color="yellow" title="Rechnungsnummer doppelt">
          {doppelteNummerText(doppelt)}{' '}
          <Anchor
            component={Link}
            to={doppelt.art === 'beleg' ? belegPfad(doppelt.belegId) : posteingangPfad(doppelt.id)}
          >
            {doppelt.art === 'beleg' ? `Beleg ${doppelt.nummer} öffnen` : 'Eingang öffnen'}
          </Anchor>
        </Alert>
      )}
      {e.status === 'verworfen' && e.verworfenGrund && (
        <Alert color="gray" title="Verworfen">
          {e.verworfenGrund}
        </Alert>
      )}
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md" style={{ alignItems: 'start' }}>
        <Stack>
          <PosteingangMailKopf eintrag={e} />
          <Paper withBorder p="md">
            <Stack gap="xs">
              <Title order={4}>Text der Mail</Title>
              {mail?.text.trim() ? (
                <Text
                  size="sm"
                  style={{
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                    maxHeight: '24rem',
                    overflowY: 'auto',
                  }}
                >
                  {mail.text}
                </Text>
              ) : (
                <Text size="sm" c="dimmed">
                  Die Mail hat keinen Text.
                </Text>
              )}
            </Stack>
          </Paper>
          {e.geschwister.length > 0 && (
            <Paper withBorder p="md">
              <Stack gap="xs">
                <Title order={4}>Weitere Einträge aus dieser Mail</Title>
                {e.geschwister.map((g) => {
                  const badge = STATUS_BADGE[g.status];
                  const ziel =
                    g.status === 'gebucht' && g.belegId
                      ? belegPfad(g.belegId)
                      : posteingangPfad(g.id);
                  return (
                    <Group key={g.id} justify="space-between" wrap="nowrap" align="flex-start">
                      <Anchor
                        component={Link}
                        to={ziel}
                        size="sm"
                        style={{ overflowWrap: 'anywhere' }}
                      >
                        {g.dateiName ?? 'Eintrag ohne Datei'}
                      </Anchor>
                      <Badge color={badge.color} variant="light" style={{ flexShrink: 0 }}>
                        {badge.label}
                      </Badge>
                    </Group>
                  );
                })}
              </Stack>
            </Paper>
          )}
          <Paper withBorder p="md">
            <Stack gap="xs">
              <Title order={4}>Anhänge</Title>
              {mail && mail.anhaenge.length > 0 ? (
                mail.anhaenge.map((a, i) => (
                  <Group
                    key={`${a.name}${i}`}
                    justify="space-between"
                    wrap="nowrap"
                    align="flex-start"
                  >
                    <Text component="div" size="sm" style={{ overflowWrap: 'anywhere' }}>
                      {a.name}{' '}
                      <Text span c="dimmed">
                        ({groesseText(a.groesse)})
                      </Text>
                      {a.gleicheERechnungWie && (
                        <Text size="xs" c="dimmed">
                          gleiche E-Rechnung wie {a.gleicheERechnungWie}
                        </Text>
                      )}
                    </Text>
                    <Badge
                      color={a.verwertet ? 'green' : 'gray'}
                      variant="light"
                      style={{ flexShrink: 0 }}
                    >
                      {a.verwertet ? 'Verwertet' : 'Nicht verwertet'}
                    </Badge>
                  </Group>
                ))
              ) : (
                <Text size="sm" c="dimmed">
                  Die Mail hat keine Anhänge.
                </Text>
              )}
            </Stack>
          </Paper>
          {(e.eRechnung || e.eRechnungPruefung) && (
            <Paper withBorder p="md">
              <Stack gap="xs">
                <Title order={4}>E-Rechnung</Title>
                <ERechnungAnsicht
                  modell={e.eRechnung}
                  pruefung={e.eRechnungPruefung}
                  dateiUrl={e.datei?.url ?? null}
                  dateiName={e.datei?.name}
                  schmal
                />
              </Stack>
            </Paper>
          )}
          <Paper withBorder p="md">
            <Stack gap="xs">
              <Title order={4}>Verlauf</Title>
              {e.entscheidungen.length === 0 ? (
                <Text size="sm" c="dimmed">
                  Noch keine Entscheidung.
                </Text>
              ) : (
                e.entscheidungen.map((x) => (
                  <Stack key={x.id} gap={0}>
                    <Text size="sm">
                      <Text span fw={600}>
                        {ENTSCHEIDUNG_LABELS[x.entscheidung]}
                      </Text>{' '}
                      am {formatDatumZeit(x.am)} von{' '}
                      {x.von ? (
                        <BereichLink to={mitgliedLink(x.von)}>
                          <StatusName status={x.von.status}>{mitgliedName(x.von)}</StatusName>
                        </BereichLink>
                      ) : (
                        'System'
                      )}
                    </Text>
                    {x.grund && (
                      <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                        Grund: {x.grund}
                      </Text>
                    )}
                  </Stack>
                ))
              )}
            </Stack>
          </Paper>
        </Stack>
        <Paper withBorder p="md">
          <Stack gap="xs">
            <Title order={4}>Datei</Title>
            {e.datei ? (
              <BelegVorschau url={e.datei.url} typ={e.datei.typ} name={e.datei.name} />
            ) : (
              <Text size="sm" c="dimmed">
                Ohne Anhang: Es gibt keine Datei zu dieser Mail.
              </Text>
            )}
            {e.datei && (
              <Anchor
                href={e.datei.url}
                target="_blank"
                rel="noreferrer"
                size="sm"
                download={e.datei.name}
                style={{ overflowWrap: 'anywhere' }}
              >
                {e.datei.name} herunterladen
              </Anchor>
            )}
          </Stack>
        </Paper>
      </SimpleGrid>
      {dialog === 'verwerfen' && (
        <PosteingangGrundDialog
          titel="Eingang verwerfen?"
          bestaetigenText="Verwerfen"
          schnellwahl
          hinweis={
            e.status === 'entwurf'
              ? 'Der übernommene Beleg-Entwurf wird verworfen. Mail und Datei bleiben im Archiv, du kannst den Eingang später wieder öffnen.'
              : 'Mail und Datei bleiben im Archiv, du kannst den Eingang später wieder öffnen.'
          }
          onClose={() => setDialog(null)}
          onBestaetigt={(grund) => entscheiden('verwerfen', grund)}
        />
      )}
      {dialog === 'wieder-oeffnen' && (
        <PosteingangGrundDialog
          titel="Eingang wieder öffnen?"
          bestaetigenText="Wieder öffnen"
          hinweis="Der Eingang erscheint wieder in der Liste „Offen“."
          onClose={() => setDialog(null)}
          onBestaetigt={(grund) => entscheiden('wieder-oeffnen', grund)}
        />
      )}
    </Stack>
  );
}
