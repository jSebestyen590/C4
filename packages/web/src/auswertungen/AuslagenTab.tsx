import { BarChart } from '@mantine/charts';
import {
  Alert,
  Button,
  Group,
  Input,
  Loader,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import {
  centAnzeigen,
  csvText,
  type AuslageAuswertungBelegDto,
  type AuslageAuswertungMitgliedDto,
  type AuslagenAuswertungDto,
  type AuslagenKennzahlen,
} from '@c4/shared';
import { BereichLink } from '../BereichLink';
import { csvHerunterladen } from '../csvHerunterladen';
import { BETRAG_STIL, belegPfad, datumDe, useAuswertungAuslagen } from '../finanzenDaten';
import { HILFE } from '../finanzenHilfe';
import { InfoHinweis } from '../InfoHinweis';
import { KennzahlKachel, tageAnzeige } from '../KennzahlKachel';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';
import {
  AuswertungTabelle,
  Betrag,
  BetragHinweis,
  CsvKnopf,
  KOPF_STIL,
  SUMME_STIL,
  ZeitraumLeiste,
  useTextParam,
  useZeitraumFilter,
} from './Bausteine';

const euroRund = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});

type Sortierung = 'summe' | 'verzoegerung';

/** Rows by Summe (already delivered that way) or by Ø days Belegdatum -> Erstattung, members without one last. */
function sortiert(
  mitglieder: AuslageAuswertungMitgliedDto[],
  sortierung: Sortierung,
): AuslageAuswertungMitgliedDto[] {
  if (sortierung === 'summe') return mitglieder;
  return [...mitglieder].sort(
    (a, b) => (b.verzoegerungBeleg?.durchschnitt ?? -1) - (a.verzoegerungBeleg?.durchschnitt ?? -1),
  );
}

const name = (m: AuslageAuswertungMitgliedDto) => (m.mitglied ? mitgliedName(m.mitglied) : '');

const zahlweg = (b: AuslageAuswertungBelegDto) =>
  b.erstattungZahlweg === 'bar' ? 'bar' : b.erstattungZahlweg === 'bank' ? 'Bank' : '';

function csvRangliste(d: AuslagenAuswertungDto, mitglieder: AuslageAuswertungMitgliedDto[]) {
  const kopf = [
    'Mitglied',
    'Anzahl',
    'Summe',
    'Erstattet',
    'davon bar',
    'davon Bank',
    'Offen',
    'Offene Belege',
    'Ø Tage Beleg',
    'Median Beleg',
    'Max Beleg',
    'Ø Tage Einreichung',
    'Median Einreichung',
    'Max Einreichung',
    'Älteste offene seit',
    'Älteste offene Tage',
  ];
  const zeile = (titel: string, k: AuslagenKennzahlen) => [
    titel,
    k.anzahl,
    { cent: k.summeCent },
    { cent: k.erstattetCent },
    { cent: k.erstattetBarCent },
    { cent: k.erstattetBankCent },
    { cent: k.offenCent },
    k.offenAnzahl,
    k.verzoegerungBeleg?.durchschnitt,
    k.verzoegerungBeleg?.median,
    k.verzoegerungBeleg?.maximum,
    k.verzoegerungEinreichung?.durchschnitt,
    k.verzoegerungEinreichung?.median,
    k.verzoegerungEinreichung?.maximum,
    k.aeltesteOffen ? datumDe(k.aeltesteOffen.belegdatum) : '',
    k.aeltesteOffen?.tage,
  ];
  return csvText(kopf, [...mitglieder.map((m) => zeile(name(m), m)), zeile('Gesamt', d.gesamt)]);
}

function csvBelege(d: AuslagenAuswertungDto) {
  const namen = new Map(d.mitglieder.map((m) => [m.mitgliedId, name(m)]));
  const kopf = [
    'Mitglied',
    'Nummer',
    'Belegdatum',
    'Eingereicht',
    'Summe',
    'Erstattet am',
    'Zahlweg',
    'Tage Beleg',
    'Tage Einreichung',
    'Offen seit Tagen',
  ];
  return csvText(
    kopf,
    d.belege.map((b) => [
      namen.get(b.mitgliedId) ?? '',
      b.nummer,
      datumDe(b.belegdatum),
      b.eingereichtAm ? datumDe(b.eingereichtAm) : '',
      { cent: b.summeCent },
      b.erstattetAm ? datumDe(b.erstattetAm) : '',
      zahlweg(b),
      b.tageBeleg,
      b.tageEinreichung,
      b.offenSeitTagen,
    ]),
  );
}

function Kacheln({ g }: Readonly<{ g: AuslagenKennzahlen }>) {
  return (
    <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} aria-label="Kennzahlen der Auslagen">
      <KennzahlKachel
        label="Ausgelegt"
        wert={<Betrag cent={g.summeCent} />}
        zusatz={`${g.anzahl} Belege`}
      />
      <KennzahlKachel
        label="Erstattet"
        wert={<Betrag cent={g.erstattetCent} />}
        zusatz={`bar ${centAnzeigen(g.erstattetBarCent)}, Bank ${centAnzeigen(g.erstattetBankCent)}`}
      />
      <KennzahlKachel
        label="Offen"
        wert={<Betrag cent={g.offenCent} />}
        zusatz={`${g.offenAnzahl} Belege`}
      />
      <KennzahlKachel
        label="Ø Beleg → Erstattung"
        wert={tageAnzeige(g.verzoegerungBeleg?.durchschnitt)}
        zusatz={g.verzoegerungBeleg ? `Median ${tageAnzeige(g.verzoegerungBeleg.median)}` : null}
      />
      <KennzahlKachel
        label="Ø Einreichung → Erstattung"
        wert={tageAnzeige(g.verzoegerungEinreichung?.durchschnitt)}
        zusatz={
          g.verzoegerungEinreichung
            ? `Median ${tageAnzeige(g.verzoegerungEinreichung.median)}`
            : null
        }
      />
      <KennzahlKachel
        label="Älteste offene Auslage"
        wert={g.aeltesteOffen ? tageAnzeige(g.aeltesteOffen.tage) : '–'}
        zusatz={g.aeltesteOffen ? `vom ${datumDe(g.aeltesteOffen.belegdatum)}` : null}
      />
    </SimpleGrid>
  );
}

function Verlauf({ verlauf }: Readonly<{ verlauf: AuslagenAuswertungDto['verlauf'] }>) {
  if (verlauf.every((v) => v.anzahl === 0)) return null;
  const daten = verlauf.map((v) => ({
    zeitraum: v.label,
    erstattet: v.erstattetCent / 100,
    offen: v.offenCent / 100,
  }));
  return (
    <Stack gap="xs">
      <Title order={4}>Auslagen je Zeitraum (brutto)</Title>
      <BarChart
        h={240}
        data={daten}
        dataKey="zeitraum"
        type="stacked"
        withLegend
        valueFormatter={(v) => euroRund.format(v)}
        yAxisProps={{ width: 70 }}
        tooltipProps={{
          content: ({ label, payload }) => {
            const v = verlauf.find((x) => x.label === label);
            if (!v) return null;
            return (
              <Paper px="md" py="sm" withBorder shadow="md" radius="md">
                <Text fw={500} mb={4}>
                  {label}
                </Text>
                <Stack gap={2}>
                  {(payload ?? []).map((p) => (
                    <Group key={String(p.name)} justify="space-between" gap="md" wrap="nowrap">
                      <Text size="sm">{p.name === 'erstattet' ? 'Erstattet' : 'Offen'}</Text>
                      <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {euroRund.format(Number(p.value))}
                      </Text>
                    </Group>
                  ))}
                  <Text size="sm" fw={700}>
                    Summe {euroRund.format((v.erstattetCent + v.offenCent) / 100)}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {v.anzahl} Belege, Ø {tageAnzeige(v.verzoegerungBelegDurchschnitt)} bis zur
                    Erstattung
                  </Text>
                </Stack>
              </Paper>
            );
          },
        }}
        series={[
          { name: 'erstattet', label: 'Erstattet', color: 'teal.6' },
          { name: 'offen', label: 'Offen', color: 'orange.6' },
        ]}
      />
    </Stack>
  );
}

function MitgliedName({ m }: Readonly<{ m: AuslageAuswertungMitgliedDto }>) {
  if (!m.mitglied) return <Text span>Unbekanntes Mitglied</Text>;
  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <BereichLink to={mitgliedLink(m.mitglied)} inherit>
        <StatusName status={m.mitglied.status}>{mitgliedName(m.mitglied)}</StatusName>
      </BereichLink>
    </span>
  );
}

const verzoegerungZellen = (v: AuslagenKennzahlen['verzoegerungBeleg']) =>
  [v?.durchschnitt, v?.median, v?.maximum].map((x, i) => (
    <Table.Td key={i} style={BETRAG_STIL}>
      {x === undefined ? '–' : x.toLocaleString('de-DE', { maximumFractionDigits: 1 })}
    </Table.Td>
  ));

function BelegeDrilldown({
  m,
  belege,
  schliessen,
}: Readonly<{
  m: AuslageAuswertungMitgliedDto;
  belege: AuslageAuswertungBelegDto[];
  schliessen: () => void;
}>) {
  return (
    <Stack gap="xs" aria-label="Belege des Mitglieds">
      <Group justify="space-between" align="center">
        <Title order={4}>
          Belege von <MitgliedName m={m} />
        </Title>
        <Button variant="default" onClick={schliessen}>
          Schließen
        </Button>
      </Group>
      <BetragHinweis>Beträge brutto</BetragHinweis>
      <AuswertungTabelle minWidth={820}>
        <Table.Thead style={KOPF_STIL}>
          <Table.Tr>
            <Table.Th>Nummer</Table.Th>
            <Table.Th>Belegdatum</Table.Th>
            <Table.Th>Eingereicht</Table.Th>
            <Table.Th style={BETRAG_STIL}>Summe</Table.Th>
            <Table.Th>Erstattet am</Table.Th>
            <Table.Th>Zahlweg</Table.Th>
            <Table.Th style={BETRAG_STIL}>Tage Beleg</Table.Th>
            <Table.Th style={BETRAG_STIL}>Tage Einreichung</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {belege.map((b) => (
            <Table.Tr key={b.belegId}>
              <Table.Td>
                <BereichLink to={belegPfad(b.belegId)} inherit>
                  {b.nummer}
                </BereichLink>
              </Table.Td>
              <Table.Td style={{ whiteSpace: 'nowrap' }}>{datumDe(b.belegdatum)}</Table.Td>
              <Table.Td style={{ whiteSpace: 'nowrap' }}>{datumDe(b.eingereichtAm)}</Table.Td>
              <Table.Td style={BETRAG_STIL}>
                <Betrag cent={b.summeCent} />
              </Table.Td>
              <Table.Td style={{ whiteSpace: 'nowrap' }}>
                {b.erstattetAm ? datumDe(b.erstattetAm) : '–'}
              </Table.Td>
              <Table.Td>{zahlweg(b) || '–'}</Table.Td>
              {b.erstattetAm ? (
                <>
                  <Table.Td style={BETRAG_STIL}>{b.tageBeleg ?? '–'}</Table.Td>
                  <Table.Td style={BETRAG_STIL}>{b.tageEinreichung ?? '–'}</Table.Td>
                </>
              ) : (
                <Table.Td colSpan={2} style={{ ...BETRAG_STIL, whiteSpace: 'nowrap' }}>
                  <Text span inherit c="orange">
                    offen seit {b.offenSeitTagen} {b.offenSeitTagen === 1 ? 'Tag' : 'Tagen'}
                  </Text>
                </Table.Td>
              )}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </AuswertungTabelle>
    </Stack>
  );
}

/** Auslagen per member: key figures, chart per period, ranking with drill-down into the Belege. */
export function AuslagenTab() {
  const f = useZeitraumFilter();
  const q = useAuswertungAuslagen(f.filter);
  const [sortierung, setSortierung] = useTextParam('sortierung', 'summe');
  const [gewaehlt, setGewaehlt] = useTextParam('mitglied');
  const d = q.data;
  const mitglieder = d
    ? sortiert(d.mitglieder, sortierung === 'verzoegerung' ? 'verzoegerung' : 'summe')
    : [];
  const drill = d?.mitglieder.find((m) => m.mitgliedId === gewaehlt);
  const toggle = (id: string) => setGewaehlt(gewaehlt === id ? '' : id);
  return (
    <Stack gap="md">
      <ZeitraumLeiste
        f={f}
        csv={
          d
            ? () => csvHerunterladen('auslagen', `${f.von}_${f.bis}`, csvRangliste(d, mitglieder))
            : null
        }
        csvLabel="Rangliste als CSV"
        extra={
          <>
            <Input.Wrapper label="Sortierung">
              <SegmentedControl
                size="md"
                styles={{ label: { paddingBlock: 9 } }}
                value={sortierung}
                onChange={setSortierung}
                data={[
                  { value: 'summe', label: 'Summe' },
                  { value: 'verzoegerung', label: 'Verzögerung' },
                ]}
              />
            </Input.Wrapper>
            <CsvKnopf
              label="Belege als CSV"
              csv={
                d
                  ? () => csvHerunterladen('auslagen-belege', `${f.von}_${f.bis}`, csvBelege(d))
                  : null
              }
            />
          </>
        }
      />
      <Text size="sm" c="dimmed">
        Auslagen nach Belegdatum, erstattet oder offen nach dem heutigen Stand.
        <InfoHinweis feld="Auslagen" text={HILFE.auswertungen.auslagen} />
      </Text>
      {q.isPending && f.filter && <Loader m="md" aria-label="Auswertung wird geladen" />}
      {q.isError && <Alert color="red">Die Auswertung konnte nicht geladen werden.</Alert>}
      {d &&
        (d.gesamt.anzahl === 0 ? (
          <Text c="dimmed">Keine Auslagen in diesem Zeitraum.</Text>
        ) : (
          <>
            <Kacheln g={d.gesamt} />
            <Verlauf verlauf={d.verlauf} />
            <BetragHinweis>Beträge brutto</BetragHinweis>
            <AuswertungTabelle minWidth={1240}>
              <Table.Thead style={KOPF_STIL}>
                <Table.Tr>
                  <Table.Th>Mitglied</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Anzahl</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Summe</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Erstattet</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Offen</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Ø Beleg</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Median Beleg</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Max Beleg</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Ø Einr.</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Median Einr.</Table.Th>
                  <Table.Th style={BETRAG_STIL}>Max Einr.</Table.Th>
                  <Table.Th>Älteste offene</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {mitglieder.map((m) => (
                  <Table.Tr
                    key={m.mitgliedId}
                    onClick={() => toggle(m.mitgliedId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggle(m.mitgliedId);
                      }
                    }}
                    tabIndex={0}
                    aria-expanded={gewaehlt === m.mitgliedId}
                    bg={
                      gewaehlt === m.mitgliedId ? 'var(--mantine-color-default-hover)' : undefined
                    }
                    style={{ cursor: 'pointer' }}
                  >
                    <Table.Td>
                      <MitgliedName m={m} />
                    </Table.Td>
                    <Table.Td style={BETRAG_STIL}>{m.anzahl}</Table.Td>
                    <Table.Td style={BETRAG_STIL}>
                      <Betrag cent={m.summeCent} />
                    </Table.Td>
                    <Table.Td style={BETRAG_STIL}>
                      <Betrag cent={m.erstattetCent} nullAlsStrich />
                    </Table.Td>
                    <Table.Td style={BETRAG_STIL}>
                      <Betrag cent={m.offenCent} nullAlsStrich />
                    </Table.Td>
                    {verzoegerungZellen(m.verzoegerungBeleg)}
                    {verzoegerungZellen(m.verzoegerungEinreichung)}
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>
                      {m.aeltesteOffen
                        ? `${datumDe(m.aeltesteOffen.belegdatum)} (${tageAnzeige(m.aeltesteOffen.tage)})`
                        : '–'}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
              <Table.Tfoot>
                <Table.Tr>
                  <Table.Td style={SUMME_STIL}>Gesamt</Table.Td>
                  <Table.Td style={{ ...SUMME_STIL, ...BETRAG_STIL }}>{d.gesamt.anzahl}</Table.Td>
                  {[d.gesamt.summeCent, d.gesamt.erstattetCent, d.gesamt.offenCent].map((c, i) => (
                    <Table.Td key={i} style={{ ...SUMME_STIL, ...BETRAG_STIL }}>
                      <Betrag cent={c} />
                    </Table.Td>
                  ))}
                  {[d.gesamt.verzoegerungBeleg, d.gesamt.verzoegerungEinreichung].flatMap((v, j) =>
                    [v?.durchschnitt, v?.median, v?.maximum].map((x, i) => (
                      <Table.Td key={`${j}-${i}`} style={{ ...SUMME_STIL, ...BETRAG_STIL }}>
                        {x === undefined
                          ? '–'
                          : x.toLocaleString('de-DE', { maximumFractionDigits: 1 })}
                      </Table.Td>
                    )),
                  )}
                  <Table.Td style={{ ...SUMME_STIL, whiteSpace: 'nowrap' }}>
                    {d.gesamt.aeltesteOffen
                      ? `${datumDe(d.gesamt.aeltesteOffen.belegdatum)} (${tageAnzeige(d.gesamt.aeltesteOffen.tage)})`
                      : '–'}
                  </Table.Td>
                </Table.Tr>
              </Table.Tfoot>
            </AuswertungTabelle>
            <Text size="xs" c="dimmed">
              Tage: Beleg = Belegdatum bis Erstattung, Einr. = Einreichung bis Erstattung. Klick auf
              ein Mitglied zeigt seine Belege.
            </Text>
            {drill && (
              <BelegeDrilldown
                m={drill}
                belege={d.belege.filter((b) => b.mitgliedId === drill.mitgliedId)}
                schliessen={() => setGewaehlt('')}
              />
            )}
          </>
        ))}
    </Stack>
  );
}
