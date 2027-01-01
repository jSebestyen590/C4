import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Loader,
  Modal,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { ERSTE_SPALTE_STIL } from '../auswertungen/Bausteine';
import { BereichLink } from '../BereichLink';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  berechneKassenabrechnung,
  centAnzeigen,
  datumAnzeigen,
  eventEinnahmenVorschlag,
  heuteBerlin,
  muenzrolle,
  NENNWERTE_CENT,
  nachschubVorschlag,
  pruefeBestand,
  rollenText,
  transferVorschlag,
  type BargeldFachDto,
  type KassenabrechnungEingabeInput,
  type KassenabrechnungErgebnisDto,
  type KassenabrechnungVorschauDto,
  steuersatzAm,
  type SteuersatzArt,
  type SteuersatzZeitraum,
} from '@c4/shared';
import { useApi } from '../api';
import { BetragFeld } from '../BetragFeld';
import { mengenLeer, mengenStueckelung, stueckelungMengen, type Mengen } from '../bargeldFormular';
import { schluesselFuer } from '../buchungFormular';
import { DatumFeld } from '../DatumFeld';
import { useDatumsgrenze, verschiebText, VerschiebHinweis } from '../FestschreibungHinweise';
import {
  BETRAG_STIL,
  detailPfad,
  finanzenKeys,
  jsonOderFehler,
  kassenabrechnungPfad,
  useBargeld,
  useKassenAbrechnungVorschau,
  useKonten,
  useSteuersatzZeitraeume,
} from '../finanzenDaten';
import { HILFE } from '../finanzenHilfe';
import { FeldLabel, InfoHinweis } from '../InfoHinweis';
import {
  abrechnungsMatrix,
  erwarteterBestand,
  eventBetraegeMit,
  type MatrixZeile,
  faecherAlsBestand,
  fehlbestandJe,
  transfersBody,
  zielBestandMitNachschub,
  type NachschubMap,
} from '../kassenFormular';
import { entwurfBasis, entwurfLesen, entwurfLoeschen, entwurfSchreiben } from '../kassenEntwurf';
import { mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';
import { enterWeiter, useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { useStartFokus } from '../useStartFokus';
import { fehlerText } from '../warenApi';
import { ZahlFeld } from '../ZahlFeld';
import { ZurueckLink } from '../ZurueckLink';

const ZAHL = new Intl.NumberFormat('de-DE');

/** The Wert column stays visible when the table scrolls sideways. */
const WERT_STIL = { ...BETRAG_STIL, ...ERSTE_SPALTE_STIL };

const ANZAHL = (n: number) => (n < 0 ? `−${ZAHL.format(-n)}` : ZAHL.format(n));

/** A count field of the table: digits only. */
function AnzahlFeld({
  label,
  wert,
  onWert,
}: Readonly<{
  label: string;
  wert: number | null | undefined;
  onWert: (w: number | null) => void;
}>) {
  const anzeige = wert === null || wert === undefined ? '' : String(wert);
  return (
    <TextInput
      aria-label={label}
      value={anzeige}
      inputMode="numeric"
      autoComplete="off"
      maxLength={9}
      placeholder="0"
      data-nav=""
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const ziffern = e.currentTarget.value.replace(/\D/g, '');
        onWert(ziffern === '' ? null : Number(ziffern));
      }}
      styles={{
        input: {
          textAlign: 'right',
          fontVariantNumeric: 'tabular-nums',
          fontSize: 'max(16px, 1rem)',
          minWidth: 72,
        },
      }}
    />
  );
}

/** Missing coins of one denomination: choose a Fach and bring whole rolls into the Ziel-Fach. */
function NachschubZeile({
  nennwert,
  fehlt,
  wahl,
  quellen,
  onWahl,
  onVorschlag,
}: Readonly<{
  nennwert: number;
  fehlt: number;
  wahl: NachschubMap[number];
  quellen: readonly BargeldFachDto[];
  onWahl: (w: NachschubMap[number]) => void;
  onVorschlag: () => void;
}>) {
  const rolle = muenzrolle(nennwert);
  const bestandIn = (f: BargeldFachDto | undefined) =>
    f?.bestand.find((b) => b.nennwertCent === nennwert)?.anzahl ?? 0;
  const quelle = quellen.find((f) => f.id === wahl?.fachId);
  const vorrat = bestandIn(quelle);
  const ganzeMoeglich = !!rolle && vorrat >= rolle;
  const stueck = wahl?.stueck ?? 0;
  const rollen = rolle && stueck % rolle === 0 ? stueck / rolle : null;
  return (
    <Stack gap="xs">
      {fehlt > 0 && (
        <Text size="sm" c="orange.8" fw={600}>
          Es fehlen {ZAHL.format(fehlt)} × {centAnzeigen(nennwert)} im Ziel-Fach.
        </Text>
      )}
      {!wahl && (
        <Stack gap={4}>
          <Group gap="xs">
            <Button type="button" variant="default" size="sm" onClick={onVorschlag}>
              {rolle ? 'Münzrollen ins Ziel-Fach holen' : 'Aus einem anderen Fach holen'}
            </Button>
            <InfoHinweis feld="Fehlbestand" text={HILFE.kassen.fehlbestand} />
          </Group>
          <Text size="xs" c="dimmed">
            Oder lass es so: Die Kasse geht diesmal mit weniger raus, der Grundbestand bleibt
            unverändert (du bestätigst das beim Prüfen).
          </Text>
        </Stack>
      )}
      {wahl && (
        <Group align="flex-end" gap="md" wrap="wrap">
          <Select
            label="Aus Fach"
            data={quellen.map((f) => ({
              value: f.id,
              label: `${f.name} (${ZAHL.format(bestandIn(f))} × ${centAnzeigen(nennwert)})`,
            }))}
            value={wahl.fachId}
            onChange={(v) => onWahl({ fachId: v, stueck: wahl.stueck })}
            w={{ base: '100%', sm: 280 }}
            comboboxProps={{ width: 'target', withinPortal: true }}
            nothingFoundMessage="Kein Fach"
            searchable
          />
          {ganzeMoeglich && rolle ? (
            <ZahlFeld
              label={`Rollen à ${rolle} Stück`}
              value={rollen ?? Math.ceil(stueck / rolle)}
              onChange={(v) =>
                onWahl({
                  fachId: wahl.fachId,
                  stueck: Math.min(Math.max(0, Number(v) || 0) * rolle, vorrat),
                })
              }
              min={0}
              max={Math.floor(vorrat / rolle)}
              w={{ base: '100%', sm: 190 }}
            />
          ) : (
            <ZahlFeld
              label="Stück (keine ganze Rolle)"
              value={stueck}
              onChange={(v) =>
                onWahl({
                  fachId: wahl.fachId,
                  stueck: Math.min(Math.max(0, Number(v) || 0), vorrat),
                })
              }
              min={0}
              max={vorrat}
              w={{ base: '100%', sm: 190 }}
            />
          )}
          <Text size="sm" pb={10}>
            {rollenText(nennwert, stueck)}
            {rolle && !ganzeMoeglich && quelle ? ' · keine ganze Rolle im Fach' : ''}
          </Text>
          <Button
            type="button"
            variant="light"
            color="red"
            size="sm"
            onClick={() => onWahl(undefined)}
          >
            Entfernen
          </Button>
        </Group>
      )}
    </Stack>
  );
}

/** The denominations of a matrix row as one line (phone cards), changed ones bold. */
function MatrixStueckelung({ zeile }: Readonly<{ zeile: MatrixZeile }>) {
  const nennwerte = NENNWERTE_CENT.filter(
    (n) => zeile.werte[n] || zeile.geaendert?.nennwerte.has(n),
  );
  if (nennwerte.length === 0) return 'leer';
  return nennwerte.map((n, i) => {
    const geaendert = !!zeile.geaendert?.nennwerte.has(n);
    return (
      <Fragment key={n}>
        {i > 0 && ' · '}
        <Text
          span
          inherit
          fw={geaendert ? 700 : 400}
          c={geaendert ? 'var(--mantine-color-text)' : undefined}
        >
          {ZAHL.format(zeile.werte[n] ?? 0)} × {centAnzeigen(n)}
        </Text>
      </Fragment>
    );
  });
}

/** Summary before booking: the booking lines, the figures and the warnings to confirm. */
function Zusammenfassung({
  rechnung,
  matrix,
  erloesKontoId,
  warnungen,
  kontoName,
  datum,
  kasseName,
  laeuft,
  fehler,
  onBuchen,
  onClose,
}: Readonly<{
  rechnung: ReturnType<typeof berechneKassenabrechnung>;
  matrix: readonly MatrixZeile[];
  erloesKontoId: string;
  warnungen: readonly string[];
  kontoName: (id: string) => string;
  datum: string;
  kasseName: string;
  laeuft: boolean;
  fehler: string | null;
  onBuchen: () => void;
  onClose: () => void;
}>) {
  const [bestaetigt, setBestaetigt] = useState<ReadonlySet<string>>(new Set());
  const offen = warnungen.some((w) => !bestaetigt.has(w));
  const erloesZeile = rechnung.zeilen.find((z) => z.kontoId === erloesKontoId);
  const verschiebung = verschiebText(datum, useDatumsgrenze().festBis);
  return (
    <Modal
      opened
      onClose={laeuft ? () => undefined : onClose}
      title="Abrechnung prüfen"
      size="min(95vw, 1300px)"
      closeOnClickOutside={!laeuft}
    >
      <Stack>
        {verschiebung && (
          <Alert color="yellow" title="Buchungsdatum verschoben">
            {verschiebung}
          </Alert>
        )}
        <Text>
          <Text span fw={600}>
            Kasse:
          </Text>{' '}
          {kasseName} · {datumAnzeigen(datum)}
        </Text>
        <Table tabularNums verticalSpacing={4}>
          <Table.Tbody>
            <Table.Tr>
              <Table.Td>Bestand laut Buchhaltung</Table.Td>
              <Table.Td style={BETRAG_STIL}>{centAnzeigen(rechnung.sollCent)}</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td>Gezählt (Ist)</Table.Td>
              <Table.Td style={BETRAG_STIL}>{centAnzeigen(rechnung.istCent)}</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td fw={700}>Einnahme</Table.Td>
              <Table.Td style={{ ...BETRAG_STIL, fontWeight: 700 }}>
                {centAnzeigen(rechnung.einnahmeCent)}
              </Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td>Davon auf Events verteilt</Table.Td>
              <Table.Td style={BETRAG_STIL}>{centAnzeigen(rechnung.eventSummeCent)}</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td>Keinem Event zugeordnet</Table.Td>
              <Table.Td
                style={BETRAG_STIL}
                c={rechnung.fehlerCent === 0 ? undefined : 'orange.8'}
                fw={rechnung.fehlerCent === 0 ? 400 : 700}
              >
                {centAnzeigen(rechnung.fehlerCent)}
              </Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
        {rechnung.zeilen.length === 0 ? (
          <Alert color="teal">
            Es stimmt alles, es ist keine Buchung nötig. Die Abrechnung wird nur protokolliert.
          </Alert>
        ) : (
          <Stack gap="xs">
            <Text fw={600}>Daraus entsteht eine Buchung („Kassenabrechnung“)</Text>
            {erloesZeile && (
              <Text size="sm">
                {kontoName(erloesZeile.kontoId)}: {centAnzeigen(erloesZeile.betragCent)}
                {erloesZeile.steuerArt === 'ust' &&
                  ` (Umsatzsteuer ${(erloesZeile.steuersatz ?? 0) / 100} %: netto ${centAnzeigen(erloesZeile.nettoCent ?? 0)}, Steuer ${centAnzeigen(erloesZeile.steuerCent ?? 0)})`}
              </Text>
            )}
            <Box visibleFrom="md">
              <Table.ScrollContainer minWidth={560}>
                <Table tabularNums verticalSpacing={4} horizontalSpacing={6} fz="xs" withRowBorders>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th />
                      {NENNWERTE_CENT.map((n) => (
                        <Table.Th key={n} style={BETRAG_STIL}>
                          {centAnzeigen(n)}
                        </Table.Th>
                      ))}
                      <Table.Th style={BETRAG_STIL}>Summe</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {matrix.map((z) => (
                      <Table.Tr key={z.key}>
                        <Table.Td>{z.label}</Table.Td>
                        {NENNWERTE_CENT.map((n) => {
                          const wert = z.werte[n] ?? 0;
                          // A changed value stands out, also when it is 0.
                          const geaendert = !!z.geaendert?.nennwerte.has(n);
                          return (
                            <Table.Td
                              key={n}
                              style={{ ...BETRAG_STIL, fontWeight: geaendert ? 700 : 400 }}
                              c={wert < 0 ? 'red' : wert === 0 && !geaendert ? 'dimmed' : undefined}
                            >
                              {wert !== 0 || geaendert ? ZAHL.format(wert) : '–'}
                            </Table.Td>
                          );
                        })}
                        <Table.Td
                          style={{
                            ...BETRAG_STIL,
                            fontWeight: z.geaendert ? (z.geaendert.summe ? 700 : 400) : 600,
                          }}
                        >
                          {centAnzeigen(z.summeCent)}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </Box>
            <Stack gap="xs" hiddenFrom="md">
              {matrix.map((z) => (
                <Paper key={z.key} withBorder p="sm">
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <Text fw={600} size="sm">
                      {z.label}
                    </Text>
                    <Text
                      fw={z.geaendert ? (z.geaendert.summe ? 700 : 400) : 600}
                      size="sm"
                      style={BETRAG_STIL}
                    >
                      {centAnzeigen(z.summeCent)}
                    </Text>
                  </Group>
                  <Text size="sm" c="dimmed">
                    <MatrixStueckelung zeile={z} />
                  </Text>
                </Paper>
              ))}
            </Stack>
          </Stack>
        )}
        {warnungen.length > 0 && (
          <Alert color="orange" title="Bitte prüfen">
            <Stack gap="xs">
              {warnungen.map((w) => (
                <Checkbox
                  key={w}
                  label={`${w} Das ist richtig so.`}
                  checked={bestaetigt.has(w)}
                  onChange={(e) => {
                    const an = e.currentTarget.checked;
                    setBestaetigt((alt) => {
                      const neu = new Set(alt);
                      if (an) neu.add(w);
                      else neu.delete(w);
                      return neu;
                    });
                  }}
                />
              ))}
            </Stack>
          </Alert>
        )}
        <Text size="sm" c="dimmed">
          Eine gespeicherte Abrechnung lässt sich nicht ändern. Zum Korrigieren stornierst du die
          Buchung im Journal.
        </Text>
        {fehler && <Alert color="red">{fehler}</Alert>}
        <Group grow preventGrowOverflow={false}>
          <Button variant="default" onClick={onClose} disabled={laeuft}>
            Zurück zur Eingabe
          </Button>
          <Button onClick={onBuchen} loading={laeuft} disabled={offen || laeuft}>
            Abrechnen und buchen
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function AbrechnenFormular({
  vorschau,
  faecher,
  kontoNamen,
  erloesOptionen,
  steuersaetze,
  zeitraeume,
}: Readonly<{
  vorschau: KassenabrechnungVorschauDto;
  faecher: readonly BargeldFachDto[];
  kontoNamen: ReadonlyMap<string, string>;
  erloesOptionen: readonly { value: string; label: string }[];
  /** Default tax rate Art per Konto. */
  steuersaetze: ReadonlyMap<string, SteuersatzArt | null>;
  zeitraeume: readonly SteuersatzZeitraum[];
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const { kasse } = vorschau;
  const navigate = useNavigate();
  const basis = entwurfBasis({
    saldoCent: kasse.saldoCent,
    letzteAbrechnungId: kasse.letzteAbrechnung?.id ?? null,
    zaehlungIds: vorschau.zaehlungen.map((z) => z.id),
  });
  // A draft of this Kasse survives a reload; one that no longer fits the preview is dropped with a hint.
  const [gelesen] = useState(() => entwurfLesen(window.localStorage, kasse.kontoId, basis));
  const e0 = gelesen.art === 'entwurf' ? gelesen.entwurf : null;
  const [entwurfVerworfen, setEntwurfVerworfen] = useState(gelesen.art === 'verworfen');
  const [datum, setDatum] = useState(e0?.datum ?? heuteBerlin());
  const [ist, setIst] = useState<Mengen>(e0?.ist ?? {});
  const [erloesWahl, setErloesWahl] = useState<string | null>(e0?.erloesWahl ?? null);
  const [zielWahl, setZielWahl] = useState<string | null>(e0?.zielWahl ?? null);
  const [nachschub, setNachschub] = useState<NachschubMap>(e0?.nachschub ?? {});
  const [eventEingabe, setEventEingabe] = useState<Record<string, number | null>>(
    e0?.eventEingabe ?? {},
  );
  const [pruefen, setPruefen] = useState(false);
  const [leerFrage, setLeerFrage] = useState(false);
  const leerBestaetigt = useRef(false);
  const [gespeichert, setGespeichert] = useState<KassenabrechnungErgebnisDto | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const schluessel = useRef<{ schluessel: string; inhalt: string } | null>(e0?.schluessel ?? null);
  const verlassen = useRef(false);

  const eingabenVerwerfen = () => {
    entwurfLoeschen(window.localStorage, kasse.kontoId);
    schluessel.current = null;
    setDatum(heuteBerlin());
    setIst({});
    setErloesWahl(null);
    setZielWahl(null);
    setNachschub({});
    setEventEingabe({});
    setEntwurfVerworfen(false);
  };

  const erloesId = erloesWahl ?? kasse.standardErloesKonto.id;
  const zielId = zielWahl ?? kasse.standardZielFach.id;
  const zielFach = faecher.find((f) => f.id === zielId);
  const quellen = faecher.filter((f) => f.id !== kasse.kontoId && f.id !== zielId);

  const istListe = useMemo(() => mengenStueckelung(ist), [ist]);
  const zielMitNachschub = zielBestandMitNachschub(zielFach?.bestand ?? [], nachschub);
  const vorschlag = transferVorschlag(istListe, kasse.grundbestand, zielMitNachschub);
  const transfer: Mengen = stueckelungMengen(vorschlag.transfer);
  const fehlt = fehlbestandJe(ist, kasse.grundbestand, transfer);
  const transfers = transfersBody(zielId, transfer, nachschub);

  const eventVorschlag = eventEinnahmenVorschlag(
    kasse.saldoCent,
    vorschau.zaehlungen.map((z) => ({
      eventId: z.eventId,
      zaehlungId: z.id,
      summeCent: z.summeCent,
      gezaehltAm: z.gezaehltAm,
      eventBeginn: z.eventBeginn,
    })),
  );
  const events = eventBetraegeMit(eventVorschlag, eventEingabe);

  const rechnung = useMemo(
    () =>
      berechneKassenabrechnung({
        kasse: { id: kasse.kontoId, name: kasse.name },
        bestand: kasse.bestand,
        grundbestand: kasse.grundbestand,
        ist: istListe,
        transfers,
        erloesKonto: {
          id: erloesId,
          steuersatz: steuersatzAm(zeitraeume, steuersaetze.get(erloesId) ?? null, datum),
        },
        zielFachId: zielId,
        events,
      }),
    // `transfers` and `events` are rebuilt every render; their inputs are the real dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      kasse,
      istListe,
      nachschub,
      zielId,
      erloesId,
      steuersaetze,
      zeitraeume,
      datum,
      eventEingabe,
      vorschau,
    ],
  );
  const matrix = abrechnungsMatrix({
    ist: istListe,
    transfers,
    zielFach: zielFach ?? { id: zielId, name: kontoNamen.get(zielId) ?? zielId, bestand: [] },
    quellen: quellen.map((f) => ({ id: f.id, name: f.name, bestand: f.bestand })),
  });
  const bestandFehler = useMemo(
    () =>
      rechnung.zeilen.length > 0 ? pruefeBestand(rechnung.zeilen, faecherAlsBestand(faecher)) : [],
    [rechnung, faecher],
  );
  const warnungen = [
    ...rechnung.warnungen,
    ...(datum > heuteBerlin() ? ['Das Datum liegt in der Zukunft.'] : []),
  ];
  const zielFehlt = zielId === kasse.kontoId;
  const buchbar = datum !== '' && !zielFehlt && bestandFehler.length === 0 && !!erloesId;
  const ungespeichert = !mengenLeer(ist);
  const verwerfen = useVerwerfenWarnung(ungespeichert);

  // Every change is kept in the draft (not after a successful booking, which clears it).
  useEffect(() => {
    if (verlassen.current) return;
    if (
      mengenLeer(ist) &&
      Object.keys(nachschub).length === 0 &&
      Object.keys(eventEingabe).length === 0
    ) {
      entwurfLoeschen(window.localStorage, kasse.kontoId);
      return;
    }
    entwurfSchreiben(window.localStorage, kasse.kontoId, {
      v: 1,
      basis,
      datum,
      ist,
      erloesWahl,
      zielWahl,
      nachschub,
      eventEingabe,
      schluessel: schluessel.current,
    });
  }, [basis, datum, ist, erloesWahl, zielWahl, nachschub, eventEingabe, kasse.kontoId]);

  const body = (key: string): KassenabrechnungEingabeInput => ({
    idempotenzSchluessel: key,
    kontoId: kasse.kontoId,
    datum,
    ist: istListe,
    erloesKontoId: erloesId,
    zielFachId: zielId,
    transfers,
    events: events.map((e) => ({
      eventId: e.eventId,
      zaehlungId: e.zaehlungId,
      betragCent: e.betragCent,
    })),
  });

  const buchen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      const inhalt = JSON.stringify(body(''));
      schluessel.current = schluesselFuer(schluessel.current, inhalt, () => crypto.randomUUID());
      // The key belongs to the draft: after a reload the same content keeps it.
      const roh = entwurfLesen(window.localStorage, kasse.kontoId, basis);
      if (roh.art === 'entwurf')
        entwurfSchreiben(window.localStorage, kasse.kontoId, {
          ...roh.entwurf,
          schluessel: schluessel.current,
        });
      return jsonOderFehler<KassenabrechnungErgebnisDto>(
        await api.finanzen.kassenabrechnungen.$post({ json: body(schluessel.current.schluessel) }),
      );
    },
    onSuccess: (ergebnis) => {
      verlassen.current = true;
      entwurfLoeschen(window.localStorage, kasse.kontoId);
      verwerfen.abgeschlossen();
      schluessel.current = null;
      void qc.invalidateQueries({ queryKey: finanzenKeys.alle });
      void qc.invalidateQueries({ queryKey: ['kassen'] });
      setGespeichert(ergebnis);
      void navigate(kassenabrechnungPfad(ergebnis.id));
      setIst({});
      setNachschub({});
      setEventEingabe({});
      setPruefen(false);
    },
  });

  const pruefenOeffnen = () => {
    if (!buchbar) return;
    buchen.reset();
    // A typed 0 counts as input; only untouched or emptied fields ask back.
    if (NENNWERTE_CENT.every((n) => ist[n] == null)) {
      leerBestaetigt.current = false;
      setLeerFrage(true);
    } else setPruefen(true);
  };

  const erstesIstFeld = () =>
    formRef.current?.querySelector<HTMLElement>('input[aria-label^="Ist "]');

  useStartFokus(true, erstesIstFeld);

  // The success message scrolls into view: the form above resets.
  useEffect(() => {
    if (gespeichert) window.scrollTo({ top: 0 });
  }, [gespeichert]);

  const kontoName = (id: string) => kontoNamen.get(id) ?? id;
  const zielOptionen = faecher
    .filter((f) => f.id !== kasse.kontoId)
    .map((f) => ({ value: f.id, label: f.name }));
  // Until something is counted, the computed columns stay empty.
  const gezaehlt = NENNWERTE_CENT.some((n) => ist[n] != null);
  const erwartet = erwarteterBestand(vorschau.zaehlungen, kasse.bestand);
  const grundCent = rechnung.posten.reduce((s, p) => s + p.nennwertCent * p.grundbestand, 0);
  const eventsOffen = vorschau.zaehlungen.length === 0;

  return (
    <Stack maw={1100}>
      <ZurueckLink to="/finanzen/kassen">Kassen</ZurueckLink>
      <Title order={2}>Kasse „{kasse.name}“ abrechnen</Title>
      <Text c="dimmed" size="sm">
        Zähle die Kasse durch. Die Einnahme ist Ist minus Bestand laut Buchhaltung und wird als ein
        Erlös gebucht. Danach füllst du die Kasse auf den Grundbestand auf.
      </Text>
      {entwurfVerworfen && (
        <Alert color="yellow" withCloseButton onClose={() => setEntwurfVerworfen(false)}>
          Deine gespeicherten Eingaben passten nicht mehr zum aktuellen Stand der Kasse (z. B. wurde
          inzwischen abgerechnet oder neu gezählt) und wurden verworfen.
        </Alert>
      )}
      {gespeichert && (
        <Alert
          color="green"
          title="Abrechnung gespeichert"
          withCloseButton
          onClose={() => setGespeichert(null)}
        >
          <Group gap="md">
            <Text size="sm">
              {gespeichert.wiederholt ? 'Die Abrechnung war schon gespeichert. ' : ''}
              {gespeichert.buchungId
                ? `Buchung Nr. ${gespeichert.buchungSeq} (Einnahme ${centAnzeigen(gespeichert.einnahmeCent)}).`
                : 'Es stimmt alles, es wurde keine Buchung angelegt.'}
            </Text>
            {gespeichert.buchungId && (
              <Anchor component={Link} to={detailPfad(gespeichert.buchungId)} size="sm">
                Buchung ansehen
              </Anchor>
            )}
            <Anchor component={Link} to={kassenabrechnungPfad(gespeichert.id)} size="sm">
              Abrechnung ansehen
            </Anchor>
          </Group>
        </Alert>
      )}
      <form
        ref={formRef}
        noValidate
        onKeyDown={(e) => enterWeiter(e, formRef.current, pruefenOeffnen)}
        onSubmit={(e) => {
          e.preventDefault();
          pruefenOeffnen();
        }}
      >
        <Stack>
          <SimpleGrid style={{ alignItems: 'end' }} cols={{ base: 1, sm: 3 }} spacing="md">
            <Stack gap={4}>
              <DatumFeld
                label="Datum"
                value={datum}
                onWert={setDatum}
                loeschbar={false}
                data-nav=""
              />
              <VerschiebHinweis datum={datum} />
            </Stack>
            <Select
              label={<FeldLabel text="Erlöskonto" hilfe={HILFE.kassen.erloeskonto} />}
              searchable
              data={erloesOptionen}
              value={erloesId}
              onChange={setErloesWahl}
              allowDeselect={false}
              nothingFoundMessage="Kein Erlöskonto gefunden"
              data-nav=""
            />
            <Select
              label={<FeldLabel text="Ziel-Fach" hilfe={HILFE.kassen.zielFach} />}
              searchable
              data={zielOptionen}
              value={zielId}
              onChange={(v) => {
                setZielWahl(v);
                setNachschub({});
              }}
              allowDeselect={false}
              nothingFoundMessage="Kein Fach gefunden"
              error={zielFehlt ? 'Das Ziel-Fach muss ein anderes Fach sein.' : undefined}
              data-nav=""
            />
          </SimpleGrid>

          {vorschau.zaehlungen.length > 0 && (
            <Paper withBorder p="sm">
              <Stack gap={4}>
                <Text fw={500} size="sm">
                  Dienst-Zählung
                </Text>
                {vorschau.zaehlungen.map((z) => (
                  <Group key={z.eventId} gap="xs" wrap="wrap">
                    <BereichLink to={`/kalender/events/${encodeURIComponent(z.eventId)}`}>
                      {z.eventTitel}
                    </BereichLink>
                    <Text size="sm" c="dimmed">
                      {datumAnzeigen(z.eventBeginn.slice(0, 10))}
                    </Text>
                    <Text size="sm" fw={700} style={BETRAG_STIL}>
                      {centAnzeigen(z.summeCent)}
                    </Text>
                    <Text size="sm">
                      gezählt von{' '}
                      {z.gezaehltVon ? (
                        <StatusName status={z.gezaehltVon.status}>
                          {mitgliedName(z.gezaehltVon)}
                        </StatusName>
                      ) : (
                        '–'
                      )}
                    </Text>
                  </Group>
                ))}
              </Stack>
            </Paper>
          )}

          <Group gap={2}>
            <Text fw={500} size="sm">
              Zählen und auffüllen
            </Text>
            <InfoHinweis feld="Spalten" text={HILFE.kassen.spalten} />
          </Group>
          <Box style={{ overflowX: 'auto' }}>
            <Table
              role="group"
              aria-label="Kasse zählen und auffüllen"
              verticalSpacing={4}
              horizontalSpacing={6}
              tabularNums
              withRowBorders
            >
              <Table.Thead>
                <Table.Tr>
                  <Table.Th style={WERT_STIL}>Wert</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Bestand</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Grundbestand</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Soll</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Ist</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Transfer</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Kasse danach</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {NENNWERTE_CENT.map((n, i) => {
                  const posten = rechnung.posten[i]!;
                  const bestandAbweichend = posten.soll !== posten.grundbestand;
                  const abweichend = gezaehlt && posten.danach !== posten.grundbestand;
                  return (
                    <Table.Tr key={n}>
                      <Table.Td style={WERT_STIL}>{centAnzeigen(n)}</Table.Td>
                      <Table.Td
                        style={BETRAG_STIL}
                        c={bestandAbweichend ? 'red' : 'dimmed'}
                        fw={bestandAbweichend ? 700 : 400}
                      >
                        {ZAHL.format(posten.soll)}
                      </Table.Td>
                      <Table.Td style={BETRAG_STIL} c="dimmed">
                        {ZAHL.format(posten.grundbestand)}
                      </Table.Td>
                      <Table.Td style={BETRAG_STIL} c="dimmed">
                        {ZAHL.format(erwartet.get(n) ?? 0)}
                      </Table.Td>
                      <Table.Td>
                        <AnzahlFeld
                          label={`Ist ${centAnzeigen(n)}`}
                          wert={ist[n]}
                          onWert={(w) => setIst((alt) => ({ ...alt, [n]: w }))}
                        />
                      </Table.Td>
                      <Table.Td style={BETRAG_STIL}>
                        {gezaehlt ? ANZAHL(transfer[n] ?? 0) : '–'}
                      </Table.Td>
                      <Table.Td
                        style={{ ...BETRAG_STIL, fontWeight: abweichend ? 700 : 400 }}
                        c={abweichend ? 'orange.8' : 'dimmed'}
                      >
                        {gezaehlt ? ZAHL.format(posten.danach) : '–'}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
              <Table.Tfoot>
                <Table.Tr>
                  <Table.Td style={WERT_STIL} fw={700}>
                    Summe
                  </Table.Td>
                  <Table.Td
                    style={{ ...BETRAG_STIL, fontWeight: 700 }}
                    c={rechnung.sollCent !== grundCent ? 'red' : undefined}
                  >
                    {centAnzeigen(rechnung.sollCent)}
                  </Table.Td>
                  <Table.Td style={{ ...BETRAG_STIL, fontWeight: 700 }}>
                    {centAnzeigen(grundCent)}
                  </Table.Td>
                  <Table.Td style={{ ...BETRAG_STIL, fontWeight: 700 }}>
                    {centAnzeigen(
                      NENNWERTE_CENT.reduce((s, n) => s + n * (erwartet.get(n) ?? 0), 0),
                    )}
                  </Table.Td>
                  <Table.Td style={{ ...BETRAG_STIL, fontWeight: 700 }}>
                    {centAnzeigen(rechnung.istCent)}
                  </Table.Td>
                  <Table.Td style={{ ...BETRAG_STIL, fontWeight: 700 }}>
                    {gezaehlt ? centAnzeigen(rechnung.transferCent) : '–'}
                  </Table.Td>
                  <Table.Td style={{ ...BETRAG_STIL, fontWeight: 700 }}>
                    {gezaehlt
                      ? centAnzeigen(
                          rechnung.posten.reduce((s, p) => s + p.nennwertCent * p.danach, 0),
                        )
                      : '–'}
                  </Table.Td>
                </Table.Tr>
              </Table.Tfoot>
            </Table>
          </Box>
          <Stack gap="xs">
            {NENNWERTE_CENT.map((n) => {
              const fehltN = fehlt.get(n) ?? 0;
              if (fehltN <= 0 && !nachschub[n]) return null;
              return (
                <Paper key={`nachschub-${n}`} p="sm" bg="var(--mantine-color-orange-light)">
                  <Text fw={600} size="sm" mb={4}>
                    {centAnzeigen(n)}
                  </Text>
                  <NachschubZeile
                    nennwert={n}
                    fehlt={fehltN}
                    wahl={nachschub[n]}
                    quellen={quellen}
                    onWahl={(w) => setNachschub((alt) => ({ ...alt, [n]: w }))}
                    onVorschlag={() => {
                      const v = nachschubVorschlag(
                        [{ nennwertCent: n, anzahl: fehltN }],
                        quellen.map((f) => ({
                          fachId: f.id,
                          name: f.name,
                          bestand: f.bestand,
                        })),
                      )[0];
                      const rolle = muenzrolle(n);
                      const irgendeins = quellen.find(
                        (f) => (f.bestand.find((b) => b.nennwertCent === n)?.anzahl ?? 0) > 0,
                      );
                      setNachschub((alt) => ({
                        ...alt,
                        [n]: v
                          ? { fachId: v.fachId, stueck: v.anzahl }
                          : { fachId: irgendeins?.id ?? null, stueck: rolle ?? fehltN },
                      }));
                    }}
                  />
                </Paper>
              );
            })}
          </Stack>
          <Paper withBorder p="md">
            <Stack gap="xs">
              <Group gap={2}>
                <Text fw={600}>Einnahme</Text>
                <InfoHinweis feld="Einnahme" text={HILFE.kassen.einnahme} />
              </Group>
              <Text fw={700} size="xl" style={BETRAG_STIL} ta="left">
                {centAnzeigen(rechnung.einnahmeCent)}
              </Text>
              <Text size="sm" c="dimmed">
                Ist {centAnzeigen(rechnung.istCent)} minus Bestand {centAnzeigen(rechnung.sollCent)}
                .
              </Text>
            </Stack>
          </Paper>

          <Stack gap="xs">
            <Group gap={2}>
              <Text fw={600}>Zuordnung zu Events</Text>
              <InfoHinweis feld="Zuordnung zu Events" text={HILFE.kassen.eventZuordnung} />
            </Group>
            {eventsOffen ? (
              <Text size="sm" c="dimmed">
                Seit der letzten Abrechnung gibt es keine Dienst-Zählung. Die ganze Einnahme bleibt
                ohne Event.
              </Text>
            ) : (
              <Table.ScrollContainer minWidth={400}>
                <Table verticalSpacing={4} tabularNums>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Event</Table.Th>
                      <Table.Th style={BETRAG_STIL}>Dienst-Zählung</Table.Th>
                      <Table.Th>Einnahme</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {vorschau.zaehlungen.map((z) => {
                      const e = events.find((x) => x.eventId === z.eventId)!;
                      return (
                        <Table.Tr key={z.eventId}>
                          <Table.Td>
                            <BereichLink to={`/kalender/events/${encodeURIComponent(z.eventId)}`}>
                              {z.eventTitel}
                            </BereichLink>
                            <Text size="xs" c="dimmed">
                              {datumAnzeigen(z.eventBeginn.slice(0, 10))}
                            </Text>
                          </Table.Td>
                          <Table.Td style={BETRAG_STIL}>{centAnzeigen(z.summeCent)}</Table.Td>
                          <Table.Td w={170}>
                            <BetragFeld
                              aria-label={`Einnahme ${z.eventTitel}`}
                              value={e.betragCent}
                              negativ
                              onWert={(c) => setEventEingabe((alt) => ({ ...alt, [z.eventId]: c }))}
                              data-nav=""
                            />
                          </Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
            <Group justify="space-between" wrap="wrap">
              <Group gap={2}>
                <Text fw={600}>Keinem Event zugeordnet</Text>
                <InfoHinweis feld="Keinem Event zugeordnet" text={HILFE.kassen.fehler} />
              </Group>
              <Badge
                size="xl"
                variant="light"
                color={rechnung.fehlerCent === 0 ? 'teal' : 'orange'}
                tt="none"
              >
                {centAnzeigen(rechnung.fehlerCent)}
              </Badge>
            </Group>
          </Stack>

          {bestandFehler.length > 0 && (
            <Alert color="red" title="Das geht so nicht">
              <Stack gap={2}>
                {bestandFehler.map((f) => (
                  <Text key={f} size="sm">
                    {f}
                  </Text>
                ))}
              </Stack>
            </Alert>
          )}
          <Group align="center" gap="md">
            <Button
              color="red"
              type="button"
              variant="light"
              onClick={eingabenVerwerfen}
              disabled={!ungespeichert}
            >
              Eingaben verwerfen
            </Button>
            <Button type="button" onClick={pruefenOeffnen} disabled={!buchbar}>
              Prüfen und abrechnen
            </Button>
            <Text size="sm" c="dimmed">
              Tastenkürzel: Strg+Enter
            </Text>
          </Group>
        </Stack>
      </form>
      {leerFrage && (
        <BestaetigenDialog
          titel="Ist die Kasse wirklich leer?"
          bestaetigenText="Ja, Kasse ist leer"
          onClose={() => {
            setLeerFrage(false);
            // Cancelled: go back to counting.
            if (!leerBestaetigt.current) requestAnimationFrame(() => erstesIstFeld()?.focus());
          }}
          onBestaetigt={async () => {
            leerBestaetigt.current = true;
            setPruefen(true);
          }}
        >
          <Text>Du hast nichts gezählt. Die Kasse wird dann mit 0,00 € abgerechnet.</Text>
        </BestaetigenDialog>
      )}
      {pruefen && (
        <Zusammenfassung
          rechnung={rechnung}
          matrix={matrix}
          erloesKontoId={erloesId}
          warnungen={warnungen}
          kontoName={kontoName}
          datum={datum}
          kasseName={kasse.name}
          laeuft={buchen.isPending}
          fehler={
            buchen.isError ? fehlerText(buchen.error, 'Das Speichern ist fehlgeschlagen.') : null
          }
          onBuchen={() => buchen.mutate()}
          onClose={() => setPruefen(false)}
        />
      )}
      {verwerfen.dialog}
    </Stack>
  );
}

/**
 * Settling a Kasse: the Finanzer:in counts it, the page proposes the transfer to the Ziel-Fach, the
 * allocation of the income to events (from the Dienst-Zählungen) and shows the error live. One
 * booking results (see docs/finanzen.md, „Barkassen“).
 */
export function FinanzenKasseAbrechnenPage() {
  const { kontoId } = useParams();
  const vorschau = useKassenAbrechnungVorschau(kontoId);
  const bargeld = useBargeld({ eigeneFehlermeldung: true });
  const konten = useKonten(true, { eigeneFehlermeldung: true });
  const zeitraeume = useSteuersatzZeitraeume();
  if (vorschau.isError || bargeld.isError || konten.isError) {
    return (
      <Stack>
        <ZurueckLink to="/finanzen/kassen">Kassen</ZurueckLink>
        <Alert color="red">Die Kasse konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  if (!vorschau.data || !bargeld.data || !konten.data || !zeitraeume.data)
    return <Loader m="md" aria-label="Wird geladen" />;
  const eltern = new Set(konten.data.map((k) => k.parentId));
  const erloesOptionen = konten.data
    .filter(
      (k) =>
        k.art === 'erloes' &&
        !eltern.has(k.id) &&
        (!k.archiviert || k.id === vorschau.data.kasse.standardErloesKonto.id),
    )
    .map((k) => ({ value: k.id, label: k.name }));
  return (
    <AbrechnenFormular
      key={kontoId}
      vorschau={vorschau.data}
      faecher={bargeld.data.faecher}
      kontoNamen={new Map(konten.data.map((k) => [k.id, k.name]))}
      erloesOptionen={erloesOptionen}
      steuersaetze={new Map(konten.data.map((k) => [k.id, k.steuersatzArt]))}
      zeitraeume={zeitraeume.data}
    />
  );
}
