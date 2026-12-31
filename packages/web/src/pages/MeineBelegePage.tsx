import {
  Alert,
  Badge,
  Button,
  Collapse,
  Grid,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  centAnzeigen,
  heuteBerlin,
  type Gegendert,
  EINREICHUNG_STATUS_LABELS,
  type EinreichungDto,
  type EinreichungStatus,
  type MeineAuslagenDto,
} from '@c4/shared';
import { datumDe, einreichungPfad, useEinreichungen, useMeineAuslagen } from '../finanzenDaten';
import { KennzahlKachel, tageAnzeige } from '../KennzahlKachel';
import { KlickKarte } from '../KartenOderTabelle';
import { InfoHinweis } from '../InfoHinweis';
import { HILFE } from '../finanzenHilfe';
import { useBreit } from '../useBreit';

const GEBUCHT_VON: Gegendert = {
  maennlich: 'Vom Finanzer gebucht',
  weiblich: 'Von der Finanzerin gebucht',
  neutral: 'Von der Finanzer:in gebucht',
};

export const EINREICHUNG_FARBE: Record<EinreichungStatus, string> = {
  eingereicht: 'blue',
  verworfen: 'red',
  gebucht: 'green',
  erstattet: 'teal',
  storniert: 'gray',
};

export function EinreichungStatusBadge({ status }: Readonly<{ status: EinreichungStatus }>) {
  return (
    <Badge color={EINREICHUNG_FARBE[status]} variant="light" size="lg">
      {EINREICHUNG_STATUS_LABELS[status]}
    </Badge>
  );
}

/** One own submission as a card; the whole card opens the detail view. */
export function EinreichungKarte({ e }: Readonly<{ e: EinreichungDto }>) {
  return (
    <KlickKarte to={einreichungPfad(e.id)}>
      <Stack gap={6}>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Text fw={600} truncate>
              {e.rechnungssteller ?? 'Ohne Rechnungssteller'}
            </Text>
            <Text c="dimmed" size="sm">
              {datumDe(e.belegdatum)}
            </Text>
          </Stack>
          <Stack gap={0} align="flex-end">
            <Text fw={600} style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              {e.betragCent === null ? '–' : centAnzeigen(e.betragCent)}
            </Text>
            {e.gebuchtCent !== null && e.betragCent !== null && e.gebuchtCent !== e.betragCent && (
              <Text size="sm" c="red" ta="right">
                {GEBUCHT_VON[e.gebuchtVonAnrede ?? 'neutral']}: {centAnzeigen(e.gebuchtCent)}
              </Text>
            )}
          </Stack>
        </Group>
        <Group gap="xs">
          <EinreichungStatusBadge status={e.status} />
          {e.belegNummer && (
            <Text size="sm" c="dimmed">
              Beleg {e.belegNummer}
            </Text>
          )}
        </Group>
        {e.status === 'verworfen' && e.verworfenGrund && (
          <Text size="sm" c="red">
            Grund: {e.verworfenGrund}
          </Text>
        )}
      </Stack>
    </KlickKarte>
  );
}

/** Two lines "Gebucht" (booked sum) and "Eingereicht" (submissions not yet booked). */
function GebuchtEingereicht({
  gebucht,
  eingereicht,
}: Readonly<{ gebucht: number; eingereicht: number }>) {
  return (
    <>
      {(
        [
          ['Gebucht', gebucht],
          ['Eingereicht', eingereicht],
        ] as const
      ).map(([text, cent]) => (
        <Group key={text} justify="space-between" wrap="nowrap" gap="xs">
          <Text fw={700} fz="md">
            {text}:
          </Text>
          <Text fw={700} fz="md" style={{ whiteSpace: 'nowrap' }}>
            {centAnzeigen(cent)}
          </Text>
        </Group>
      ))}
    </>
  );
}

/**
 * The open sum as sentences: the main one, and a second one for submissions not booked yet (they are
 * not part of `offenCent`).
 */
export function auslagenSaetze(offenCent: number, anzahl: number, summeCent: number) {
  const belege = `${anzahl} ${anzahl === 1 ? 'eingereichter Beleg' : 'eingereichte Belege'} über ${centAnzeigen(summeCent)}`;
  if (offenCent === 0) {
    const satz =
      anzahl === 0
        ? 'Für dich ist gerade nichts offen.'
        : `${belege} ${anzahl === 1 ? 'wird' : 'werden'} noch geprüft.`;
    return { satz, zusatz: null };
  }
  const betrag = centAnzeigen(Math.abs(offenCent));
  return {
    satz:
      offenCent > 0
        ? `Du bekommst noch ${betrag} zurück.`
        : `Du schuldest dem Verein noch ${betrag}.`,
    zusatz:
      anzahl === 0
        ? null
        : `Dazu ${belege}, ${anzahl === 1 ? 'der noch geprüft wird' : 'die noch geprüft werden'}.`,
  };
}

/**
 * Overview of the own Auslagen: booked figures from the API (`a`, null before the first booked
 * Beleg) plus the submissions not booked yet; negative open sum means the member owes the Verein.
 */
export function MeineAuslagenKarte({
  a,
  einreichungen,
}: Readonly<{
  a: MeineAuslagenDto | null;
  einreichungen: readonly EinreichungDto[];
}>) {
  const jahr = a?.jahr.jahr ?? Number(heuteBerlin().slice(0, 4));
  const offen = einreichungen.filter((e) => e.status === 'eingereicht');
  const summe = (l: readonly EinreichungDto[]) => l.reduce((s, e) => s + (e.betragCent ?? 0), 0);
  const imJahr = offen.filter((e) => e.belegdatum?.startsWith(`${jahr}-`));
  const offenCent = a?.offenCent ?? 0;
  const anzahl = (a?.offenAnzahl ?? 0) + offen.length;
  const tage = a ? (a.jahr.verzoegerungEinreichung ?? a.jahr.verzoegerungBeleg) : null;
  // From `sm` on the figures are always shown; on phones they start folded away behind a button.
  const breit = useBreit();
  const [kennzahlen, setKennzahlen] = useState(false);
  const { satz, zusatz } = auslagenSaetze(offenCent, offen.length, summe(offen));
  const kacheln = (
    // Phone: the two-line tiles take the full width, the others share a row.
    <Grid aria-label="Meine Auslagen">
      <Grid.Col span={{ base: 12, sm: 6, lg: 3 }}>
        <KennzahlKachel
          label={offenCent < 0 ? 'Du schuldest' : 'Offen'}
          wert={<GebuchtEingereicht gebucht={Math.abs(offenCent)} eingereicht={summe(offen)} />}
          zusatz={
            anzahl === 0
              ? 'nichts offen'
              : `${anzahl} ${anzahl === 1 ? 'Beleg' : 'Belege'}${
                  a?.aeltesteOffen
                    ? `, älteste gebuchte seit ${a.aeltesteOffen.tage} ${a.aeltesteOffen.tage === 1 ? 'Tag' : 'Tagen'}`
                    : ''
                }`
          }
        />
      </Grid.Col>
      <Grid.Col span={{ base: 12, sm: 6, lg: 3 }}>
        <KennzahlKachel
          label={`Ausgelegt ${jahr}`}
          wert={<GebuchtEingereicht gebucht={a?.jahr.summeCent ?? 0} eingereicht={summe(imJahr)} />}
        />
      </Grid.Col>
      <Grid.Col span={{ base: 6, lg: 3 }}>
        <KennzahlKachel
          label={`Erstattet ${jahr}`}
          wert={centAnzeigen(a?.jahr.erstattetCent ?? 0)}
        />
      </Grid.Col>
      <Grid.Col span={{ base: 6, lg: 3 }}>
        <KennzahlKachel label="Ø bis zur Erstattung" wert={tageAnzeige(tage)} />
      </Grid.Col>
    </Grid>
  );
  return (
    <Stack gap="xs">
      <Group gap={4}>
        <Title order={4}>Meine Auslagen</Title>
        <InfoHinweis feld="Status" text={HILFE.belege.einreichungStatus} />
      </Group>
      <Text fz="lg" fw={600}>
        {satz}
      </Text>
      {zusatz && (
        <Text size="sm" c="dimmed">
          {zusatz}
        </Text>
      )}
      {breit ? (
        kacheln
      ) : (
        <>
          <Button
            variant="subtle"
            aria-expanded={kennzahlen}
            onClick={() => setKennzahlen((k) => !k)}
            style={{ alignSelf: 'flex-start' }}
          >
            {kennzahlen ? 'Kennzahlen ausblenden' : 'Kennzahlen anzeigen'}
          </Button>
          <Collapse expanded={kennzahlen}>{kacheln}</Collapse>
        </>
      )}
    </Stack>
  );
}

/** "Meine Belege": the member's own submissions. */
export function MeineBelegePage() {
  const liste = useEinreichungen();
  const auslagen = useMeineAuslagen();
  return (
    <Stack gap="md">
      <Group justify="space-between" align="center">
        <Title order={2}>Meine Belege</Title>
      </Group>
      <Text c="dimmed" size="sm">
        Reiche Belege für Einkäufe aus eigener Tasche ein. Die Finanzer:innen buchen sie und
        erstatten dir den Betrag.
      </Text>
      <Button
        component={Link}
        to="/belege/einreichen"
        size="md"
        leftSection={<IconPlus size={20} />}
        fullWidth
      >
        Beleg einreichen
      </Button>
      {auslagen.isSuccess && liste.data && (auslagen.data || liste.data.length > 0) && (
        <MeineAuslagenKarte a={auslagen.data} einreichungen={liste.data} />
      )}
      {liste.isPending && <Loader />}
      {liste.isError && <Alert color="red">Deine Belege konnten nicht geladen werden.</Alert>}
      {liste.data?.length === 0 && <Text c="dimmed">Du hast noch keinen Beleg eingereicht.</Text>}
      <Stack gap="sm">
        {liste.data?.map((e) => (
          <EinreichungKarte key={e.id} e={e} />
        ))}
      </Stack>
    </Stack>
  );
}
