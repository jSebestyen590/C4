import { useState } from 'react';
import { Alert, Anchor, Button, Group, Paper, Stack, Switch, Text } from '@mantine/core';
import { Link } from 'react-router-dom';
import {
  centAnzeigen,
  privatanteilBerechnen,
  type ERechnungLesenDto,
  type Mitglied,
  type Zahlweg,
} from '@c4/shared';
import { BestaetigenDialog } from './BestaetigenDialog';
import { privatHinweis, type BelegFormular } from './belegFormular';
import { ERechnungAnsicht } from './ERechnungAnsicht';
import { belegPfad } from './finanzenDaten';
import { MitgliedSelect } from './MitgliedSelect';

export type ERechnungErkannt = Extract<ERechnungLesenDto, { erkannt: true }>;

/**
 * E-invoice section of the Beleg draft: notes of the prefill, hint to create the Rechnungssteller, duplicate
 * warning, "Aus E-Rechnung übernehmen", the view with a "privat" switch per position (Teilübernahme) and the
 * summary of the private part. The page owns the state; this only renders and calls back.
 */
export function BelegERechnung({
  lesen,
  form,
  dateiUrl,
  mitglieder,
  vereinsCent,
  uebernehmenMitBestaetigung,
  onUebernehmen,
  onPrivat,
  onPrivatAus,
  onPrivatMitglied,
  onRechnungsstellerAnlegen,
  anlegenLaeuft,
  anlegenFehler,
  archivierterId,
  onArchivierungAufheben,
  aufhebenLaeuft,
}: Readonly<{
  lesen: ERechnungErkannt;
  form: BelegFormular;
  dateiUrl: string | null;
  mitglieder: readonly Mitglied[];
  /** Gross sum of the items that are booked (the club's part). */
  vereinsCent: number;
  /** The form already holds items: taking over the suggestion overwrites them, so ask first. */
  uebernehmenMitBestaetigung: boolean;
  onUebernehmen: () => void;
  onPrivat: (index: number) => void;
  /** Takes all private positions back and clears the member (switch "Rechnung enthält private Positionen" off). */
  onPrivatAus: () => void;
  onPrivatMitglied: (sub: string | null) => void;
  onRechnungsstellerAnlegen: () => void;
  anlegenLaeuft: boolean;
  anlegenFehler: string | null;
  /** Archived Rechnungssteller named by the 409 of creating (same name as the invoice's seller). */
  archivierterId: string | null;
  onArchivierungAufheben: (id: string) => void;
  aufhebenLaeuft: boolean;
}>) {
  const [frage, setFrage] = useState(false);
  // Private positions are the exception: the switch shows the "privat" column only when needed.
  const [privatAn, setPrivatAn] = useState(form.privatPositionen.length > 0);
  const [frageAus, setFrageAus] = useState(false);
  const { modell, vorschlag } = lesen;
  const privat =
    modell && form.privatPositionen.length > 0
      ? privatanteilBerechnen(modell, form.privatPositionen)
      : null;
  const hinweis = privatHinweis(form.zahlweg as Zahlweg | null, vereinsCent);
  const neu = lesen.neuerRechnungssteller;
  const archiviert = lesen.archivierterRechnungssteller;
  return (
    <Paper withBorder p="sm" data-testid="erechnung-block">
      <Stack gap="md">
        {lesen.dublette && (
          <Alert color="yellow" title="Mögliche Dublette" role="status">
            Zu dieser Rechnungsnummer gibt es schon den Beleg{' '}
            <Anchor component={Link} to={belegPfad(lesen.dublette.belegId)}>
              {lesen.dublette.nummer}
            </Anchor>{' '}
            vom selben Rechnungssteller. Prüfe, ob die Rechnung doppelt eingereicht wurde.
          </Alert>
        )}
        {archiviert && !form.rechnungsstellerId && (
          <Alert color="blue" title="Rechnungssteller archiviert" role="status">
            <Stack gap="xs" align="flex-start" miw={0}>
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                „{archiviert.name}“ ist archiviert.
              </Text>
              <Button
                onClick={() => onArchivierungAufheben(archiviert.id)}
                loading={aufhebenLaeuft}
                h="auto"
                mih={42}
                py={6}
                maw="100%"
                styles={{ label: { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}
              >
                Archivierung aufheben
              </Button>
            </Stack>
          </Alert>
        )}
        {neu && !form.rechnungsstellerId && (
          <Alert color="blue" title="Rechnungssteller nicht gefunden" role="status">
            <Stack gap="xs" align="flex-start" miw={0}>
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                „{neu.name}“ gibt es noch nicht
                {neu.ustId ? ` (USt-IdNr. ${neu.ustId})` : ''}
                {!neu.ustId && neu.steuernummer ? ` (Steuernummer ${neu.steuernummer})` : ''}.
              </Text>
              <Button
                onClick={onRechnungsstellerAnlegen}
                loading={anlegenLaeuft}
                h="auto"
                mih={42}
                py={6}
                maw="100%"
                styles={{ label: { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}
              >
                Rechnungssteller „{neu.name}“ anlegen
              </Button>
              {anlegenFehler && (
                <Text size="sm" c="red">
                  {anlegenFehler}
                </Text>
              )}
              {archivierterId && (
                <Button
                  onClick={() => onArchivierungAufheben(archivierterId)}
                  loading={aufhebenLaeuft}
                  h="auto"
                  mih={42}
                  py={6}
                  maw="100%"
                  styles={{ label: { whiteSpace: 'normal', overflowWrap: 'anywhere' } }}
                >
                  Archivierung aufheben
                </Button>
              )}
            </Stack>
          </Alert>
        )}
        {vorschlag && vorschlag.hinweise.length > 0 && (
          <Alert color="blue" role="status">
            <Stack gap={2}>
              {vorschlag.hinweise.map((h) => (
                <Text key={h} size="sm">
                  {h}
                </Text>
              ))}
            </Stack>
          </Alert>
        )}
        {vorschlag && (
          <Group>
            <Button
              variant="default"
              onClick={() => (uebernehmenMitBestaetigung ? setFrage(true) : onUebernehmen())}
            >
              Aus E-Rechnung übernehmen
            </Button>
          </Group>
        )}
        {modell && (
          <Switch
            size="md"
            label="Rechnung enthält private Positionen"
            checked={privatAn}
            onChange={(e) => {
              if (e.currentTarget.checked) setPrivatAn(true);
              else if (form.privatPositionen.length > 0) setFrageAus(true);
              else setPrivatAn(false);
            }}
          />
        )}
        <ERechnungAnsicht
          modell={modell}
          pruefung={lesen.pruefung}
          bezugBeleg={lesen.bezugBeleg}
          dateiUrl={dateiUrl}
          dateiName={form.datei?.name}
          privatPositionen={form.privatPositionen}
          onPrivat={modell && privatAn ? onPrivat : undefined}
        />
        {privat && (
          <Paper withBorder p="sm" bg="var(--mantine-color-yellow-0)" data-testid="privatanteil">
            <Stack gap="xs">
              <Text fw={600}>Privatanteil {centAnzeigen(privat.bruttoCent)}</Text>
              <Text size="sm" c="dimmed">
                Teilbeleg: {form.privatPositionen.length}{' '}
                {form.privatPositionen.length === 1 ? 'Position ist' : 'Positionen sind'} privat und{' '}
                {form.privatPositionen.length === 1 ? 'wird' : 'werden'} nicht als Posten gebucht
                (netto {centAnzeigen(privat.nettoCent)}, Steuer {centAnzeigen(privat.steuerCent)}).
              </Text>
              <MitgliedSelect
                label="Mitglied (Privatanteil)"
                placeholder="Mitglied suchen (optional)"
                mitglieder={mitglieder.filter((m) => !m.deaktiviert)}
                value={form.privatMitgliedId}
                onChange={onPrivatMitglied}
                clearable
              />
              {hinweis && (
                <Text size="sm" role="status">
                  {hinweis}
                </Text>
              )}
            </Stack>
          </Paper>
        )}
      </Stack>
      {frageAus && (
        <BestaetigenDialog
          titel="Private Positionen zurücknehmen"
          bestaetigenText="Zurücknehmen"
          color="blue"
          onClose={() => setFrageAus(false)}
          onBestaetigt={async () => {
            onPrivatAus();
            setPrivatAn(false);
            setFrageAus(false);
          }}
        >
          Alle privaten Positionen werden wieder als Vereinsposten übernommen, das Mitglied des
          Privatanteils wird geleert.
        </BestaetigenDialog>
      )}
      {frage && (
        <BestaetigenDialog
          titel="Aus E-Rechnung übernehmen"
          bestaetigenText="Übernehmen"
          color="blue"
          onClose={() => setFrage(false)}
          onBestaetigt={async () => {
            onUebernehmen();
            setFrage(false);
          }}
        >
          Der Rechnungssteller (sofern erkannt), die Posten, das Belegdatum, die Rechnungsnummer und
          die Belegsumme werden durch die Angaben der E-Rechnung ersetzt.
        </BestaetigenDialog>
      )}
    </Paper>
  );
}
