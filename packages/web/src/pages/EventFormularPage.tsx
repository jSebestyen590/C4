import {
  Alert,
  Anchor,
  Box,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ausVorlage,
  serieEventErsetzen,
  serieEventNeutral,
  berlinZuUtc,
  datumBerlin,
  betriebDatum,
  datumPlusTage,
  eventEingabeSchema,
  heuteBerlin,
  schichtBezeichnung,
  zeitenAus,
  zeitspanne,
  type DienstformDto,
  type SchichtArt,
  type DienstPerson,
  type EventDto,
  type EventEingabe,
  type EventKategorieDto,
  type EventArt,
  type EventDauer,
  type TeilnahmeDto,
  type TeilnahmeKreis,
  type VorlageDto,
} from '@c4/shared';
import { kalenderLink } from '../kalenderZeit';
import { useApi } from '../api';
import { DatumFeld } from '../DatumFeld';
import { ZeitraumFeld } from '../ZeitraumFeld';
import {
  bedarfFelder,
  fehlerAusIssues,
  KopfFelder,
  neueSchichtWerte,
  neuerKey,
  SchichtListeEditor,
  teilnahmeNachKategorie,
  UhrzeitFelder,
  type KopfWerte,
  type SchichtFehler,
  type SchichtBasis,
} from '../KalenderFormular';
import { PersonName } from '../KalenderAnzeige';
import { MitgliedSelect } from '../MitgliedSelect';
import { useMitgliederListe } from '../organisator';
import {
  eingeladeneAus,
  keineTeilnahme,
  TeilnahmeFelder,
  teilnahmeKreisAus,
  teilnahmeWerteAus,
  type TeilnahmeWerte,
} from '../TeilnahmeFelder';
import {
  kalenderInvalidieren,
  useDienstformen,
  useEventKategorien,
  vorlageTitel,
  useKalenderEvent,
  useKalenderEvents,
  useSerien,
  useVorlagen,
} from '../kalenderDaten';
import { ApiFehler, fehlerText, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';
import { MitgliederMultiSelect } from '../MitgliedSelect';
import { useEinladungsvorschlag, useSchulung } from '../schulungDaten';
import { SchulungEinladungFelder } from '../SchulungEinladungFelder';

interface EventSchichtForm extends SchichtBasis {
  /** Set for Schichten that already exist, so their Dienste are kept. */
  id?: string;
  /** Date of an Aufbau/Putzen Schicht; Betrieb Schichten follow the event date. */
  datum: string;
  beginnZeit: string;
  endeZeit: string;
}

interface EventWerte extends KopfWerte {
  datum: string;
  /**
   * Calendar date of the end instant; only used for multi-day Kategorien. For whole days it is the
   * day after the last one (the event ends at midnight).
   */
  bis: string;
  beginnZeit: string;
  endeZeit: string;
  teilnahme: TeilnahmeWerte;
  verantwortlichSub: string | null;
  schichten: EventSchichtForm[];
  /** Create the OneDrive photo folder on save (only offered while the event has none). */
  bilderOrdner: boolean;
}

/** A Dienst that saving would delete (the API answers 409 with this list). */
interface Betroffener {
  dienstId: string;
  schichtId: string;
  schichtArt: SchichtArt;
  schichtBeginn: string;
  schichtEnde: string;
  dienstformId: string | null;
  person: DienstPerson;
  grund: 'schicht' | 'bedarf';
}

/** What saving would delete (the API answers 409 with these lists). */
interface Entfernung {
  dienste: Betroffener[];
  teilnahmen: TeilnahmeDto[];
}

interface EventDaten {
  titel: string;
  beschreibung: string | null;
  kategorieId: string | null;
  beginn: string;
  ende: string;
  teilnahmeStatus: TeilnahmeKreis;
  /** Subs of the individually invited members. */
  eingeladen: readonly string[];
  verantwortlichSub?: string | null;
  bilderOrdner?: boolean;
  schichten: {
    id?: string;
    art: EventSchichtForm['art'];
    beginn: string;
    ende: string;
    bedarfe?: { dienstformId: string; minimum: number; wunsch: number }[];
    minimum?: number | null;
    wunsch?: number | null;
  }[];
}

function werteAus(e: EventDaten): EventWerte {
  return {
    ...zeitenAus(e.beginn, e.ende),
    bis: datumBerlin(e.ende),
    titel: e.titel,
    beschreibung: e.beschreibung ?? '',
    kategorieId: e.kategorieId,
    teilnahme: teilnahmeWerteAus(e.teilnahmeStatus, e.eingeladen),
    verantwortlichSub: e.verantwortlichSub ?? null,
    bilderOrdner: e.bilderOrdner ?? false,
    schichten: e.schichten.map((s) => ({
      key: s.id ?? neuerKey(),
      id: s.id,
      art: s.art,
      ...zeitenAus(s.beginn, s.ende),
      bedarfe:
        s.art === 'betrieb' && s.bedarfe?.length
          ? s.bedarfe.map((b) => ({ ...b }))
          : neueSchichtWerte().bedarfe,
      minimum: s.minimum ?? 1,
      wunsch: s.wunsch ?? 2,
    })),
  };
}

const werteAusEvent = (e: EventDto): EventWerte =>
  werteAus({
    ...e,
    kategorieId: e.kategorie?.id ?? null,
    verantwortlichSub: e.verantwortlich?.sub ?? null,
    eingeladen: e.teilnahmen.filter((t) => t.eingeladen).map((t) => t.person.sub),
  });

function leereWerte(datum: string): EventWerte {
  return {
    titel: '',
    beschreibung: '',
    kategorieId: null,
    datum,
    bis: datum,
    beginnZeit: '20:00',
    endeZeit: '23:00',
    teilnahme: keineTeilnahme(),
    verantwortlichSub: null,
    bilderOrdner: false,
    schichten: [],
  };
}

/**
 * Begin and end instants of a Schicht form; in one-day events Betrieb follows the event date (see
 * `betriebDatum`), otherwise every Schicht has its own date.
 */
function schichtSpanne(w: EventWerte, s: EventSchichtForm, dauer: EventDauer) {
  const datum =
    s.art === 'betrieb' && dauer === 'eintaegig'
      ? betriebDatum(w.datum, w.beginnZeit, s.beginnZeit)
      : s.datum;
  return datum && s.beginnZeit && s.endeZeit ? zeitspanne(datum, s.beginnZeit, s.endeZeit) : null;
}

/** Begin and end of the event as the Kategorie's `dauer` shows them. */
function eventZeiten(w: EventWerte, dauer: EventDauer) {
  if (dauer === 'eintaegig') return zeitspanne(w.datum, w.beginnZeit, w.endeZeit);
  if (dauer === 'ganztaegig') {
    return { beginn: berlinZuUtc(w.datum, '00:00'), ende: berlinZuUtc(w.bis, '00:00') };
  }
  return { beginn: berlinZuUtc(w.datum, w.beginnZeit), ende: berlinZuUtc(w.bis, w.endeZeit) };
}

/** Keeps the end after the start when the Kategorie (and so the kind of dates) changes. */
function datenNachDauer(w: EventWerte, dauer: EventDauer): EventWerte {
  if (dauer === 'ganztaegig') {
    return { ...w, bis: w.bis > w.datum ? w.bis : datumPlusTage(w.datum, 1) };
  }
  if (dauer === 'mehrtaegig' && w.bis < w.datum) return { ...w, bis: w.datum };
  return w;
}

/** Form values -> API input; German error texts (general and per Schicht field) when invalid. */
function eingabeBauen(
  w: EventWerte,
  art: EventArt | null,
  dauer: EventDauer,
): { fehler: string; schichtFehler?: Record<number, SchichtFehler> } | { json: EventEingabe } {
  const roh = rohEingabe(w, art, dauer);
  if (!roh) return { fehler: 'Bitte gib bei allen Zeiten ein Datum und Uhrzeiten an.' };
  const geprueft = eventEingabeSchema.safeParse(roh);
  if (!geprueft.success) {
    const { schichten, allgemein } = fehlerAusIssues(geprueft.error.issues);
    return { fehler: allgemein ?? 'Ungültige Eingabe.', schichtFehler: schichten };
  }
  return { json: geprueft.data };
}

/** Only what the Kategorie's kind allows is sent: Schichten for Dienste, the circle for Teilnahme. */
function rohEingabe(w: EventWerte, art: EventArt | null, dauer: EventDauer) {
  if (!w.datum) return null;
  if (dauer === 'ganztaegig' ? !w.bis : !w.beginnZeit || !w.endeZeit) return null;
  if (dauer === 'mehrtaegig' && !w.bis) return null;
  const schichten = [];
  for (const s of art === 'teilnahme' ? [] : w.schichten) {
    const spanne = schichtSpanne(w, s, dauer);
    if (!spanne) return null;
    schichten.push({ id: s.id, ...spanne, ...bedarfFelder(s) });
  }
  return {
    titel: w.titel,
    beschreibung: w.beschreibung,
    kategorieId: w.kategorieId,
    ...eventZeiten(w, dauer),
    teilnahmeStatus: art === 'teilnahme' ? teilnahmeKreisAus(w.teilnahme) : null,
    eingeladen: art === 'teilnahme' ? eingeladeneAus(w.teilnahme) : [],
    verantwortlichSub: w.verantwortlichSub,
    ...(w.bilderOrdner && { bilderOrdner: true }),
    schichten,
  };
}

/**
 * Date and times of the event for the Kategorie's `dauer`: one date with times, start and end date
 * with times, or first and last day.
 */
function EventDatumFelder({
  werte,
  dauer,
  onChange,
  gesperrt = false,
}: Readonly<{
  werte: EventWerte;
  dauer: EventDauer;
  onChange: (w: EventWerte) => void;
  gesperrt?: boolean;
}>) {
  if (dauer === 'ganztaegig') {
    const letzterTag = datumPlusTage(werte.bis, -1);
    return (
      <ZeitraumFeld
        label="Zeitraum"
        disabled={gesperrt}
        von={werte.datum}
        bis={letzterTag < werte.datum ? werte.datum : letzterTag}
        onWert={({ von, bis }) =>
          onChange({
            ...werte,
            datum: von,
            bis: datumPlusTage(bis, 1),
            beginnZeit: '00:00',
            endeZeit: '00:00',
          })
        }
      />
    );
  }
  if (dauer === 'mehrtaegig') {
    const zeit = (label: string, wert: string, setzen: (v: string) => void) => (
      <TextInput
        label={label}
        type="time"
        disabled={gesperrt}
        value={wert}
        onChange={(e) => setzen(e.currentTarget.value)}
        style={{ minWidth: 0 }}
      />
    );
    return (
      <Stack gap="xs">
        <ZeitraumFeld
          label="Zeitraum"
          disabled={gesperrt}
          von={werte.datum}
          bis={werte.bis < werte.datum ? werte.datum : werte.bis}
          onWert={({ von, bis }) => onChange({ ...werte, datum: von, bis })}
        />
        <Group grow gap="xs" preventGrowOverflow={false} align="flex-start">
          {zeit('Beginn', werte.beginnZeit, (beginnZeit) => onChange({ ...werte, beginnZeit }))}
          {zeit('Ende', werte.endeZeit, (endeZeit) => onChange({ ...werte, endeZeit }))}
        </Group>
      </Stack>
    );
  }
  return (
    <>
      <DatumFeld
        label="Datum"
        disabled={gesperrt}
        value={werte.datum}
        onWert={(datum) => onChange({ ...werte, datum })}
        loeschbar={false}
      />
      <UhrzeitFelder
        beginn={werte.beginnZeit}
        ende={werte.endeZeit}
        gesperrt={gesperrt}
        onChange={(z) => onChange({ ...werte, ...z })}
      />
    </>
  );
}

function Formular({
  anfang,
  eventId,
  ersetzeSerie = false,
  serieName,
  bilderOrdnerUrl,
  dienstformen,
  kategorien,
  schulung,
  schritt = false,
  schulungAbgeschlossen = false,
  schulungTermin,
}: Readonly<{
  anfang: EventWerte;
  /** New Termin of this Schulung (create only): fixes the Kategorie kind and the circle, adds the invitation proposal. */
  schulung?: { id: string; name: string; gueltigkeitMonate: number };
  /** Shows "Schritt 2 von 2" (new event created through the Vorlage and date step). */
  schritt?: boolean;
  /** The edited event is the Termin of a closed Schulung: date and Kategorie are locked. */
  schulungAbgeschlossen?: boolean;
  /** The edited event is a Termin of this Schulung: shown fixed, only Teilnahme Kategorien. */
  schulungTermin?: { id: string; name: string };
  eventId?: string;
  /** Saving detaches the (generated) event from its series, e.g. a planned event replaced by another event. */
  ersetzeSerie?: boolean;
  /** Name of the series the replaced event belonged to. */
  serieName?: string;
  /** Existing OneDrive photo folder of the edited event. */
  bilderOrdnerUrl?: string | null;
  dienstformen: DienstformDto[];
  kategorien: EventKategorieDto[];
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [werte, setWerte] = useState(anfang);
  const [fehler, setFehler] = useState<string | null>(null);
  const [schichtFehler, setSchichtFehler] = useState<Record<number, SchichtFehler>>({});
  const [laeuft, setLaeuft] = useState(false);
  const [entfernung, setEntfernung] = useState<Entfernung | null>(null);
  const art = kategorien.find((k) => k.id === werte.kategorieId)?.art ?? null;
  const dauer = kategorien.find((k) => k.id === werte.kategorieId)?.dauer ?? 'eintaegig';
  const mitglieder = useMitgliederListe();
  const einladenMonateAnfang = Math.min(4, schulung?.gueltigkeitMonate ?? 4);
  const [einladenMonate, setEinladenMonate] = useState(einladenMonateAnfang);
  const [einladenEm, setEinladenEm] = useState(false);
  // Start values to detect unsaved input; the automatic invitation proposal moves them along.
  const [start, setStart] = useState(() => ({
    werte: anfang,
    einladenMonate: einladenMonateAnfang,
    einladenEm: false,
  }));
  const vorschlag = useEinladungsvorschlag(schulung?.id, werte.datum, einladenMonate, einladenEm);
  // The proposal (re)fills the invited people whenever date or months change; manual edits are overwritten.
  const [angewandt, setAngewandt] = useState<readonly string[] | undefined>(undefined);
  if (vorschlag.data && vorschlag.data !== angewandt) {
    setAngewandt(vorschlag.data);
    const eingeladen = [...vorschlag.data];
    setWerte({ ...werte, teilnahme: { ...werte.teilnahme, eingeladen } });
    setStart({
      ...start,
      werte: { ...start.werte, teilnahme: { ...start.werte.teilnahme, eingeladen } },
    });
  }
  const ungespeichert =
    JSON.stringify({ werte, einladenMonate, einladenEm }) !== JSON.stringify(start);
  const warnung = useVerwerfenWarnung(ungespeichert);

  const eventBeginnIso =
    werte.datum && werte.beginnZeit ? berlinZuUtc(werte.datum, werte.beginnZeit) : undefined;

  const speichern = async (bestaetigt: boolean) => {
    const ergebnis = eingabeBauen(werte, art, dauer);
    if ('fehler' in ergebnis) {
      setSchichtFehler(ergebnis.schichtFehler ?? {});
      return setFehler(ergebnis.fehler);
    }
    setFehler(null);
    setSchichtFehler({});
    setLaeuft(true);
    try {
      const json = {
        ...ergebnis.json,
        ...(bestaetigt && { bestaetigt: true }),
        ...(ersetzeSerie && { ersetzeSerie: true }),
        ...(schulung &&
          !eventId && { schulungId: schulung.id, schulungEinladenMonate: einladenMonate }),
      };
      let id = eventId;
      let bilderHinweis: string | undefined;
      let dienstHinweis: string | undefined;
      if (eventId) {
        const res = await api.kalender.events[':id'].$put({ param: { id: eventId }, json });
        if (res.status === 409) {
          const body = (await res.json()) as {
            error: string;
            betroffene?: Betroffener[];
            teilnahmen?: TeilnahmeDto[];
          };
          if (body.betroffene?.length || body.teilnahmen?.length) {
            setEntfernung({ dienste: body.betroffene ?? [], teilnahmen: body.teilnahmen ?? [] });
            return;
          }
          throw new ApiFehler(409, body.error);
        }
        await pruefen(res);
        bilderHinweis = ((await res.json()) as { bilderHinweis?: string }).bilderHinweis;
      } else {
        const res = await api.kalender.events.$post({ json });
        await pruefen(res);
        const body = (await res.json()) as {
          id: string;
          bilderHinweis?: string;
          dienstHinweis?: string;
        };
        id = body.id;
        bilderHinweis = body.bilderHinweis;
        dienstHinweis = body.dienstHinweis;
      }
      await kalenderInvalidieren(qc);
      setEntfernung(null);
      notifications.show({ color: 'green', message: 'Das Event wurde gespeichert.' });
      if (bilderHinweis) notifications.show({ color: 'yellow', message: bilderHinweis });
      if (dienstHinweis) notifications.show({ color: 'yellow', message: dienstHinweis });
      warnung.ohneWarnung(() => {
        warnung.abgeschlossen();
        void navigate(`/kalender/events/${id}`, { replace: true });
      });
    } catch (e) {
      setEntfernung(null);
      setFehler(fehlerText(e, 'Das Event konnte nicht gespeichert werden.'));
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <Stack>
      {schritt && (
        <Text size="sm" c="dimmed">
          Schritt 2 von 2: Details
        </Text>
      )}
      {ersetzeSerie && (
        <Alert color="blue">
          Dieses Event ersetzt {serieName ? `„${serieName}“` : 'das Serien-Event'} an diesem Tag.
          Eingetragene Dienste bleiben erhalten. Es sind nur Kategorien mit Diensten wählbar, ein
          Serien-Event wird nie zu einem Event mit Teilnahme.
        </Alert>
      )}
      {schulung && (
        <SchulungEinladungFelder
          gueltigkeitMonate={schulung.gueltigkeitMonate}
          monate={einladenMonate}
          em={einladenEm}
          onMonate={setEinladenMonate}
          onEm={setEinladenEm}
          bezug="der Tag des Termins"
        >
          <Text>
            Dieses Event ist ein Termin der Schulung <b>{schulung.name}</b>.
          </Text>
        </SchulungEinladungFelder>
      )}
      {schulungTermin && (
        <Text>
          Dieses Event ist ein Termin der Schulung{' '}
          <Anchor component={Link} to={`/schulungen/${schulungTermin.id}`} fw={600}>
            {schulungTermin.name}
          </Anchor>
          . Die Schulung lässt sich nicht ändern, die Kategorie muss eine mit Teilnahme bleiben.
        </Text>
      )}
      {schulungAbgeschlossen && (
        <Alert color="blue">
          Die Schulung ist abgeschlossen: Datum und Kategorie können nicht mehr geändert werden.
        </Alert>
      )}
      <KopfFelder
        werte={werte}
        kategorieGesperrt={schulungAbgeschlossen}
        onChange={(k) => {
          let neu = teilnahmeNachKategorie(werte, { ...werte, ...k }, kategorien);
          if (schulung) {
            neu = { ...neu, teilnahme: { ...neu.teilnahme, modus: 'eingeladen', status: [] } };
          }
          const neueDauer = kategorien.find((x) => x.id === neu.kategorieId)?.dauer ?? 'eintaegig';
          setWerte(datenNachDauer(neu, neueDauer));
        }}
        kategorien={
          ersetzeSerie
            ? kategorien.filter((k) => k.art !== 'teilnahme')
            : schulung || schulungTermin
              ? kategorien.filter((k) => k.art === 'teilnahme')
              : kategorien
        }
      />
      <Box
        component="fieldset"
        disabled={schulungAbgeschlossen}
        style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
      >
        <Stack gap="md">
          <EventDatumFelder
            werte={werte}
            dauer={dauer}
            onChange={setWerte}
            gesperrt={schulungAbgeschlossen}
          />
        </Stack>
      </Box>
      <MitgliedSelect
        label="Verantwortlich (optional)"
        description="Bekommt das Event im Kalender-Abo und Hinweise zu Änderungen und fehlenden Diensten."
        placeholder="Niemand"
        clearable
        mitglieder={mitglieder.data ?? []}
        value={werte.verantwortlichSub}
        onChange={(verantwortlichSub) => setWerte({ ...werte, verantwortlichSub })}
        nothingFoundMessage="Niemand gefunden"
      />
      {art === null && (
        <Text size="sm" c="dimmed">
          Wähle eine Kategorie. Danach erscheinen je nach Art die Schichten oder die Teilnahme.
        </Text>
      )}
      {art === 'teilnahme' && schulung && (
        <Stack gap="xs">
          <Title order={4}>Teilnahme</Title>
          <MitgliederMultiSelect
            label="Einzelne Personen einladen"
            description="Vorschlag nach der Gültigkeit der Schulung; du kannst ihn ändern. Ändern sich Datum oder Monate, wird der Vorschlag neu berechnet und deine Änderungen werden überschrieben. Niemand wird vorab dazugerechnet, alle anderen können sich selbst eintragen."
            placeholder={werte.teilnahme.eingeladen.length === 0 ? 'Personen wählen' : undefined}
            clearable
            hidePickedOptions
            mitglieder={mitglieder.data ?? []}
            value={werte.teilnahme.eingeladen}
            onChange={(eingeladen) =>
              setWerte({ ...werte, teilnahme: { ...werte.teilnahme, eingeladen } })
            }
          />
        </Stack>
      )}
      {art === 'teilnahme' && !schulung && (
        <TeilnahmeFelder
          werte={werte.teilnahme}
          onChange={(teilnahme) => setWerte({ ...werte, teilnahme })}
        />
      )}
      {art === 'dienste' && (
        <SchichtListeEditor<EventSchichtForm>
          schichten={werte.schichten}
          onChange={(schichten) => setWerte({ ...werte, schichten })}
          dienstformen={dienstformen}
          fehler={schichtFehler}
          personenWaehlen={!eventId}
          neu={() => ({
            key: neuerKey(),
            ...neueSchichtWerte(),
            datum: werte.datum,
            beginnZeit: dauer === 'ganztaegig' ? '10:00' : werte.beginnZeit,
            endeZeit: dauer === 'ganztaegig' ? '18:00' : werte.endeZeit,
          })}
          untertitel={(s) => {
            const spanne = schichtSpanne(werte, s, dauer);
            return spanne ? schichtBezeichnung({ art: s.art, ...spanne }, eventBeginnIso) : null;
          }}
          zeitFelder={(s, aendern, f) => (
            <Stack gap="xs">
              {(s.art !== 'betrieb' || dauer !== 'eintaegig') && (
                <DatumFeld
                  label="Datum"
                  value={s.datum}
                  onWert={(datum) => aendern({ datum })}
                  loeschbar={false}
                />
              )}
              <UhrzeitFelder
                beginn={s.beginnZeit}
                ende={s.endeZeit}
                onChange={aendern}
                beginnNaechsterTag={
                  s.art === 'betrieb' && dauer === 'eintaegig' && s.beginnZeit < werte.beginnZeit
                }
                fehler={f.ende}
              />
            </Stack>
          )}
        />
      )}
      {bilderOrdnerUrl ? (
        <Stack gap={2}>
          <Text size="sm">
            Bilder-Ordner:{' '}
            <Anchor href={bilderOrdnerUrl} target="_blank" rel="noopener noreferrer">
              In OneDrive öffnen
            </Anchor>
          </Text>
          <Text size="sm" c="dimmed">
            Name und Datum des Ordners werden beim Speichern angepasst.
          </Text>
        </Stack>
      ) : (
        <Checkbox
          size="md"
          label="Bilder-Ordner in OneDrive anlegen"
          checked={werte.bilderOrdner}
          onChange={(ev) => setWerte({ ...werte, bilderOrdner: ev.currentTarget.checked })}
        />
      )}
      {fehler && <Alert color="red">{fehler}</Alert>}
      <Group grow preventGrowOverflow={false}>
        <Button
          variant="default"
          component={Link}
          to={eventId ? `/kalender/events/${eventId}` : kalenderLink(werte.datum)}
        >
          Abbrechen
        </Button>
        <Button loading={laeuft} onClick={() => void speichern(false)}>
          {eventId ? 'Speichern' : 'Event anlegen'}
        </Button>
      </Group>
      {warnung.dialog}

      <Modal
        opened={entfernung !== null}
        onClose={() => setEntfernung(null)}
        title={
          entfernung?.dienste.length && entfernung.teilnahmen.length
            ? 'Dienste und Teilnahmen werden entfernt'
            : entfernung?.teilnahmen.length
              ? 'Teilnahmen werden entfernt'
              : 'Dienste werden entfernt'
        }
      >
        <Stack>
          <Text size="sm">
            Wenn du speicherst, verlieren diese Personen ihren Dienst bzw. ihre Teilnahme. Sie
            bekommen eine Benachrichtigung, sobald das eingeschaltet ist.
          </Text>
          <Stack gap={4}>
            {entfernung?.dienste.map((b) => {
              const form = dienstformen.find((d) => d.id === b.dienstformId)?.name ?? 'Dienst';
              const schicht = schichtBezeichnung(
                { art: b.schichtArt, beginn: b.schichtBeginn, ende: b.schichtEnde },
                eventBeginnIso,
              );
              return (
                <Text key={b.dienstId} size="sm">
                  <PersonName person={b.person} verlinken={false} mitQuelle={false} /> –{' '}
                  {b.grund === 'schicht'
                    ? `Schicht „${schicht}“ entfällt`
                    : b.dienstformId === null
                      ? `Dienst ohne Dienstform passt nicht zur Betriebs-Schicht „${schicht}“`
                      : `kein Bedarf mehr für ${form} in „${schicht}“`}
                </Text>
              );
            })}
            {entfernung?.teilnahmen.map((t) => (
              <Text key={t.person.sub} size="sm">
                <PersonName person={t.person} verlinken={false} mitQuelle={false} /> –{' '}
                {t.zustand === 'absage'
                  ? 'Absage entfällt'
                  : t.eingeladen
                    ? 'Einladung entfällt'
                    : 'Teilnahme entfällt'}
              </Text>
            ))}
          </Stack>
          <Group grow preventGrowOverflow={false}>
            <Button variant="default" onClick={() => setEntfernung(null)}>
              Abbrechen
            </Button>
            <Button color="red" loading={laeuft} onClick={() => void speichern(true)}>
              Trotzdem speichern
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

/** The `?datum=` preset if it is a real YYYY-MM-DD date, otherwise today. */
function datumAusSuche(wert: string | null): string {
  if (wert && /^\d{4}-\d{2}-\d{2}$/.test(wert)) {
    const d = new Date(`${wert}T00:00:00Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === wert) return wert;
  }
  return heuteBerlin();
}

/** Start values of a Schulung Termin: circle "Niemand vorab", the only Teilnahme Kategorie preselected. */
function schulungWerte(datum: string, kategorien: EventKategorieDto[]): EventWerte {
  const frei = kategorien.filter((k) => k.art === 'teilnahme' && !k.archiviert);
  return {
    ...leereWerte(datum),
    kategorieId: frei.length === 1 ? frei[0]!.id : null,
    teilnahme: { modus: 'eingeladen', status: [], eingeladen: [] },
  };
}

const OHNE_VORLAGE = 'ohne';

/** New event: choose a Vorlage and a date first, then edit everything. */
function NeuesEvent({
  dienstformen,
  kategorien,
}: Readonly<{ dienstformen: DienstformDto[]; kategorien: EventKategorieDto[] }>) {
  const vorlagen = useVorlagen();
  const [vorlageId, setVorlageId] = useState<string>(OHNE_VORLAGE);
  const [suche] = useSearchParams();
  const [datum, setDatum] = useState(() => datumAusSuche(suche.get('datum')));
  const [anfang, setAnfang] = useState<{
    werte: EventWerte;
    ersetzt?: EventDto;
  } | null>(null);
  const [serienFrage, setSerienFrage] = useState<EventDto | null>(null);
  // The page has no own display for this load error, so the global message applies.
  const tagesEvents = useKalenderEvents(datum, datum, { eigeneFehlermeldung: false });
  const serien = useSerien();
  const serieNameVon = (e?: EventDto) =>
    serien.data?.find((x) => x.id === e?.serie)?.name ?? 'Serie';

  if (anfang) {
    return (
      <Formular
        anfang={anfang.werte}
        {...(anfang.ersetzt && { eventId: anfang.ersetzt.id, ersetzeSerie: true })}
        serieName={serieNameVon(anfang.ersetzt)}
        bilderOrdnerUrl={anfang.ersetzt?.bilderOrdnerUrl}
        dienstformen={dienstformen}
        kategorien={kategorien}
        schritt
      />
    );
  }
  const vorlage: VorlageDto | undefined = vorlagen.data?.find((v) => v.id === vorlageId);
  const vorlageKategorie = kategorien.find((k) => k.id === vorlage?.kategorieId);
  // A planned series event on that day can be replaced instead of doubled. Only Dienste events are
  // ever replaced, and only by a Dienste Vorlage (or by a free event): participation is never involved.
  const serienEvent =
    vorlageKategorie?.art !== 'teilnahme'
      ? tagesEvents.data?.find(
          (e) =>
            e.serie !== null &&
            e.art !== 'teilnahme' &&
            (!vorlage || serien.data?.find((x) => x.id === e.serie)?.vorlageId !== vorlage.id) &&
            !e.abgesagt &&
            datumBerlin(e.beginn) === datum,
        )
      : undefined;
  const neuAnlegen = () =>
    setAnfang({
      werte: vorlage
        ? {
            ...werteAus(ausVorlage(vorlage, datum, vorlageKategorie)),
            bilderOrdner: vorlage.bilderOrdner ?? false,
          }
        : leereWerte(datum),
    });
  const weiter = () => {
    if (serienEvent) setSerienFrage(serienEvent);
    else neuAnlegen();
  };
  const ersetzen = () => {
    if (!serienFrage) return;
    setAnfang({
      werte: werteAus({
        ...(vorlage
          ? serieEventErsetzen(serienFrage, vorlage, vorlageKategorie)
          : serieEventNeutral(serienFrage)),
        verantwortlichSub: serienFrage.verantwortlich?.sub ?? null,
      }),
      ersetzt: serienFrage,
    });
  };
  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Schritt 1 von 2: Vorlage und Datum
      </Text>
      <Select
        label="Vorlage"
        allowDeselect={false}
        data={[
          { value: OHNE_VORLAGE, label: 'Ohne Vorlage' },
          ...(vorlagen.data ?? []).map((v) => ({
            value: v.id,
            label: vorlageTitel(v, kategorien),
          })),
        ]}
        value={vorlageId}
        onChange={(v) => setVorlageId(v ?? OHNE_VORLAGE)}
        disabled={vorlagen.isPending}
      />
      <DatumFeld label="Datum" value={datum} onWert={setDatum} />
      <Button disabled={!datum} loading={tagesEvents.isPending && !!datum} onClick={weiter}>
        Weiter
      </Button>
      {!datum && (
        <Text size="sm" c="dimmed">
          Wähle zuerst ein Datum.
        </Text>
      )}

      <Modal
        opened={serienFrage !== null}
        onClose={() => setSerienFrage(null)}
        title={`${serieNameVon(serienFrage ?? undefined)} ersetzen?`}
      >
        <Stack>
          <Text size="sm">
            An diesem Tag ist „{serieNameVon(serienFrage ?? undefined)}“ eingeplant. Möchtest du das
            Event durch dieses ersetzen? Eingetragene Dienste bleiben erhalten.
          </Text>
          <Button onClick={ersetzen}>Ersetzen</Button>
          <Button variant="light" onClick={neuAnlegen}>
            Zusätzlich anlegen
          </Button>
          <Button variant="default" onClick={() => setSerienFrage(null)}>
            Abbrechen
          </Button>
        </Stack>
      </Modal>
    </Stack>
  );
}

/** `/kalender/events/neu` and `/kalender/events/:id/bearbeiten`. */
export function EventFormularPage() {
  const { id } = useParams();
  const [suche] = useSearchParams();
  const event = useKalenderEvent(id);
  const dienstformen = useDienstformen();
  const kategorien = useEventKategorien();
  const schulungId = id ? undefined : (suche.get('schulung') ?? undefined);
  const schulung = useSchulung(schulungId);

  const laedt =
    (id && event.isPending) ||
    dienstformen.isPending ||
    kategorien.isPending ||
    (!!schulungId && schulung.isPending);
  const fehler =
    event.isError ||
    dienstformen.isError ||
    kategorien.isError ||
    (!!schulungId && schulung.isError);
  return (
    <Stack maw={700}>
      <ZurueckLink to={id ? `/kalender/events/${id}` : kalenderLink(suche.get('datum'))}>
        {id ? 'Zurück zum Event' : 'Zurück zum Kalender'}
      </ZurueckLink>
      <Title order={2}>
        {id ? 'Event bearbeiten' : schulungId ? 'Schulungstermin anlegen' : 'Event anlegen'}
      </Title>
      {fehler ? (
        <Alert color="red">Die Daten konnten nicht geladen werden.</Alert>
      ) : laedt ? (
        <Loader m="md" />
      ) : id ? (
        <Formular
          anfang={werteAusEvent(event.data!)}
          eventId={id}
          bilderOrdnerUrl={event.data!.bilderOrdnerUrl}
          dienstformen={dienstformen.liste}
          kategorien={kategorien.liste}
          schulungAbgeschlossen={event.data!.schulung?.abgeschlossen === true}
          schulungTermin={
            event.data!.schulung
              ? { id: event.data!.schulung.schulungId, name: event.data!.schulung.schulungName }
              : undefined
          }
        />
      ) : schulungId && schulung.data ? (
        <Formular
          anfang={schulungWerte(datumAusSuche(suche.get('datum')), kategorien.liste)}
          dienstformen={dienstformen.liste}
          kategorien={kategorien.liste}
          schulung={{
            id: schulungId,
            name: schulung.data.name,
            gueltigkeitMonate: schulung.data.gueltigkeitMonate,
          }}
        />
      ) : (
        <NeuesEvent dienstformen={dienstformen.liste} kategorien={kategorien.liste} />
      )}
    </Stack>
  );
}
