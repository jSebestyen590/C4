import {
  Alert,
  Anchor,
  Button,
  Group,
  Loader,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { BereichLink } from '../BereichLink';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RECHNUNG_TEXT_PLATZHALTER,
  RECHNUNG_TEXT_STANDARD,
  RECHNUNG_VERSAND_BETREFF_STANDARD,
  RECHNUNG_VERSAND_PLATZHALTER,
  RECHNUNG_VERSAND_TEXT_STANDARD,
  RECHNUNG_ZAHLUNGSZIEL_STANDARD,
  rechnungEinstellungenEingabeSchema,
  type RechnungBuchhaltungDto,
  type RechnungEinstellungenDto,
  type RechnungVorstandDto,
} from '@c4/shared';
import { AdressFelder } from '../AdressFelder';
import { useApi } from '../api';
import { useAuth } from '../auth';
import { formatDatumZeit } from '../datum';
import { FeldZeile } from '../FeldZeile';
import { jsonOderFehler, useKonten, useRechnungEinstellungen } from '../finanzenDaten';
import { HILFE } from '../finanzenHilfe';
import { FeldLabel, InfoHinweis } from '../InfoHinweis';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { erloesKonten } from '../rechnungFormular';
import { StatusName } from '../StatusAnzeige';
import { fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

interface Werte {
  vereinsname: string;
  strasse: string;
  plz: string;
  ort: string;
  land: string;
  steuernummer: string;
  ustId: string;
  bankName: string;
  iban: string;
  bic: string;
  register: string;
  kontaktName: string;
  kontaktTelefon: string;
  kontaktEmail: string;
  rechnungEmail: string;
  versandBetreff: string;
  versandText: string;
  fusstext: string;
  zahlungszielTage: string;
  erloesKontoWaren: string | null;
}

const werteVon = (e: RechnungEinstellungenDto | null | undefined): Werte => ({
  vereinsname: e?.vereinsname ?? '',
  strasse: e?.strasse ?? '',
  plz: e?.plz ?? '',
  ort: e?.ort ?? '',
  land: e?.land ?? 'DE',
  steuernummer: e?.steuernummer ?? '',
  ustId: e?.ustId ?? '',
  bankName: e?.bankName ?? '',
  iban: e?.iban ?? '',
  bic: e?.bic ?? '',
  register: e?.register ?? '',
  kontaktName: e?.kontaktName ?? '',
  kontaktTelefon: e?.kontaktTelefon ?? '',
  kontaktEmail: e?.kontaktEmail ?? '',
  rechnungEmail: e?.rechnungEmail ?? '',
  versandBetreff: e?.versandBetreff ?? RECHNUNG_VERSAND_BETREFF_STANDARD,
  versandText: e?.versandText ?? RECHNUNG_VERSAND_TEXT_STANDARD,
  fusstext: e?.fusstext ?? RECHNUNG_TEXT_STANDARD,
  zahlungszielTage: String(e?.zahlungszielTage ?? RECHNUNG_ZAHLUNGSZIEL_STANDARD),
  erloesKontoWaren: e?.erloesKontoWaren ?? null,
});

/** The club data printed on the invoices (the newest version counts); saving adds a new version. */
export function FinanzenRechnungEinstellungenPage() {
  const einstellungen = useRechnungEinstellungen({ eigeneFehlermeldung: true });
  return (
    <Stack maw={800}>
      <ZurueckLink to="/finanzen/rechnungen">Rechnungen</ZurueckLink>
      <Group gap={4}>
        <Title order={2}>Rechnungs-Einstellungen</Title>
        <InfoHinweis feld="Rechnungs-Einstellungen" text={HILFE.rechnungen.einstellungen} />
      </Group>
      {einstellungen.isPending && <Loader m="md" aria-label="Wird geladen" />}
      {einstellungen.isError && (
        <Alert color="red">Die Einstellungen konnten nicht geladen werden.</Alert>
      )}
      {einstellungen.data !== undefined && (
        <Formular key={einstellungen.data?.id ?? 'neu'} aktuell={einstellungen.data} />
      )}
    </Stack>
  );
}

/** The Vorstand printed on the invoices comes from the Posten flagged as Vorstandsposten. */
function VorstandAnzeige({ vorstand }: Readonly<{ vorstand: RechnungVorstandDto[] | undefined }>) {
  const zumPosten = (
    <Anchor component={Link} to="/posten">
      Zu den Posten
    </Anchor>
  );
  return (
    <Stack gap="xs">
      <Text fw={500}>Vorstand</Text>
      {vorstand && vorstand.length > 0 ? (
        <Stack gap={2}>
          {vorstand.map((v) => (
            <Text key={`${v.postenId}:${v.mitglied.sub}`} size="sm">
              {v.postenName}:{' '}
              <BereichLink to={mitgliedLink(v.mitglied)}>
                <StatusName status={v.mitglied.status}>{mitgliedName(v.mitglied)}</StatusName>
              </BereichLink>{' '}
              ({v.mitglied.vorname} {v.mitglied.nachname})
            </Text>
          ))}
        </Stack>
      ) : (
        <Alert color="orange">
          Kein Vorstandsposten ist aktuell besetzt. Ohne Vorstand kannst du keine Rechnung stellen.{' '}
          {zumPosten}
        </Alert>
      )}
      <Text size="sm" c="dimmed">
        Der Vorstand kommt aus den Posten, die als Vorstandsposten markiert sind. Auf der Rechnung
        steht er mit Klarnamen. {vorstand && vorstand.length > 0 && zumPosten}
      </Text>
    </Stack>
  );
}

/** Buttons that copy the contact data of the current Buchhaltung into the form (saving makes it count). */
function BuchhaltungUebernehmen({
  buchhaltung,
  uebernehmen,
}: Readonly<{
  buchhaltung: RechnungBuchhaltungDto[];
  uebernehmen: (b: RechnungBuchhaltungDto) => void;
}>) {
  if (buchhaltung.length === 0)
    return (
      <Text size="sm" c="dimmed">
        Der Posten Buchhaltung ist derzeit nicht besetzt.
      </Text>
    );
  return (
    <Stack gap="xs">
      {buchhaltung.map((b) => (
        <Group key={b.mitglied.sub} gap="xs" align="center">
          <Button variant="light" size="md" onClick={() => uebernehmen(b)}>
            {buchhaltung.length === 1
              ? `Von ${b.postenName} übernehmen`
              : `Von ${mitgliedName(b.mitglied)} übernehmen`}
          </Button>
          {buchhaltung.length === 1 && (
            <Text size="sm">
              <StatusName status={b.mitglied.status}>{mitgliedName(b.mitglied)}</StatusName>
            </Text>
          )}
        </Group>
      ))}
    </Stack>
  );
}

function Formular({ aktuell }: Readonly<{ aktuell: RechnungEinstellungenDto | null }>) {
  const api = useApi();
  const qc = useQueryClient();
  const { can } = useAuth();
  const darf = can('finanzen:verwalten');
  const konten = useKonten(false);
  const [werte, setWerte] = useState(() => werteVon(aktuell));
  const [versucht, setVersucht] = useState(false);
  const [gespeichert, setGespeichert] = useState(false);
  const setze = <K extends keyof Werte>(feld: K, wert: Werte[K]) => {
    setGespeichert(false);
    setWerte((w) => ({ ...w, [feld]: wert }));
  };

  const eingabe = rechnungEinstellungenEingabeSchema.safeParse({
    ...werte,
    zahlungszielTage:
      werte.zahlungszielTage.trim() === '' ? undefined : Number(werte.zahlungszielTage),
  });
  const fehler = (feld: keyof Werte): string | undefined =>
    versucht && !eingabe.success
      ? eingabe.error.issues.find((i) => i.path[0] === feld)?.message
      : undefined;

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      if (!eingabe.success) throw new Error('Bitte fülle alle Pflichtfelder aus.');
      return jsonOderFehler(
        await api.finanzen['rechnung-einstellungen'].$post({ json: eingabe.data }),
      );
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['finanzen', 'rechnungEinstellungen'] });
      setGespeichert(true);
    },
  });

  const text = (
    feld: keyof Werte,
    label: string,
    extra: { maxLength: number; optional?: boolean; hilfe?: string },
  ) => (
    <TextInput
      label={
        extra.hilfe ? (
          <FeldLabel text={extra.optional ? `${label} (optional)` : label} hilfe={extra.hilfe} />
        ) : extra.optional ? (
          `${label} (optional)`
        ) : (
          label
        )
      }
      maxLength={extra.maxLength}
      value={werte[feld] as string}
      onChange={(e) => setze(feld, e.currentTarget.value as never)}
      error={fehler(feld)}
      disabled={!darf}
    />
  );
  const mehrzeilig = (
    feld: keyof Werte,
    label: string,
    extra: { maxLength: number; optional?: boolean; beschreibung?: string },
  ) => (
    <Textarea
      label={extra.optional ? `${label} (optional)` : label}
      description={extra.beschreibung}
      autosize
      minRows={2}
      maxLength={extra.maxLength}
      value={werte[feld] as string}
      onChange={(e) => setze(feld, e.currentTarget.value as never)}
      error={fehler(feld)}
      disabled={!darf}
    />
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setVersucht(true);
        if (eingabe.success && darf) speichern.mutate();
      }}
    >
      <Stack gap="md">
        {aktuell ? (
          <Text size="sm" c="dimmed">
            Stand: {formatDatumZeit(aktuell.erstelltAm)}
            {aktuell.erstelltVon && (
              <>
                {', zuletzt geändert von '}
                <StatusName status={aktuell.erstelltVon.status}>
                  {mitgliedName(aktuell.erstelltVon)}
                </StatusName>
              </>
            )}
            . Rechnungen, die schon gestellt sind, behalten ihre Angaben.
          </Text>
        ) : (
          <Alert color="blue">
            Noch nichts hinterlegt. Ohne diese Angaben lässt sich keine Rechnung stellen.
          </Alert>
        )}
        {!darf && (
          <Alert color="gray">
            Nur mit dem Recht „Finanzen verwalten“ lassen sich die Angaben ändern.
          </Alert>
        )}
        <VorstandAnzeige vorstand={aktuell?.vorstand} />
        <FeldZeile cols={{ base: 1, sm: 2 }} spacing="md" verticalSpacing={0}>
          {text('vereinsname', 'Vereinsname', { maxLength: 120 })}
          {text('steuernummer', 'Steuernummer', { maxLength: 40 })}
          {text('ustId', 'USt-IdNr.', { maxLength: 40, optional: true })}
          {text('bankName', 'Bank', { maxLength: 120 })}
          {text('iban', 'IBAN', { maxLength: 40 })}
          {text('bic', 'BIC', { maxLength: 20 })}
          {text('register', 'Vereinsregister', { maxLength: 200, optional: true })}
        </FeldZeile>
        <Stack gap="xs">
          <Text fw={500}>Anschrift des Vereins</Text>
          <AdressFelder
            werte={werte}
            onAendern={(patch) => {
              setGespeichert(false);
              setWerte((w) => ({ ...w, ...patch }));
            }}
            fehler={{
              strasse: fehler('strasse'),
              plz: fehler('plz'),
              ort: fehler('ort'),
              land: fehler('land'),
            }}
            disabled={!darf}
          />
        </Stack>
        <Stack gap="xs">
          <FeldLabel
            text="Ansprechpartner:in (optional)"
            hilfe={HILFE.rechnungen.kontaktpersonEinstellung}
          />
          {darf && (
            <BuchhaltungUebernehmen
              buchhaltung={aktuell?.buchhaltung ?? []}
              uebernehmen={(b) => {
                setGespeichert(false);
                setWerte((w) => ({
                  ...w,
                  kontaktName: b.name,
                  kontaktTelefon: b.telefon ?? '',
                  kontaktEmail: b.email ?? '',
                }));
              }}
            />
          )}
          <FeldZeile cols={{ base: 1, sm: 3 }} spacing="md" verticalSpacing={0}>
            {text('kontaktName', 'Name', { maxLength: 120, optional: true })}
            {text('kontaktTelefon', 'Telefon', { maxLength: 40, optional: true })}
            {text('kontaktEmail', 'E-Mail', { maxLength: 200, optional: true })}
          </FeldZeile>
          {text('rechnungEmail', 'E-Mail-Absender für Rechnungen', {
            maxLength: 200,
            optional: true,
            hilfe: HILFE.rechnungen.absenderMail,
          })}
        </Stack>
        {mehrzeilig('fusstext', 'Text unter den Posten', {
          maxLength: 1000,
          optional: true,
          beschreibung: `Steht unter der Summe jeder Rechnung. Platzhalter: ${RECHNUNG_TEXT_PLATZHALTER.map((p) => `${p.platzhalter} (${p.beschreibung})`).join(', ')}. Leer: Standardtext.`,
        })}
        <Stack gap="xs">
          <FeldLabel text="Versand per Mail" hilfe={HILFE.rechnungen.versand} />
          {text('versandBetreff', 'Betreff', { maxLength: 200, optional: true })}
          {mehrzeilig('versandText', 'Text', {
            maxLength: 2000,
            optional: true,
            beschreibung: `Platzhalter: ${RECHNUNG_VERSAND_PLATZHALTER.map((p) => `${p.platzhalter} (${p.beschreibung})`).join(', ')}. Leer: Standardtext. Der Versand selbst folgt noch.`,
          })}
        </Stack>
        <FeldZeile cols={{ base: 1, sm: 2 }} spacing="md" verticalSpacing={0}>
          <TextInput
            label="Zahlungsziel in Tagen"
            inputMode="numeric"
            maxLength={3}
            value={werte.zahlungszielTage}
            onChange={(e) => setze('zahlungszielTage', e.currentTarget.value.replace(/\D/g, ''))}
            error={fehler('zahlungszielTage')}
            disabled={!darf}
          />
          <Select
            label="Erlös-Kategorie für Waren (optional)"
            description="Vorbelegung bei Ware-Posten."
            placeholder="Keine Vorbelegung"
            clearable
            searchable
            data={erloesKonten(konten.data ?? []).map((k) => ({ value: k.id, label: k.name }))}
            value={werte.erloesKontoWaren}
            onChange={(v) => setze('erloesKontoWaren', v)}
            disabled={!darf}
          />
        </FeldZeile>
        {speichern.isError && (
          <Alert color="red">
            {fehlerText(speichern.error, 'Das Speichern ist fehlgeschlagen.')}
          </Alert>
        )}
        {gespeichert && <Alert color="green">Die Einstellungen sind gespeichert.</Alert>}
        {versucht && !eingabe.success && (
          <Alert color="red">Bitte prüfe die markierten Felder.</Alert>
        )}
        {darf && (
          <Group>
            <Button type="submit" loading={speichern.isPending}>
              Speichern
            </Button>
          </Group>
        )}
      </Stack>
    </form>
  );
}
