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
import { IconDownload } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { centAnzeigen, datumAnzeigen } from '@c4/shared';
import { BelegVorschau } from '../BelegDatei';
import { BereichLink } from '../BereichLink';
import { useAuth } from '../auth';
import { formatDatumZeit } from '../datum';
import { ERechnungAnsicht } from '../ERechnungAnsicht';
import { belegEntwurfPfad, usePosteingangAktion, usePosteingangEintrag } from '../finanzenDaten';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { PosteingangGrundDialog } from '../PosteingangGrundDialog';
import {
  ENTSCHEIDUNG_LABELS,
  groesseText,
  kannUebernehmen,
  kannVerwerfen,
  kannWiederOeffnen,
  POSTEINGANG_LISTE_PFAD,
} from '../posteingangLogik';
import { PruefstufeBadge } from '../PosteingangReiter';
import { StatusName } from '../StatusAnzeige';
import { fehlerAnzeigen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

/** `Name <adresse>`, just the address or name when one is missing. */
const absenderZeile = (mail: { von: string | null; vonName: string | null } | null): string => {
  if (mail?.vonName && mail.von) return `${mail.vonName} <${mail.von}>`;
  return mail?.vonName ?? mail?.von ?? 'unbekannt';
};

const STATUS_BADGE: Record<string, { label: string; color: string }> = {
  eingegangen: { label: 'Offen', color: 'orange' },
  entwurf: { label: 'Übernommen', color: 'blue' },
  verworfen: { label: 'Verworfen', color: 'gray' },
};

/** One mail of the Rechnungs-Postfach: mail, file, e-invoice, decision history and the actions. */
export function FinanzenPosteingangPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const navigate = useNavigate();
  const eintrag = usePosteingangEintrag(id);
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
      {e.status === 'verworfen' && e.verworfenGrund && (
        <Alert color="gray" title="Verworfen">
          {e.verworfenGrund}
        </Alert>
      )}
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md" style={{ alignItems: 'start' }}>
        <Stack>
          <Paper withBorder p="md">
            <Stack gap="xs">
              <Title order={4}>Mail</Title>
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                <Text span fw={600}>
                  Von:
                </Text>{' '}
                {absenderZeile(mail)}
              </Text>
              <Text size="sm">
                <Text span fw={600}>
                  Eingang:
                </Text>{' '}
                {formatDatumZeit(mail?.eingang ?? e.eingang)}
              </Text>
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                <Text span fw={600}>
                  Betreff:
                </Text>{' '}
                {mail?.betreff || '–'}
              </Text>
              {e.lieferant && (
                <Text size="sm">
                  <Text span fw={600}>
                    Rechnung:
                  </Text>{' '}
                  {e.lieferant}
                  {e.rechnungsdatum ? `, ${datumAnzeigen(e.rechnungsdatum)}` : ''}
                  {e.betragCent !== null ? `, ${centAnzeigen(e.betragCent)}` : ''}
                </Text>
              )}
              {e.mailUrl && (
                <Button
                  component="a"
                  href={e.mailUrl}
                  target="_blank"
                  rel="noreferrer"
                  download="mail.eml"
                  variant="default"
                  leftSection={<IconDownload size={18} />}
                  style={{ alignSelf: 'flex-start' }}
                >
                  Original-Mail (.eml) herunterladen
                </Button>
              )}
            </Stack>
          </Paper>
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
                    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                      {a.name}{' '}
                      <Text span c="dimmed">
                        ({groesseText(a.groesse)})
                      </Text>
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
          {(e.eRechnung || e.pruefstufe) && (
            <Paper withBorder p="md">
              <Stack gap="xs">
                <Title order={4}>E-Rechnung</Title>
                <ERechnungAnsicht
                  modell={e.eRechnung}
                  pruefung={e.pruefstufe ? { stufe: e.pruefstufe, meldungen: [] } : null}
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
