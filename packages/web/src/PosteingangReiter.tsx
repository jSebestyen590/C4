import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconRefresh } from '@tabler/icons-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  centAnzeigen,
  datumAnzeigen,
  type PosteingangAnsicht,
  type PosteingangEintragDto,
} from '@c4/shared';
import { useAuth } from './auth';
import { formatDatumZeit } from './datum';
import { HILFE } from './finanzenHilfe';
import { InfoHinweis } from './InfoHinweis';
import {
  BETRAG_STIL,
  usePosteingang,
  usePosteingangAbrufen,
  usePosteingangStatus,
} from './finanzenDaten';
import { KartenOderTabelle, KlickKarte } from './KartenOderTabelle';
import { BestaetigenDialog } from './BestaetigenDialog';
import { PosteingangVerwerfenDialog, usePosteingangEntscheidung } from './PosteingangAktionen';
import {
  abrufText,
  ANSICHT_LABELS,
  ANSICHT_LEERTEXT,
  anhangText,
  eintragZiel,
  kannUebernehmen,
  kannVerwerfen,
  pruefstufeAnzeige,
  uebernehmenHinweise,
} from './posteingangLogik';
import { belegPfad } from './finanzenDaten';
import { mitgliedLink, mitgliedName } from './mitglied';
import { BereichLink } from './BereichLink';
import { StatusName } from './StatusAnzeige';
import { fehlerAnzeigen } from './warenApi';

/** Badge for the e-invoice check result; nothing without an e-invoice. */
export function PruefstufeBadge({
  stufe,
}: Readonly<{ stufe: PosteingangEintragDto['pruefstufe'] }>) {
  if (!stufe) return null;
  const { label, color } = pruefstufeAnzeige(stufe);
  return (
    <Badge color={color} variant="light" miw="max-content">
      {label}
    </Badge>
  );
}

/** Yellow badge when the invoice number is known already. */
function DoppeltBadge({ e }: Readonly<{ e: PosteingangEintragDto }>) {
  if (!e.doppelteNummer) return null;
  return (
    <Badge
      color="yellow"
      variant="light"
      miw="max-content"
      leftSection={<IconAlertTriangle size={12} />}
    >
      Rechnungsnr. doppelt
    </Badge>
  );
}

/** Badges of a row: "Anhang n von m", duplicate number, check result. */
function ZeilenBadges({ e }: Readonly<{ e: PosteingangEintragDto }>) {
  const anhang = anhangText(e);
  return (
    <>
      {anhang && (
        <Badge color="gray" variant="outline" miw="max-content">
          {anhang}
        </Badge>
      )}
      <DoppeltBadge e={e} />
      <PruefstufeBadge stufe={e.pruefstufe} />
    </>
  );
}

/** Beleg number and who/when booked (view `gebucht`). */
function GebuchtText({ e, ohneLink }: Readonly<{ e: PosteingangEintragDto; ohneLink?: boolean }>) {
  if (!e.beleg) return null;
  const von = e.gebuchtVon && (
    <StatusName status={e.gebuchtVon.status}>{mitgliedName(e.gebuchtVon)}</StatusName>
  );
  return (
    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
      Beleg {e.beleg.nummer}
      {e.gebuchtAm ? `, gebucht am ${formatDatumZeit(e.gebuchtAm)}` : ''}
      {e.gebuchtVon && (
        <>
          {' von '}
          {ohneLink ? von : <BereichLink to={mitgliedLink(e.gebuchtVon)}>{von}</BereichLink>}
        </>
      )}
    </Text>
  );
}

const absenderText = (e: PosteingangEintragDto) => e.absender ?? 'Unbekannter Absender';
const dateiText = (e: PosteingangEintragDto) =>
  e.hatDatei ? (e.dateiName ?? 'Datei') : 'ohne Anhang';

/** State of the Rechnungs-Postfach with the "Jetzt abrufen" button (only with `finanzen:buchen`). */
function PostfachStatus() {
  const { can } = useAuth();
  const status = usePosteingangStatus({ eigeneFehlermeldung: true });
  const abrufen = usePosteingangAbrufen();
  if (status.isPending) return <Loader size="sm" aria-label="Postfach wird geladen" />;
  if (status.isError || !status.data)
    return <Alert color="red">Der Stand des Postfachs konnte nicht geladen werden.</Alert>;
  const s = status.data;
  if (!s.eingerichtet)
    return <Alert color="gray">Das Rechnungs-Postfach ist nicht eingerichtet.</Alert>;
  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center">
        <Text size="sm" c="dimmed">
          {s.letzterAbruf
            ? `Letzter Abruf: ${formatDatumZeit(s.letzterAbruf)}. Das Postfach wird alle 5 Minuten abgerufen.`
            : 'Das Postfach wurde noch nicht abgerufen.'}
        </Text>
        {can('finanzen:buchen') && (
          <Button
            variant="default"
            leftSection={<IconRefresh size={18} />}
            loading={abrufen.isPending}
            onClick={() =>
              abrufen.mutate(undefined, {
                onSuccess: (r) =>
                  notifications.show({ color: 'green', message: abrufText(r.neu, r.doppelt) }),
                onError: (e) => fehlerAnzeigen(e, 'Der Abruf ist fehlgeschlagen.'),
              })
            }
          >
            Jetzt abrufen
          </Button>
        )}
      </Group>
      {s.fehler && (
        <Alert color="red" title="Beim letzten Abruf gab es ein Problem">
          {s.fehler}
        </Alert>
      )}
    </Stack>
  );
}

/** Cards on phones, table from `sm`: the entries of the Posteingang. */
function PosteingangTabelle({
  eintraege,
  ansicht,
}: Readonly<{ eintraege: readonly PosteingangEintragDto[]; ansicht: PosteingangAnsicht }>) {
  const navigate = useNavigate();
  const verworfen = ansicht === 'verworfen';
  const gebucht = ansicht === 'gebucht';
  const { can } = useAuth();
  const entscheidung = usePosteingangEntscheidung();
  const [dialog, setDialog] = useState<{
    art: 'uebernehmen' | 'verwerfen';
    eintrag: PosteingangEintragDto;
  } | null>(null);
  const mitAktionen = ansicht === 'offen' && can('finanzen:buchen');

  const knoepfe = (e: PosteingangEintragDto) => {
    const name = `${e.lieferant ?? absenderText(e)} (${dateiText(e)})`;
    const laeuft = (art: string) =>
      entscheidung.laufend?.id === e.id && entscheidung.laufend.art === art;
    return (
      <>
        {kannUebernehmen(e) && (
          <Button
            size="md"
            aria-label={`Übernehmen: ${name}`}
            loading={laeuft('uebernehmen')}
            disabled={!!entscheidung.laufend}
            onClick={() =>
              uebernehmenHinweise(e).length > 0
                ? setDialog({ art: 'uebernehmen', eintrag: e })
                : entscheidung.uebernehmen(e.id)
            }
          >
            Übernehmen
          </Button>
        )}
        {kannVerwerfen(e) && (
          <Button
            size="md"
            variant="light"
            color="red"
            aria-label={`Verwerfen: ${name}`}
            disabled={!!entscheidung.laufend}
            onClick={() => setDialog({ art: 'verwerfen', eintrag: e })}
          >
            Verwerfen
          </Button>
        )}
      </>
    );
  };

  const kartenInhalt = (e: PosteingangEintragDto) => (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {e.lieferant ?? absenderText(e)}
        </Text>
        <Text fw={600} style={BETRAG_STIL}>
          {e.betragCent === null ? '–' : centAnzeigen(e.betragCent)}
        </Text>
      </Group>
      <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
        {e.lieferant ? `${absenderText(e)} · ` : ''}
        {formatDatumZeit(e.eingang)}
      </Text>
      <Group gap="xs">
        <ZeilenBadges e={e} />
        <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {dateiText(e)}
          {e.rechnungsdatum ? ` · Rechnung vom ${datumAnzeigen(e.rechnungsdatum)}` : ''}
        </Text>
      </Group>
      {gebucht && <GebuchtText e={e} ohneLink />}
      {verworfen && e.verworfenGrund && (
        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
          Grund: {e.verworfenGrund}
        </Text>
      )}
    </Stack>
  );

  return (
    <>
      <KartenOderTabelle
        zeilen={eintraege}
        zeilenKey={(e) => e.id}
        minWidth={800}
        karte={(e) =>
          mitAktionen ? (
            // Buttons must not sit inside the card link, so the link only covers the content.
            <Paper withBorder>
              <KlickKarte to={eintragZiel(e, belegPfad)} withBorder={false}>
                {kartenInhalt(e)}
              </KlickKarte>
              <Group grow px="md" pb="md">
                {knoepfe(e)}
              </Group>
            </Paper>
          ) : (
            <KlickKarte to={eintragZiel(e, belegPfad)}>{kartenInhalt(e)}</KlickKarte>
          )
        }
        kopf={
          <Table.Tr>
            <Table.Th>Eingang</Table.Th>
            <Table.Th>Lieferant / Absender</Table.Th>
            <Table.Th>Rechnungsdatum</Table.Th>
            <Table.Th style={BETRAG_STIL}>Betrag</Table.Th>
            <Table.Th>{verworfen ? 'Datei / Grund' : 'Datei'}</Table.Th>
            {gebucht && <Table.Th>Gebucht</Table.Th>}
            {mitAktionen && <Table.Th>Aktionen</Table.Th>}
          </Table.Tr>
        }
        zeile={(e) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            onClick={(ev) => {
              // The name link navigates on its own.
              if (!(ev.target as HTMLElement).closest('a'))
                void navigate(eintragZiel(e, belegPfad));
            }}
          >
            <Table.Td style={{ whiteSpace: 'nowrap' }}>{formatDatumZeit(e.eingang)}</Table.Td>
            <Table.Td style={{ overflowWrap: 'anywhere' }} miw={160}>
              <Anchor component={Link} to={eintragZiel(e, belegPfad)} c="inherit" fw={600} inherit>
                {e.lieferant ?? absenderText(e)}
              </Anchor>
              {e.lieferant && (
                <Text size="sm" c="dimmed">
                  {absenderText(e)}
                </Text>
              )}
            </Table.Td>
            <Table.Td style={{ whiteSpace: 'nowrap' }}>
              {e.rechnungsdatum ? datumAnzeigen(e.rechnungsdatum) : '–'}
            </Table.Td>
            <Table.Td style={BETRAG_STIL}>
              {e.betragCent === null ? '–' : centAnzeigen(e.betragCent)}
            </Table.Td>
            <Table.Td style={{ overflowWrap: 'anywhere' }} miw={160}>
              <Stack gap={4} align="flex-start">
                <Text size="sm">{dateiText(e)}</Text>
                <ZeilenBadges e={e} />
              </Stack>
              {verworfen && e.verworfenGrund && (
                <Text size="sm" c="dimmed">
                  {e.verworfenGrund}
                </Text>
              )}
            </Table.Td>
            {gebucht && (
              <Table.Td onClick={(ev) => ev.stopPropagation()}>
                <GebuchtText e={e} />
              </Table.Td>
            )}
            {mitAktionen && (
              <Table.Td onClick={(ev) => ev.stopPropagation()} style={{ cursor: 'default' }}>
                <Stack gap={4}>{knoepfe(e)}</Stack>
              </Table.Td>
            )}
          </Table.Tr>
        )}
      />
      {dialog?.art === 'verwerfen' && (
        <PosteingangVerwerfenDialog
          status={dialog.eintrag.status}
          onClose={() => setDialog(null)}
          onBestaetigt={(grund) => entscheidung.entscheiden(dialog.eintrag.id, 'verwerfen', grund)}
        />
      )}
      {dialog?.art === 'uebernehmen' && (
        <BestaetigenDialog
          titel="Trotzdem übernehmen?"
          bestaetigenText="Trotzdem übernehmen"
          color="blue"
          onClose={() => setDialog(null)}
          onBestaetigt={() => entscheidung.uebernehmenImDialog(dialog.eintrag.id)}
        >
          {uebernehmenHinweise(dialog.eintrag).map((h) => (
            <Text key={h} size="sm">
              {h}
            </Text>
          ))}
          <Text size="sm">Details siehst du, wenn du den Eingang öffnest.</Text>
        </BestaetigenDialog>
      )}
    </>
  );
}

const ANSICHTEN = (Object.keys(ANSICHT_LABELS) as PosteingangAnsicht[]).map((value) => ({
  value,
  label: ANSICHT_LABELS[value],
}));

/** Tab "Posteingang" of the Belege page: Postfach state, open/discarded switch, list. */
export function PosteingangReiter() {
  const [ansicht, setAnsicht] = useState<PosteingangAnsicht>('offen');
  const liste = usePosteingang(ansicht);
  const eintraege = liste.data?.eintraege ?? [];
  return (
    <Stack>
      <PostfachStatus />
      <Group gap={4} wrap="nowrap">
        <SegmentedControl
          size="md"
          value={ansicht}
          onChange={(v) => setAnsicht(v as PosteingangAnsicht)}
          data={ANSICHTEN}
          aria-label="Ansicht"
          visibleFrom="sm"
        />
        <Select
          size="md"
          hiddenFrom="sm"
          style={{ flex: 1 }}
          value={ansicht}
          onChange={(v) => v && setAnsicht(v as PosteingangAnsicht)}
          data={ANSICHTEN}
          allowDeselect={false}
          aria-label="Ansicht"
        />
        <InfoHinweis feld="den Ansichten" text={HILFE.posteingang.ansichten} />
      </Group>
      {liste.isPending && <Loader m="md" aria-label="Posteingang wird geladen" />}
      {liste.isError && <Alert color="red">Der Posteingang konnte nicht geladen werden.</Alert>}
      {liste.data && eintraege.length === 0 && <Text c="dimmed">{ANSICHT_LEERTEXT[ansicht]}</Text>}
      <PosteingangTabelle eintraege={eintraege} ansicht={ansicht} />
    </Stack>
  );
}
