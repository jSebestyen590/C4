import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconArrowBackUp } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  centAnzeigen,
  kontingentAbschlussBetragCent,
  type KontingentAbschlussArt,
  type KontingentAbschlussDto,
  type KontingentDetailDto,
  type KontingentTasteDto,
  type KontingentEintragDto,
} from '@c4/shared';
import { AktionsMenue } from '../AktionsMenue';
import { useApi } from '../api';
import {
  AbstreichMeldung,
  BetragTasten,
  leuchtKlasse,
  standKlasse,
  useAbstreichen,
} from '../BetragTasten';
import { BetragAuswahl } from '../BetragAuswahl';
import { BetragFeld } from '../BetragFeld';
import { BuchInhaber } from '../buchDaten';
import { schluesselFuer } from '../buchungFormular';
import { formatDatumZeit } from '../datum';
import {
  KONTINGENT_ABSCHLUSS_LABEL,
  KONTINGENT_ART_LABEL,
  kontingentStandAnzeige,
  kontingentJson,
  kontingentKeys,
  KontingentKonflikt,
  useKontingent,
  useKontingentBetraege,
} from '../kontingentDaten';
import { useAuth } from '../auth';
import { KontingentVerlaufDiagramm } from '../KontingentVerlaufDiagramm';
import { rechnungEntwurfPfad, rechnungPfad } from '../finanzenDaten';
import { mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';
import { fehlerText } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';
import klassen from '../BetragTasten.module.css';

const BETRAG = { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const;
const eventPfad = (id: string) => `/kalender/events/${encodeURIComponent(id)}`;

/** Invalidates everything of the Kontingent cache after a change. */
function useKontingentInvalidieren() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: kontingentKeys.alle });
}

function Fehlerbox({ fehler, standard }: Readonly<{ fehler: unknown; standard: string }>) {
  return <Alert color="red">{fehlerText(fehler, standard)}</Alert>;
}

/** Modal: add an Einzahlung (Aufstocken) with the cash confirmation. */
/** Modal: choose the Kontingent's amount buttons from the Finanzen list. */
function BetraegeAnpassenModal({
  k,
  onClose,
}: Readonly<{ k: KontingentDetailDto; onClose: () => void }>) {
  const api = useApi();
  const invalidieren = useKontingentInvalidieren();
  const handy = useMediaQuery('(max-width: 48em)');
  const { can } = useAuth();
  const pool = useKontingentBetraege();
  const [tasten, setTasten] = useState<KontingentTasteDto[]>(k.tasten);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () =>
      kontingentJson<{ ok: boolean }>(
        await api.kontingente[':id'].tasten.$put({ param: { id: k.id }, json: { tasten } }),
      ),
    onSuccess: async () => {
      await invalidieren();
      onClose();
    },
  });

  return (
    <Modal
      opened
      onClose={speichern.isPending ? () => undefined : onClose}
      title="Beträge anpassen"
      fullScreen={handy}
    >
      <Stack>
        <BetragAuswahl
          pool={pool.data ?? []}
          laedt={pool.isLoading}
          value={tasten}
          onChange={setTasten}
          kannVerwalten={can('finanzen:verwalten')}
        />
        {speichern.isError && (
          <Fehlerbox fehler={speichern.error} standard="Das Speichern ist fehlgeschlagen." />
        )}
        <Group grow preventGrowOverflow={false}>
          <Button variant="default" size="md" disabled={speichern.isPending} onClick={onClose}>
            Abbrechen
          </Button>
          <Button size="md" loading={speichern.isPending} onClick={() => speichern.mutate()}>
            Speichern
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function AufstockenModal({
  k,
  onClose,
}: Readonly<{ k: KontingentDetailDto; onClose: () => void }>) {
  const api = useApi();
  const invalidieren = useKontingentInvalidieren();
  const handy = useMediaQuery('(max-width: 48em)');
  const [betrag, setBetrag] = useState<number | null>(null);
  const [bestaetigen, setBestaetigen] = useState(false);
  const schluessel = useRef<{ schluessel: string; inhalt: string } | null>(null);
  const gueltig = betrag !== null && betrag > 0;

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      const body = (key: string) => ({
        idempotenzSchluessel: key,
        typ: 'einzahlung' as const,
        betragCent: betrag ?? 0,
      });
      schluessel.current = schluesselFuer(schluessel.current, JSON.stringify(body('')), () =>
        crypto.randomUUID(),
      );
      return kontingentJson<{ id: string }>(
        await api.kontingente[':id'].eintraege.$post({
          param: { id: k.id },
          json: body(schluessel.current.schluessel),
        }),
      );
    },
    onSuccess: async () => {
      await invalidieren();
      onClose();
    },
  });

  return (
    <Modal
      opened
      onClose={speichern.isPending ? () => undefined : onClose}
      title="Aufstocken"
      fullScreen={handy}
    >
      {bestaetigen ? (
        <Stack>
          <Text>{centAnzeigen(betrag ?? 0)} bar in die Eventkasse erhalten?</Text>
          {speichern.isError && (
            <Fehlerbox fehler={speichern.error} standard="Das Aufstocken ist fehlgeschlagen." />
          )}
          <Group grow preventGrowOverflow={false}>
            <Button
              variant="default"
              size="md"
              disabled={speichern.isPending}
              onClick={() => {
                speichern.reset();
                setBestaetigen(false);
              }}
            >
              Zurück
            </Button>
            <Button size="md" loading={speichern.isPending} onClick={() => speichern.mutate()}>
              Ja, erhalten
            </Button>
          </Group>
        </Stack>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (gueltig) setBestaetigen(true);
          }}
        >
          <Stack>
            <BetragFeld
              size="md"
              label="Weitere Einzahlung"
              value={betrag}
              onWert={setBetrag}
              data-autofocus
            />
            <Group grow preventGrowOverflow={false}>
              <Button variant="default" size="md" onClick={onClose}>
                Abbrechen
              </Button>
              <Button type="submit" size="md" disabled={!gueltig}>
                Weiter
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  );
}

/** Modal: close the Kontingent. The amount comes from the live state; a changed state asks again. */
export function AbschlussModal({
  k,
  onClose,
}: Readonly<{ k: KontingentDetailDto; onClose: () => void }>) {
  const api = useApi();
  const invalidieren = useKontingentInvalidieren();
  const handy = useMediaQuery('(max-width: 48em)');
  const [gewaehlt, setArt] = useState<KontingentAbschlussArt>(
    k.art === 'vorauszahlung' ? 'rest_ausgezahlt' : 'bar_bezahlt',
  );
  const [notiz, setNotiz] = useState('');
  const [bestaetigen, setBestaetigen] = useState(false);
  const [geaendert, setGeaendert] = useState(false);
  const schluessel = useRef<{ schluessel: string; inhalt: string } | null>(null);
  // No Rechnung over 0,00 € (the server refuses it, too).
  const ohneRechnung = k.stand.verbrauchtCent === 0;
  const art = gewaehlt === 'rechnung' && ohneRechnung ? 'bar_bezahlt' : gewaehlt;
  const betrag = kontingentAbschlussBetragCent(k.art, art, k.stand) ?? 0;
  const name = k.mitglied ? mitgliedName(k.mitglied) : (k.externName ?? '');
  // Nothing changes hands over 0,00 €, so there is nothing to confirm in a second step.
  const ohneBetrag = betrag === 0;
  const rueckfrage = bestaetigen && !ohneBetrag;

  const abschliessen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      const body = (key: string) => ({
        idempotenzSchluessel: key,
        art,
        erwartetCent: betrag,
        ...(art === 'rechnung' && notiz.trim() ? { notiz: notiz.trim() } : {}),
      });
      schluessel.current = schluesselFuer(schluessel.current, JSON.stringify(body('')), () =>
        crypto.randomUUID(),
      );
      return kontingentJson<{ id: string }>(
        await api.kontingente[':id'].abschluss.$post({
          param: { id: k.id },
          json: body(schluessel.current.schluessel),
        }),
      );
    },
    onSuccess: async () => {
      await invalidieren();
      onClose();
    },
    onError: async (e) => {
      if (e instanceof KontingentKonflikt) {
        setGeaendert(true);
        await invalidieren();
      }
    },
  });

  const bestaetigung: Record<KontingentAbschlussArt, string> = {
    rest_ausgezahlt: `${centAnzeigen(betrag)} bar aus der Eventkasse an ${name} zurückgeben?`,
    bar_bezahlt: `${centAnzeigen(betrag)} bar in die Eventkasse erhalten?`,
    rechnung: `Per Rechnung über ${centAnzeigen(betrag)} abschließen?`,
  };

  return (
    <Modal
      opened
      onClose={abschliessen.isPending ? () => undefined : onClose}
      title="Abschließen"
      fullScreen={handy}
    >
      <Stack>
        {k.art === 'nachtraeglich' && !rueckfrage && (
          <SegmentedControl
            fullWidth
            size="md"
            value={art}
            disabled={abschliessen.isPending}
            onChange={(v) => setArt(v as KontingentAbschlussArt)}
            data={[
              { value: 'bar_bezahlt', label: 'Bar bezahlt' },
              { value: 'rechnung', label: 'Per Rechnung', disabled: ohneRechnung },
            ]}
          />
        )}
        {k.art === 'nachtraeglich' && !rueckfrage && ohneRechnung && (
          <Text size="sm" c="dimmed">
            Per Rechnung geht erst, wenn etwas abgestrichen ist.
          </Text>
        )}
        {geaendert && (
          <Alert color="yellow" title="Stand geändert">
            Der Stand hat sich geändert. Der neue Betrag ist {centAnzeigen(betrag)}. Bitte bestätige
            noch einmal.
          </Alert>
        )}
        {!rueckfrage ? (
          <>
            {ohneBetrag && k.art === 'vorauszahlung' ? (
              <Text>Es ist kein Rest übrig.</Text>
            ) : (
              <Text>
                {k.art === 'vorauszahlung' ? 'Rest zurückgeben' : 'Summe'}:{' '}
                <Text span fw={700} style={BETRAG}>
                  {centAnzeigen(betrag)}
                </Text>
              </Text>
            )}
            {art === 'rechnung' && (
              <TextInput
                size="md"
                label="Notiz für die Rechnung (optional, z. B. weitere Posten)"
                value={notiz}
                onChange={(e) => setNotiz(e.currentTarget.value)}
                maxLength={200}
              />
            )}
            {ohneBetrag && abschliessen.isError && !geaendert && (
              <Fehlerbox
                fehler={abschliessen.error}
                standard="Das Abschließen ist fehlgeschlagen."
              />
            )}
            <Group grow preventGrowOverflow={false}>
              <Button
                variant="default"
                size="md"
                disabled={abschliessen.isPending}
                onClick={onClose}
              >
                Abbrechen
              </Button>
              {ohneBetrag ? (
                <Button
                  size="md"
                  loading={abschliessen.isPending}
                  onClick={() => abschliessen.mutate()}
                >
                  Abschließen
                </Button>
              ) : (
                <Button size="md" onClick={() => setBestaetigen(true)}>
                  Weiter
                </Button>
              )}
            </Group>
          </>
        ) : (
          <>
            <Text>{bestaetigung[art]}</Text>
            {abschliessen.isError && !geaendert && (
              <Fehlerbox
                fehler={abschliessen.error}
                standard="Das Abschließen ist fehlgeschlagen."
              />
            )}
            <Group grow preventGrowOverflow={false}>
              <Button
                variant="default"
                size="md"
                disabled={abschliessen.isPending}
                onClick={() => {
                  abschliessen.reset();
                  setBestaetigen(false);
                }}
              >
                Zurück
              </Button>
              <Button
                size="md"
                loading={abschliessen.isPending}
                onClick={() => {
                  setGeaendert(false);
                  abschliessen.mutate();
                }}
              >
                {art === 'rest_ausgezahlt'
                  ? 'Ja, zurückgegeben'
                  : art === 'bar_bezahlt'
                    ? 'Ja, erhalten'
                    : 'Abschließen'}
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Modal>
  );
}

type StornoZiel = { art: 'eintrag' | 'abschluss'; id: string; text: string };

/** Modal: Storno with a reason (prefilled „Vertippt“). */
function StornoModal({ ziel, onClose }: Readonly<{ ziel: StornoZiel; onClose: () => void }>) {
  const api = useApi();
  const invalidieren = useKontingentInvalidieren();
  const [begruendung, setBegruendung] = useState('Vertippt');
  const schluessel = useRef<{ schluessel: string; inhalt: string } | null>(null);
  const aufheben = ziel.art === 'abschluss';

  const stornieren = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      const json = (key: string) => ({
        idempotenzSchluessel: key,
        begruendung: begruendung.trim(),
      });
      schluessel.current = schluesselFuer(schluessel.current, begruendung.trim(), () =>
        crypto.randomUUID(),
      );
      const key = schluessel.current.schluessel;
      return kontingentJson<{ id: string }>(
        aufheben
          ? await api.kontingente.abschluesse[':id'].storno.$post({
              param: { id: ziel.id },
              json: json(key),
            })
          : await api.kontingente.eintraege[':id'].storno.$post({
              param: { id: ziel.id },
              json: json(key),
            }),
      );
    },
    onSuccess: async () => {
      await invalidieren();
      onClose();
    },
  });

  return (
    <Modal
      opened
      onClose={stornieren.isPending ? () => undefined : onClose}
      title={aufheben ? 'Abschluss stornieren' : 'Eintrag stornieren'}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (begruendung.trim()) stornieren.mutate();
        }}
      >
        <Stack>
          <Text>{ziel.text}</Text>
          <TextInput
            size="md"
            label="Begründung"
            value={begruendung}
            onChange={(e) => setBegruendung(e.currentTarget.value)}
            maxLength={500}
            data-autofocus
            onFocus={(e) => e.currentTarget.select()}
          />
          {stornieren.isError && (
            <Fehlerbox fehler={stornieren.error} standard="Das Stornieren ist fehlgeschlagen." />
          )}
          <Group grow preventGrowOverflow={false}>
            <Button variant="default" size="md" onClick={onClose} disabled={stornieren.isPending}>
              Abbrechen
            </Button>
            <Button
              type="submit"
              size="md"
              color="red"
              loading={stornieren.isPending}
              disabled={!begruendung.trim()}
            >
              Stornieren
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

type VerlaufZeile =
  | { art: 'eintrag'; zeit: string; e: KontingentEintragDto }
  | { art: 'abschluss'; zeit: string; a: KontingentAbschlussDto };

function Wer({ m }: Readonly<{ m: KontingentEintragDto['erstelltVon'] }>) {
  if (!m)
    return (
      <Text span size="sm">
        –
      </Text>
    );
  return (
    <Text span size="sm">
      <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
    </Text>
  );
}

function VerlaufKarte({
  zeile,
  gesperrt,
  rechnungsentwurf,
  onStorno,
}: Readonly<{
  zeile: VerlaufZeile;
  /** An Abschluss locks the entries (Storno of entries needs the Abschluss lifted first). */
  gesperrt: boolean;
  rechnungsentwurf: boolean;
  onStorno: (ziel: StornoZiel) => void;
}>) {
  if (zeile.art === 'eintrag') {
    const e = zeile.e;
    const istStorno = e.stornoVon !== null;
    const betrag = centAnzeigen(e.betragCent);
    const titel = e.typ === 'einzahlung' ? 'Einzahlung' : 'Abgestrichen';
    return (
      <Paper withBorder p="sm" opacity={e.storniert || istStorno ? 0.65 : 1}>
        <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
          <Stack gap={2} style={{ minWidth: 0 }}>
            <Group gap="xs">
              <Text fw={700} td={e.storniert ? 'line-through' : undefined} style={BETRAG}>
                {betrag}
              </Text>
              <Text size="sm" c="dimmed">
                {istStorno ? `Storno ${titel}` : titel}
              </Text>
              {e.storniert && (
                <Badge color="gray" variant="light">
                  storniert
                </Badge>
              )}
            </Group>
            {e.formel && (
              <Text size="sm" td={e.storniert ? 'line-through' : undefined}>
                {e.formel}
              </Text>
            )}
            {istStorno && e.stornoBegruendung && (
              <Text size="sm">Begründung: {e.stornoBegruendung}</Text>
            )}
            <Group gap={6}>
              <Wer m={e.erstelltVon} />
              <Text size="sm" c="dimmed">
                {formatDatumZeit(e.erstelltAm, 'ohneJahr')}
              </Text>
            </Group>
          </Stack>
          <AktionsMenue
            label="Eintrag-Aktionen"
            aktionen={[
              {
                text: 'Stornieren',
                icon: <IconArrowBackUp size={18} />,
                color: 'red',
                onClick: () =>
                  onStorno({
                    art: 'eintrag',
                    id: e.id,
                    text: `${titel} über ${betrag} stornieren?`,
                  }),
                sichtbar: !istStorno && !e.storniert && !gesperrt,
              },
            ]}
          />
        </Group>
      </Paper>
    );
  }
  const a = zeile.a;
  const istStorno = a.stornoVon !== null;
  const betrag = centAnzeigen(a.betragCent);
  return (
    <Paper withBorder p="sm" opacity={a.storniert || istStorno ? 0.65 : 1}>
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
        <Stack gap={2} style={{ minWidth: 0 }}>
          <Group gap="xs">
            <Text fw={700} td={a.storniert ? 'line-through' : undefined} style={BETRAG}>
              {betrag}
            </Text>
            <Text size="sm" c="dimmed">
              {istStorno
                ? 'Abschluss aufgehoben'
                : `Abschluss: ${KONTINGENT_ABSCHLUSS_LABEL[a.art]}`}
            </Text>
          </Group>
          {a.notiz && <Text size="sm">{a.notiz}</Text>}
          {istStorno && a.stornoBegruendung && (
            <Text size="sm">Begründung: {a.stornoBegruendung}</Text>
          )}
          <Group gap={6}>
            <Wer m={a.erstelltVon} />
            <Text size="sm" c="dimmed">
              {formatDatumZeit(a.erstelltAm, 'ohneJahr')}
            </Text>
          </Group>
        </Stack>
        <AktionsMenue
          label="Abschluss-Aktionen"
          aktionen={[
            {
              text: 'Abschluss stornieren',
              icon: <IconArrowBackUp size={18} />,
              color: 'red',
              onClick: () =>
                onStorno({
                  art: 'abschluss',
                  id: a.id,
                  text: `Abschluss „${KONTINGENT_ABSCHLUSS_LABEL[a.art]}“ über ${betrag} stornieren?`,
                }),
              sichtbar: !istStorno && !a.storniert && !rechnungsentwurf,
            },
          ]}
        />
      </Group>
    </Paper>
  );
}

const VERLAUF_KURZ = 10;

/** Entries and Abschlüsse, newest first; only the latest ones until expanded. */
export function Verlaufsliste({
  k,
  gesperrt,
  rechnungsentwurf,
  onStorno,
}: Readonly<{
  k: KontingentDetailDto;
  gesperrt: boolean;
  rechnungsentwurf: boolean;
  onStorno: (ziel: StornoZiel) => void;
}>) {
  const [alle, setAlle] = useState(false);
  const verlauf: VerlaufZeile[] = [
    ...k.eintraege.map((e): VerlaufZeile => ({ art: 'eintrag', zeit: e.erstelltAm, e })),
    ...k.abschluesse.map((a): VerlaufZeile => ({ art: 'abschluss', zeit: a.erstelltAm, a })),
  ].sort((x, y) => y.zeit.localeCompare(x.zeit));

  return (
    <Stack gap="xs">
      <Title order={3}>Verlauf</Title>
      {verlauf.length === 0 && (
        <Text size="sm" c="dimmed">
          Noch nichts gebucht.
        </Text>
      )}
      {(alle ? verlauf : verlauf.slice(0, VERLAUF_KURZ)).map((z) => (
        <VerlaufKarte
          key={z.art === 'eintrag' ? `e${z.e.id}` : `a${z.a.id}`}
          zeile={z}
          gesperrt={gesperrt}
          rechnungsentwurf={rechnungsentwurf}
          onStorno={onStorno}
        />
      ))}
      {verlauf.length > VERLAUF_KURZ && (
        <Button size="md" variant="default" onClick={() => setAlle(!alle)}>
          {alle ? 'Weniger anzeigen' : `Alle ${verlauf.length} Einträge anzeigen`}
        </Button>
      )}
    </Stack>
  );
}

function KontingentInhalt({
  k,
  onOffen,
}: Readonly<{ k: KontingentDetailDto; onOffen: (offen: number) => void }>) {
  const api = useApi();
  const qc = useQueryClient();
  const invalidieren = useKontingentInvalidieren();
  const vor = k.art === 'vorauszahlung';
  const abschluss = k.stand.abschluss;
  const rest = k.stand.restCent;
  const anzeige = kontingentStandAnzeige(k);
  const { can } = useAuth();
  const entwurfId = k.abschluesse.find((a) => a.rechnungsentwurfId !== null)?.rechnungsentwurfId;
  const rechnung = k.abschluesse.find((a) => a.rechnungId !== null);
  const [aufstocken, setAufstocken] = useState(false);
  const [anpassen, setAnpassen] = useState(false);
  const kannAnpassen = !abschluss && can('kasse:zaehlen');
  const [abschliessen, setAbschliessen] = useState(false);
  const [storno, setStorno] = useState<StornoZiel | null>(null);
  const [gesperrtHinweis, setGesperrtHinweis] = useState(false);
  const [frei, setFrei] = useState<{ cent: number | null; formel: string | null }>({
    cent: null,
    formel: null,
  });
  const [freiNr, setFreiNr] = useState(0);

  const abstreichen = useAbstreichen({
    buchen: async (betragCent, formel, schluessel) => {
      const res = await kontingentJson<{ id: string }>(
        await api.kontingente[':id'].eintraege.$post({
          param: { id: k.id },
          json: { idempotenzSchluessel: schluessel, typ: 'verbrauch', betragCent, formel },
        }),
      );
      // Drop a running reload first, so the Stand doesn't jump back to an older value.
      await qc.cancelQueries({ queryKey: kontingentKeys.detail(k.id) });
      void invalidieren();
      return res;
    },
  });
  // The page pauses its periodic reload while taps are queued.
  useEffect(() => onOffen(abstreichen.offen), [abstreichen.offen, onOffen]);

  const limit = vor ? rest : null;
  const ueberzug = abstreichen.restHinweis;
  const hinweisRest = ueberzug ?? (gesperrtHinweis ? rest : undefined);
  const abgeschlossen = abschluss !== null;

  const freiAbstreichen = async () => {
    if (frei.cent === null || frei.cent <= 0) return;
    const ok = await abstreichen.tippen('frei', frei.cent, frei.formel ?? centAnzeigen(frei.cent));
    if (ok) {
      setFrei({ cent: null, formel: null });
      setFreiNr((n) => n + 1);
    }
  };

  /** Books the remaining Rest as one entry (after the hint on an exceeded Vorauszahlung). */
  const restAbstreichen = async () => {
    if (hinweisRest === undefined || hinweisRest <= 0) return;
    setGesperrtHinweis(false);
    abstreichen.restHinweisSchliessen();
    await abstreichen.tippen('rest', hinweisRest, `Rest ${centAnzeigen(hinweisRest)}`);
  };

  return (
    <>
      <Stack gap={4}>
        <Title order={2} style={{ overflowWrap: 'anywhere' }}>
          <BuchInhaber seite={k} verlinken={false} />
        </Title>
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {KONTINGENT_ART_LABEL[k.art]}
          </Text>
          {abschluss && (
            <Badge color={abschluss.art === 'rechnung' ? 'orange' : 'gray'} variant="light">
              {KONTINGENT_ABSCHLUSS_LABEL[abschluss.art]}
            </Badge>
          )}
        </Group>
        <Anchor
          component={Link}
          to={eventPfad(k.event.id)}
          size="sm"
          style={{ display: 'flex', alignItems: 'center', minHeight: 42 }}
        >
          {k.event.titel} ({formatDatumZeit(k.event.beginn, 'voll').slice(0, 10)})
        </Anchor>
        {k.notiz && <Text size="sm">{k.notiz}</Text>}
      </Stack>

      <Paper withBorder p="md">
        <Group justify="space-between" align="flex-end" wrap="nowrap">
          <Stack gap={0}>
            <Text size="sm" c="dimmed">
              {anzeige.label}
            </Text>
            <Text
              fw={700}
              fz={36}
              lh={1.1}
              c={vor ? (anzeige.cent > 0 ? 'green' : 'red') : undefined}
              className={standKlasse(abstreichen)}
              style={{ ...BETRAG, borderRadius: 'var(--mantine-radius-md)' }}
            >
              {centAnzeigen(anzeige.cent)}
            </Text>
            {anzeige.ausgezahltCent !== null && (
              <Text size="sm" c="dimmed" style={BETRAG}>
                {centAnzeigen(anzeige.ausgezahltCent)} ausgezahlt
              </Text>
            )}
          </Stack>
          {vor && (
            <Stack gap={0} align="flex-end">
              <Text size="sm" c="dimmed" style={BETRAG}>
                Eingezahlt {centAnzeigen(k.stand.eingezahltCent)}
              </Text>
              <Text size="sm" c="dimmed" style={BETRAG}>
                Abgestrichen {centAnzeigen(k.stand.verbrauchtCent)}
              </Text>
            </Stack>
          )}
        </Group>
      </Paper>

      {abgeschlossen ? (
        <Alert color="gray" title="Abgeschlossen">
          {KONTINGENT_ABSCHLUSS_LABEL[abschluss.art]}, {centAnzeigen(abschluss.betragCent)}.{' '}
          {rechnung?.rechnungId ? (
            <>
              Die Rechnung ist gestellt, der Abschluss lässt sich nicht mehr stornieren.
              {can('finanzen:lesen') && (
                <>
                  {' '}
                  <Anchor component={Link} to={rechnungPfad(rechnung.rechnungId)}>
                    Zur Rechnung Nr. {rechnung.rechnungNummer}
                  </Anchor>
                </>
              )}
            </>
          ) : entwurfId ? (
            <>
              Der Rechnungsentwurf ist angelegt, der Abschluss lässt sich nicht mehr stornieren.
              {can('finanzen:lesen') && (
                <>
                  {' '}
                  <Anchor component={Link} to={rechnungEntwurfPfad(entwurfId)}>
                    Zum Rechnungsentwurf
                  </Anchor>
                </>
              )}
            </>
          ) : (
            'Du kannst das Kontingent wieder öffnen, indem du den Abschluss stornierst.'
          )}
        </Alert>
      ) : (
        <Stack gap="sm">
          <Title order={3}>Abstreichen</Title>
          {vor && rest === 0 && (
            <Alert color="red" title="Nichts mehr übrig">
              Die Vorauszahlung ist aufgebraucht. Stocke auf, sonst zahlen die Gäste selbst.
            </Alert>
          )}
          {k.tasten.length === 0 ? (
            <Text size="sm" c="dimmed">
              Keine Beträge gewählt, gib den Betrag frei ein
              {kannAnpassen ? ' oder passe die Beträge an' : ''}.
            </Text>
          ) : (
            <BetragTasten
              betraege={k.tasten.map((t) => ({
                ...t,
                id: `${t.bezeichnung ?? ''}|${t.betragCent}`,
              }))}
              restCent={limit}
              abstreichen={abstreichen}
              onGesperrt={() => setGesperrtHinweis(true)}
            />
          )}
          {kannAnpassen && (
            <Button size="md" variant="default" onClick={() => setAnpassen(true)}>
              Beträge anpassen
            </Button>
          )}
          <AbstreichMeldung abstreichen={abstreichen} />
          {hinweisRest !== undefined && vor && rest > 0 && (
            <Alert
              color="yellow"
              title={`Nur noch ${centAnzeigen(hinweisRest)} übrig`}
              withCloseButton
              onClose={() => {
                setGesperrtHinweis(false);
                abstreichen.restHinweisSchliessen();
              }}
            >
              <Group grow preventGrowOverflow={false}>
                <Button size="md" onClick={() => void restAbstreichen()}>
                  Rest abstreichen ({centAnzeigen(hinweisRest)})
                </Button>
                <Button size="md" variant="default" onClick={() => setAufstocken(true)}>
                  Aufstocken
                </Button>
              </Group>
            </Alert>
          )}
          <Stack gap="sm" data-rechentastatur-ziel>
            <BetragFeld
              key={freiNr}
              size="md"
              label="Freie Eingabe"
              rechnen
              ergebnisAnzeigen
              value={frei.cent}
              formel={frei.formel}
              onWert={(cent, _exakt, formel) => setFrei({ cent, formel: formel ?? null })}
              placeholder="z. B. 3 × 1,50"
            />
            <Button
              size="md"
              fullWidth
              className={[klassen.freiTaste, leuchtKlasse(abstreichen, 'frei')]
                .filter(Boolean)
                .join(' ')}
              disabled={
                frei.cent === null || frei.cent <= 0 || (limit !== null && frei.cent > limit)
              }
              onClick={() => void freiAbstreichen()}
            >
              Abstreichen
            </Button>
          </Stack>
          {vor && frei.cent !== null && frei.cent > rest && (
            <Text size="sm" c="red">
              Das ist mehr als der Rest ({centAnzeigen(rest)}).
            </Text>
          )}
        </Stack>
      )}

      {!abgeschlossen && (
        <Group grow preventGrowOverflow={false}>
          {vor && (
            <Button size="md" variant="default" onClick={() => setAufstocken(true)}>
              Aufstocken
            </Button>
          )}
          <Button size="md" onClick={() => setAbschliessen(true)}>
            Abschließen
          </Button>
        </Group>
      )}

      <Verlaufsliste
        k={k}
        gesperrt={abgeschlossen}
        rechnungsentwurf={!!entwurfId || !!rechnung}
        onStorno={setStorno}
      />
      <KontingentVerlaufDiagramm k={k} />

      {anpassen && <BetraegeAnpassenModal k={k} onClose={() => setAnpassen(false)} />}
      {aufstocken && <AufstockenModal k={k} onClose={() => setAufstocken(false)} />}
      {abschliessen && <AbschlussModal k={k} onClose={() => setAbschliessen(false)} />}
      {storno && <StornoModal ziel={storno} onClose={() => setStorno(null)} />}
    </>
  );
}

/** `/kalender/events/:id/kontingente/:kontingentId`: Stand, Abstreichen, Aufstocken, Abschluss, Verlauf. */
export function KontingentPage() {
  const { id: eventId, kontingentId } = useParams();
  const [offen, setOffen] = useState(0);
  const daten = useKontingent(kontingentId, offen > 0);
  const k = daten.data;
  return (
    <Stack maw={800} gap="md">
      <ZurueckLink to={eventPfad(eventId ?? '')}>Zurück zum Event</ZurueckLink>
      {daten.isLoading && <Loader />}
      {daten.isError && <Alert color="red">Das Kontingent konnte nicht geladen werden.</Alert>}
      {k && <KontingentInhalt k={k} onOffen={setOffen} />}
    </Stack>
  );
}
