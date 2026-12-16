import { useState, type ReactNode } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Collapse,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconChevronDown, IconChevronUp, IconDownload } from '@tabler/icons-react';
import {
  E_RECHNUNG_TYP_GUTSCHRIFT,
  datumAnzeigen,
  formatEuro,
  type ERechnung,
  type ERechnungPartei,
  type ERechnungPosition,
  type ERechnungPruefung,
} from '@c4/shared';
import { anzahlText } from './belegFormular';
import { KartenOderTabelle } from './KartenOderTabelle';
import { satzProzent } from './steuersaetze';

/** Text of the Formatfehler alert: the booking stays possible, the input tax risk is with the Finanzer:in. */
export const FORMATFEHLER_TEXT =
  'Keine gültige E-Rechnung, beim Lieferanten neu anfordern. Buchen bleibt möglich, das Vorsteuer-Risiko trägst du.';

const TYP_TEXT: Record<string, string> = {
  '380': 'Rechnung',
  '381': 'Gutschrift',
  '384': 'Korrekturrechnung',
  '389': 'Selbst ausgestellte Rechnung',
  '326': 'Teilrechnung',
  '875': 'Teilrechnung',
  '876': 'Teilschlussrechnung',
  '877': 'Schlussrechnung',
};
export const eRechnungTypText = (typ: string | null): string =>
  typ ? (TYP_TEXT[typ] ?? `Dokumenttyp ${typ}`) : 'Rechnung';

const EINHEIT_TEXT: Record<string, string> = {
  C62: 'Stk',
  H87: 'Stk',
  PCE: 'Stk',
  EA: 'Stk',
  KGM: 'kg',
  GRM: 'g',
  LTR: 'l',
  MLT: 'ml',
  MTR: 'm',
  HUR: 'Std',
  DAY: 'Tag',
  MON: 'Monat',
  XPP: 'Packung',
  XBX: 'Karton',
  XCR: 'Kasten',
  XBO: 'Flasche',
  XBC: 'Kasten',
  XPK: 'Packung',
  XPA: 'Päckchen',
  XSA: 'Sack',
  XBG: 'Beutel',
  XRO: 'Rolle',
  XCT: 'Karton',
  XCS: 'Kiste',
  XCX: 'Dose',
  XTN: 'Dose',
  XBJ: 'Eimer',
  XJR: 'Glas',
  XKG: 'Fass',
  XBA: 'Fass',
  XTU: 'Tube',
  XPX: 'Palette',
  XBE: 'Bündel',
  KMT: 'km',
  CMT: 'cm',
  MTK: 'm²',
  MTQ: 'm³',
  MIN: 'Min',
  SET: 'Set',
  PR: 'Paar',
  DZN: 'Dutzend',
  LS: 'pauschal',
  WEE: 'Woche',
  ANN: 'Jahr',
};
const einheitText = (code: string | null): string => (code ? (EINHEIT_TEXT[code] ?? code) : '');

const ZAHLART_TEXT: Record<string, string> = {
  '10': 'Barzahlung',
  '30': 'Überweisung',
  '42': 'Überweisung',
  '48': 'Kartenzahlung',
  '49': 'Lastschrift',
  '54': 'Kartenzahlung',
  '55': 'Kartenzahlung',
  '58': 'SEPA-Überweisung',
  '59': 'SEPA-Lastschrift',
};

const datum = (iso: string | null): string => (iso ? datumAnzeigen(iso) : '');

/** One labelled value; renders nothing for an empty value. */
function Wert({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </div>
  );
}

function Partei({ titel, p }: Readonly<{ titel: string; p: ERechnungPartei }>) {
  const a = p.anschrift;
  const ort = [a.plz, a.ort].filter(Boolean).join(' ');
  return (
    <Paper withBorder p="sm">
      <Stack gap={2}>
        <Text size="xs" c="dimmed">
          {titel}
        </Text>
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {p.name ?? '–'}
        </Text>
        {[a.zeile1, a.zeile2, ort, a.land].filter(Boolean).map((z) => (
          <Text key={z} size="sm">
            {z}
          </Text>
        ))}
        {p.ustIdNr && <Text size="sm">USt-IdNr.: {p.ustIdNr}</Text>}
        {p.steuernummer && <Text size="sm">Steuernummer: {p.steuernummer}</Text>}
        {p.email && (
          <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
            {p.email}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

/** The result of the check: colored alert, own German findings directly, Schematron findings folded. */
export function ERechnungPruefungAnzeige({
  pruefung,
}: Readonly<{ pruefung: ERechnungPruefung | null }>) {
  const [offen, setOffen] = useState(false);
  if (!pruefung) return null;
  const eigene = pruefung.meldungen.filter((m) => m.quelle !== 'schematron');
  const schematron = pruefung.meldungen.filter((m) => m.quelle === 'schematron');
  const farbe = pruefung.stufe === 'ok' ? 'green' : pruefung.stufe === 'warnung' ? 'yellow' : 'red';
  const titel =
    pruefung.stufe === 'ok'
      ? 'E-Rechnung geprüft: keine Auffälligkeiten'
      : pruefung.stufe === 'warnung'
        ? 'E-Rechnung geprüft: Hinweise'
        : FORMATFEHLER_TEXT;
  return (
    <Alert color={farbe} title={titel} role="status">
      {(eigene.length > 0 || schematron.length > 0) && (
        <Stack gap={4}>
          {pruefung.stufe === 'warnung' && (
            <Text size="sm">
              Gültige E-Rechnung. Die Abweichungen unten verhindern den Vorsteuerabzug nicht;
              Rechenfehler am besten beim Lieferanten korrigieren lassen.
            </Text>
          )}
          {eigene.map((m, i) => (
            <Text key={`${m.code ?? ''}${i}`} size="sm">
              {m.text}
            </Text>
          ))}
          {schematron.length > 0 && (
            <>
              <Button
                variant="subtle"
                color="gray"
                size="compact-md"
                style={{ alignSelf: 'flex-start' }}
                rightSection={offen ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
                onClick={() => setOffen((o) => !o)}
                aria-expanded={offen}
              >
                Details der Prüfung ({schematron.length})
              </Button>
              <Collapse expanded={offen}>
                <Stack gap={4}>
                  {schematron.map((m, i) => (
                    <Text
                      key={`${m.code ?? ''}${i}`}
                      size="xs"
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      {m.text}
                    </Text>
                  ))}
                </Stack>
              </Collapse>
            </>
          )}
        </Stack>
      )}
    </Alert>
  );
}

/**
 * Read-only view of an e-invoice (CII/UBL model of the API): head, parties, positions (cards below `sm`, table
 * above), allowances/charges, tax, totals, payment and the check result. With `onPrivat` every position gets a
 * "privat" switch (Teilübernahme in the Beleg draft). `schmal` always uses cards (narrow column beside the form).
 */
export function ERechnungAnsicht({
  modell,
  pruefung,
  dateiUrl = null,
  dateiName,
  privatPositionen = [],
  onPrivat,
  schmal = false,
}: Readonly<{
  /** Null: declared an e-invoice but unreadable, only the check result is shown. */
  modell: ERechnung | null;
  pruefung: ERechnungPruefung | null;
  /** Presigned URL of the original (XML or PDF) for "Original herunterladen". */
  dateiUrl?: string | null;
  dateiName?: string;
  privatPositionen?: readonly number[];
  /** Toggles a position private; without it the view is read-only. */
  onPrivat?: (index: number) => void;
  schmal?: boolean;
}>) {
  const download = dateiUrl && (
    <Button
      component="a"
      href={dateiUrl}
      target="_blank"
      rel="noreferrer"
      download={dateiName}
      variant="default"
      leftSection={<IconDownload size={18} />}
      style={{ alignSelf: 'flex-start' }}
    >
      Original herunterladen
    </Button>
  );
  if (!modell) {
    return (
      <Stack gap="sm">
        <ERechnungPruefungAnzeige pruefung={pruefung} />
        {download}
      </Stack>
    );
  }
  const gutschrift = modell.typ === E_RECHNUNG_TYP_GUTSCHRIFT;
  const privat = new Set(privatPositionen);
  const m = modell;
  const posten = m.positionen.map((p, i) => ({ p, i }));
  const privatSchalter = (i: number, mitLabel = true) =>
    onPrivat && (
      <Switch
        size="md"
        label={mitLabel ? 'privat' : undefined}
        checked={privat.has(i)}
        onChange={() => onPrivat(i)}
        py={mitLabel ? 6 : 0}
        aria-label={`Position ${i + 1} ist privat`}
      />
    );

  const summenZeilen: [string, number | null][] = [
    ['Summe der Positionen (netto)', m.summen.positionenNettoCent],
    ['Nachlässe', m.summen.nachlaesseCent],
    ['Zuschläge', m.summen.zuschlaegeCent],
    ['Netto', m.summen.nettoCent],
    ['Umsatzsteuer', m.summen.steuerCent],
    ['Brutto', m.summen.bruttoCent],
    ['Anzahlung', m.summen.anzahlungCent],
    ['Rundung', m.summen.rundungCent],
    ['Zahlbetrag', m.summen.zahlbetragCent],
  ];

  const positionKarte = ({ p, i }: { p: ERechnungPosition; i: number }) => (
    <Paper withBorder p="sm" bg={privat.has(i) ? 'var(--mantine-color-gray-0)' : undefined}>
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Text fw={600} size="sm" style={{ overflowWrap: 'anywhere' }}>
            {i + 1}. {p.text || 'Position'}
          </Text>
          <Text fw={600} size="sm" style={{ whiteSpace: 'nowrap' }}>
            {formatEuro(p.nettoCent)}
          </Text>
        </Group>
        <Text size="sm" c="dimmed">
          {anzahlText(p.mengeMilli)} {einheitText(p.einheit)} × {formatEuro(p.nettopreisCent)}{' '}
          netto, {satzProzent(p.steuersatz)}
        </Text>
        {p.beschreibung && (
          <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
            {p.beschreibung}
          </Text>
        )}
        {privatSchalter(i)}
      </Stack>
    </Paper>
  );

  return (
    <Stack gap="md">
      <ERechnungPruefungAnzeige pruefung={pruefung} />
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
        <Group gap="xs">
          <Title order={4}>E-Rechnung</Title>
          <Badge color={gutschrift ? 'orange' : 'blue'} variant="light">
            {eRechnungTypText(m.typ)}
          </Badge>
          <Badge color="gray" variant="light">
            {m.profil === 'UNBEKANNT' ? m.syntax.toUpperCase() : m.profil}
          </Badge>
        </Group>
        {download}
      </Group>

      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <Wert label="Rechnungsnummer">{m.nummer}</Wert>
        <Wert label="Rechnungsdatum">{datum(m.datum)}</Wert>
        <Wert label="Leistungsdatum">
          {m.leistungsdatum
            ? datum(m.leistungsdatum)
            : m.leistungVon
              ? `${datum(m.leistungVon)} bis ${datum(m.leistungBis)}`
              : ''}
        </Wert>
        <Wert label="Währung">{m.waehrung}</Wert>
        <Wert label="Bestellnummer">{m.bestellnummer}</Wert>
      </SimpleGrid>

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        <Partei titel="Verkäufer" p={m.verkaeufer} />
        <Partei titel="Käufer" p={m.kaeufer} />
      </SimpleGrid>

      <Stack gap="xs">
        <Title order={5}>Positionen</Title>
        {m.positionen.length === 0 && (
          <Text size="sm" c="dimmed">
            Diese E-Rechnung enthält keine Positionen.
          </Text>
        )}
        {schmal ? (
          <Stack gap="xs">
            {posten.map((x) => (
              <Box key={x.i}>{positionKarte(x)}</Box>
            ))}
          </Stack>
        ) : (
          <KartenOderTabelle
            zeilen={posten}
            zeilenKey={(x) => String(x.i)}
            kartenAlsStapel
            tabelle={{ verticalSpacing: 4, horizontalSpacing: 4 }}
            karte={positionKarte}
            kopf={
              <Table.Tr>
                <Table.Th>Pos.</Table.Th>
                <Table.Th>Bezeichnung</Table.Th>
                <Table.Th ta="right">Menge</Table.Th>
                <Table.Th ta="right">Nettopreis</Table.Th>
                <Table.Th ta="right">Netto</Table.Th>
                <Table.Th ta="right">Satz</Table.Th>
                {onPrivat && <Table.Th>privat</Table.Th>}
              </Table.Tr>
            }
            zeile={({ p, i }) => (
              <Table.Tr c={privat.has(i) ? 'dimmed' : undefined}>
                <Table.Td>{i + 1}</Table.Td>
                <Table.Td style={{ overflowWrap: 'anywhere' }}>{p.text}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {anzahlText(p.mengeMilli)} {einheitText(p.einheit)}
                </Table.Td>
                <Table.Td ta="right">{formatEuro(p.nettopreisCent)}</Table.Td>
                <Table.Td ta="right">{formatEuro(p.nettoCent)}</Table.Td>
                <Table.Td ta="right">{satzProzent(p.steuersatz)}</Table.Td>
                {onPrivat && <Table.Td>{privatSchalter(i, false)}</Table.Td>}
              </Table.Tr>
            )}
          />
        )}
      </Stack>

      {m.nachlaesse.length > 0 && (
        <Stack gap={4}>
          <Title order={5}>Nachlässe und Zuschläge</Title>
          {m.nachlaesse.map((n, i) => (
            <Group key={i} justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                {n.art === 'nachlass' ? 'Nachlass' : 'Zuschlag'}
                {n.grund ? `: ${n.grund}` : ''} ({satzProzent(n.steuersatz)})
              </Text>
              <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                {formatEuro(n.art === 'nachlass' ? -n.betragCent : n.betragCent)}
              </Text>
            </Group>
          ))}
        </Stack>
      )}

      {m.steuern.length > 0 && (
        <Stack gap={4}>
          <Title order={5}>Steuer</Title>
          {m.steuern.map((s, i) => (
            <Group key={i} justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm">
                {satzProzent(s.steuersatz)} auf {formatEuro(s.grundlageCent)}
                {s.befreiungsgrund ? ` (${s.befreiungsgrund})` : ''}
              </Text>
              <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                {formatEuro(s.steuerCent)}
              </Text>
            </Group>
          ))}
        </Stack>
      )}

      <Stack gap={4}>
        <Title order={5}>Summen</Title>
        {summenZeilen
          .filter(([, c]) => c !== null)
          .map(([label, c]) => (
            <Group key={label} justify="space-between" wrap="nowrap" gap="xs">
              <Text size="sm" fw={label === 'Zahlbetrag' || label === 'Brutto' ? 600 : undefined}>
                {label}
              </Text>
              <Text
                size="sm"
                fw={label === 'Zahlbetrag' || label === 'Brutto' ? 600 : undefined}
                style={{ whiteSpace: 'nowrap' }}
              >
                {formatEuro(c!)}
              </Text>
            </Group>
          ))}
      </Stack>

      {(m.zahlung.length > 0 || m.faelligkeit || m.zahlungsbedingungen) && (
        <Stack gap="xs">
          <Title order={5}>Zahlung</Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
            {m.zahlung.map((z, i) => (
              <Paper key={i} withBorder p="sm">
                <Stack gap={2}>
                  {z.mittelCode && (
                    <Text size="xs" c="dimmed">
                      {ZAHLART_TEXT[z.mittelCode] ?? `Zahlungsart ${z.mittelCode}`}
                    </Text>
                  )}
                  {z.iban && (
                    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                      IBAN: {z.iban}
                    </Text>
                  )}
                  {z.bic && <Text size="sm">BIC: {z.bic}</Text>}
                  {z.kontoinhaber && <Text size="sm">Kontoinhaber:in: {z.kontoinhaber}</Text>}
                  {z.verwendungszweck && (
                    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                      Verwendungszweck: {z.verwendungszweck}
                    </Text>
                  )}
                </Stack>
              </Paper>
            ))}
            <Wert label="Fällig am">{datum(m.faelligkeit)}</Wert>
            <Wert label="Zahlungsbedingungen">{m.zahlungsbedingungen}</Wert>
          </SimpleGrid>
        </Stack>
      )}

      {m.freitexte.length > 0 && (
        <Stack gap={2}>
          <Title order={5}>Hinweise der Rechnung</Title>
          {m.freitexte.map((t, i) => (
            <Text key={i} size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {t}
            </Text>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
