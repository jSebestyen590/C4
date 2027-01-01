import {
  ActionIcon,
  Alert,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
  CopyButton,
  UnstyledButton,
} from '@mantine/core';
import { IconCheck, IconChevronDown, IconChevronRight, IconCopy } from '@tabler/icons-react';
import { Fragment, useState, type ReactNode } from 'react';
import {
  centZuEuroText,
  csvText,
  elsterEuro,
  kz83Rechenweg,
  UST_ERKLAERUNG_FELDER,
  ustAbschlussLabel,
  type UstErklaerungDto,
  type UstAuswertungDto,
  type UstSatzArt,
  type UstZeitraumDto,
} from '@c4/shared';
import { csvHerunterladen } from '../csvHerunterladen';
import { BETRAG_STIL, useAuswertungUst } from '../finanzenDaten';
import { HILFE } from '../finanzenHilfe';
import { InfoHinweis } from '../InfoHinweis';
import {
  AuswertungTabelle,
  Betrag,
  BetragHinweis,
  KOPF_STIL,
  SUMME_STIL,
  ZeitraumLeiste,
  useZeitraumFilter,
} from './Bausteine';
import { istLeererUstZeitraum, kz83Text } from './ustLogik';

const ART_TEXT: Record<UstSatzArt, string> = {
  regel: 'Regelsatz',
  ermaessigt: 'ermäßigt',
  sonstige: 'sonstiger Satz (nicht in Kz 81/86)',
};

const satzText = (bp: number) => `${(bp / 100).toLocaleString('de-DE')} %`;

function Kopieren({ wert, label }: Readonly<{ wert: string; label: string }>) {
  return (
    <CopyButton value={wert} timeout={1500}>
      {({ copied, copy }) => (
        <Tooltip label={copied ? 'Kopiert' : 'Kopieren'} withArrow>
          <ActionIcon
            variant="subtle"
            color={copied ? 'teal' : 'gray'}
            size={42}
            onClick={copy}
            aria-label={`${label} kopieren`}
          >
            {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
          </ActionIcon>
        </Tooltip>
      )}
    </CopyButton>
  );
}

function KennzahlZeile({
  kz,
  text,
  anzeige,
  wert,
  zusatz,
}: Readonly<{ kz: string; text: string; anzeige: ReactNode; wert: string; zusatz?: ReactNode }>) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="xs">
      <div style={{ minWidth: 0 }}>
        <Text size="sm" c="dimmed">
          {text ? `${kz}: ${text}` : kz}
        </Text>
        <Text fw={700} style={{ fontVariantNumeric: 'tabular-nums' }}>
          {anzeige}
        </Text>
        {zusatz && (
          <Text size="xs" c="dimmed">
            {zusatz}
          </Text>
        )}
      </div>
      <Kopieren wert={wert} label={kz} />
    </Group>
  );
}

function Kennzahlen({ z }: Readonly<{ z: UstZeitraumDto }>) {
  const k = z.kennzahlen;
  const bemessung = (cent: number, ustCent: number) => (
    <>
      <Betrag cent={cent} /> (USt.: <Betrag cent={ustCent} />)
    </>
  );
  const w = kz83Rechenweg(k);
  const rechenweg = (
    <>
      <Betrag cent={w.regelUstCent} /> + <Betrag cent={w.ermaessigtUstCent} />
      {w.sonstigeUstCent !== 0 && (
        <>
          {' '}
          + <Betrag cent={w.sonstigeUstCent} /> (sonstige)
        </>
      )}{' '}
      − <Betrag cent={w.vorsteuerCent} /> = <Betrag cent={w.ergebnisCent} neutral />
    </>
  );
  const elster = (cent: number) => `in ELSTER: ${elsterEuro(cent).toLocaleString('de-DE')}`;
  return (
    <Paper withBorder p="sm" aria-label={`Kennzahlen ${z.label}`}>
      <Stack gap={4}>
        <Text fw={700}>{z.label}</Text>
        <KennzahlZeile
          kz="Kz 81"
          text="Bemessung Regelsatz"
          anzeige={bemessung(k.kz81Cent, k.kz81UstCent)}
          zusatz={elster(k.kz81Cent)}
          wert={String(elsterEuro(k.kz81Cent))}
        />
        <KennzahlZeile
          kz="Kz 86"
          text="Bemessung ermäßigt"
          anzeige={bemessung(k.kz86Cent, k.kz86UstCent)}
          zusatz={elster(k.kz86Cent)}
          wert={String(elsterEuro(k.kz86Cent))}
        />
        <KennzahlZeile
          kz="Kz 66"
          text="Abziehbare Vorsteuer"
          anzeige={<Betrag cent={k.kz66Cent} />}
          wert={centZuEuroText(k.kz66Cent)}
        />
        <KennzahlZeile
          kz="Kz 83"
          text={kz83Text(k.kz83Cent)}
          anzeige={<Betrag cent={k.kz83Cent} neutral />}
          wert={centZuEuroText(k.kz83Cent)}
          zusatz={
            <>
              {rechenweg}
              <br />
              Bereits gezahlt (Vorauszahlung): <Betrag cent={z.vorauszahlungCent} />
            </>
          }
        />
      </Stack>
    </Paper>
  );
}

const ERKLAERUNG_KEYS = Object.keys(UST_ERKLAERUNG_FELDER) as (keyof UstErklaerungDto)[];

/** Annual tile: the fields of the Umsatzsteuererklärung (instead of the Kz of the Voranmeldung). */
function Erklaerung({ z, e }: Readonly<{ z: UstZeitraumDto; e: UstErklaerungDto }>) {
  return (
    <Paper withBorder p="sm" aria-label={`Umsatzsteuererklärung ${z.label}`}>
      <Stack gap={4}>
        <Group gap={2}>
          <Text fw={700}>Umsatzsteuererklärung {z.label}</Text>
          <InfoHinweis feld="Umsatzsteuererklärung" text={HILFE.auswertungen.erklaerung} />
        </Group>
        {ERKLAERUNG_KEYS.map((key) => {
          const text =
            key === 'abschlussCent'
              ? ustAbschlussLabel(e.abschlussCent)
              : UST_ERKLAERUNG_FELDER[key];
          return (
            <KennzahlZeile
              key={key}
              kz={text}
              text=""
              anzeige={<Betrag cent={e[key]} neutral={key === 'abschlussCent'} />}
              wert={centZuEuroText(e[key])}
            />
          );
        })}
      </Stack>
    </Paper>
  );
}

/** A period without any amount: one line that opens the tile. */
function LeererZeitraum({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  const [offen, setOffen] = useState(false);
  return (
    <Stack gap="xs" style={{ gridColumn: '1 / -1' }}>
      <Paper withBorder px="sm">
        <UnstyledButton mih={42} w="100%" aria-expanded={offen} onClick={() => setOffen(!offen)}>
          <Group gap="xs" wrap="nowrap">
            {offen ? <IconChevronDown size={16} /> : <IconChevronRight size={16} />}
            <Text size="sm" c="dimmed">
              {label}: keine Umsätze
            </Text>
          </Group>
        </UnstyledButton>
      </Paper>
      {offen && children}
    </Stack>
  );
}

/** Zahllast cell: a negative amount is a refund, not an error. */
function Zahllast({ cent }: Readonly<{ cent: number }>) {
  return (
    <>
      <Betrag cent={cent} neutral />
      {cent < 0 && (
        <Text size="xs" c="dimmed">
          Erstattung
        </Text>
      )}
    </>
  );
}

function csvDaten(d: UstAuswertungDto) {
  const kopf = [
    'Zeitraum',
    'Steuersatz',
    'Art',
    'Bemessung',
    'Umsatzsteuer',
    'Vorsteuer',
    'Zahllast',
    'Kz 81',
    'Kz 81 USt',
    'Kz 81 in ELSTER (Euro)',
    'Kz 86',
    'Kz 86 USt',
    'Kz 86 in ELSTER (Euro)',
    'Kz 66',
    'Kz 83',
    'Vorauszahlung',
    ...ERKLAERUNG_KEYS.map((key) => UST_ERKLAERUNG_FELDER[key]),
  ];
  const zeilen = d.zeitraeume.flatMap((z) =>
    z.zeilen.map((s, i) => [
      z.label,
      satzText(s.satz),
      ART_TEXT[s.art],
      { cent: s.bemessungCent },
      { cent: s.ustCent },
      { cent: s.vorsteuerCent },
      { cent: s.zahllastCent },
      i === 0 ? { cent: z.kennzahlen.kz81Cent } : null,
      i === 0 ? { cent: z.kennzahlen.kz81UstCent } : null,
      i === 0 ? elsterEuro(z.kennzahlen.kz81Cent) : null,
      i === 0 ? { cent: z.kennzahlen.kz86Cent } : null,
      i === 0 ? { cent: z.kennzahlen.kz86UstCent } : null,
      i === 0 ? elsterEuro(z.kennzahlen.kz86Cent) : null,
      i === 0 ? { cent: z.kennzahlen.kz66Cent } : null,
      i === 0 ? { cent: z.kennzahlen.kz83Cent } : null,
      i === 0 ? { cent: z.vorauszahlungCent } : null,
      ...ERKLAERUNG_KEYS.map((key) =>
        i === 0 && z.erklaerung ? { cent: z.erklaerung[key] } : null,
      ),
    ]),
  );
  return csvText(kopf, zeilen);
}

/** Umsatzsteuer per period and rate, plus the UStVA figures to type into ELSTER. */
export function UstTab() {
  const f = useZeitraumFilter('quartal');
  const q = useAuswertungUst(f.filter);
  const d = q.data;
  const summe = (feld: 'bemessungCent' | 'ustCent' | 'vorsteuerCent' | 'zahllastCent') =>
    (d?.zeitraeume ?? []).reduce((s, z) => s + z.zeilen.reduce((t, r) => t + r[feld], 0), 0);
  const jahr = (d?.zeitraeume ?? []).some((z) => z.erklaerung);
  const hatZeilen = (d?.zeitraeume ?? []).some((z) => z.zeilen.length > 0);
  return (
    <Stack gap="md">
      <ZeitraumLeiste
        f={f}
        csv={d ? () => csvHerunterladen('ust', `${f.von}_${f.bis}`, csvDaten(d)) : null}
      />
      <Text size="sm" c="dimmed">
        Nach Buchungsdatum (Ist-Prinzip). Auslagen zählen mit dem Datum der Erstattung, noch nicht
        erstattete fehlen.
        <InfoHinweis feld="Ist-Prinzip" text={HILFE.auswertungen.istPrinzip} />
      </Text>
      {q.isPending && f.filter && <Loader m="md" aria-label="Auswertung wird geladen" />}
      {q.isError && <Alert color="red">Die Auswertung konnte nicht geladen werden.</Alert>}
      {d && (
        <>
          <Group gap={2}>
            <Title order={4}>
              {jahr ? 'Werte für die Umsatzsteuererklärung' : 'Kennzahlen für ELSTER'}
            </Title>
            <InfoHinweis feld="Kennzahlen" text={HILFE.auswertungen.kennzahlen} />
          </Group>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} style={{ alignItems: 'start' }}>
            {d.zeitraeume.map((z) => {
              const kachel = z.erklaerung ? (
                <Erklaerung z={z} e={z.erklaerung} />
              ) : (
                <Kennzahlen z={z} />
              );
              return istLeererUstZeitraum(z) ? (
                <LeererZeitraum key={z.schluessel} label={z.label}>
                  {kachel}
                </LeererZeitraum>
              ) : (
                <Fragment key={z.schluessel}>{kachel}</Fragment>
              );
            })}
          </SimpleGrid>
          {hatZeilen ? (
            <Stack gap="xs">
              <BetragHinweis>
                Bemessung netto; Umsatzsteuer, Vorsteuer und Zahllast sind Steuerbeträge
              </BetragHinweis>
              <AuswertungTabelle minWidth={760}>
                <Table.Thead style={KOPF_STIL}>
                  <Table.Tr>
                    <Table.Th>Steuersatz</Table.Th>
                    <Table.Th style={BETRAG_STIL}>Bemessung (netto)</Table.Th>
                    <Table.Th style={BETRAG_STIL}>Umsatzsteuer</Table.Th>
                    <Table.Th style={BETRAG_STIL}>Vorsteuer</Table.Th>
                    <Table.Th style={BETRAG_STIL}>Zahllast</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {d.zeitraeume
                    .filter((z) => z.zeilen.length > 0)
                    .map((z) => (
                      <Fragment key={z.schluessel}>
                        <Table.Tr style={{ background: 'var(--mantine-color-default-hover)' }}>
                          <Table.Td colSpan={5}>
                            <Text fw={700} size="sm">
                              {z.label}
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                        {z.zeilen.map((s) => (
                          <Table.Tr key={`${z.schluessel}-${s.satz}`}>
                            <Table.Td>
                              {satzText(s.satz)}{' '}
                              <Text component="span" size="xs" c="dimmed">
                                {ART_TEXT[s.art]}
                              </Text>
                            </Table.Td>
                            {[s.bemessungCent, s.ustCent, s.vorsteuerCent].map((c, i) => (
                              <Table.Td key={i} style={BETRAG_STIL}>
                                <Betrag cent={c} />
                              </Table.Td>
                            ))}
                            <Table.Td style={BETRAG_STIL}>
                              <Zahllast cent={s.zahllastCent} />
                            </Table.Td>
                          </Table.Tr>
                        ))}
                      </Fragment>
                    ))}
                </Table.Tbody>
                <Table.Tfoot>
                  <Table.Tr>
                    <Table.Td style={SUMME_STIL}>Summe</Table.Td>
                    {(['bemessungCent', 'ustCent', 'vorsteuerCent'] as const).map((feld) => (
                      <Table.Td key={feld} style={{ ...SUMME_STIL, ...BETRAG_STIL }}>
                        <Betrag cent={summe(feld)} />
                      </Table.Td>
                    ))}
                    <Table.Td style={{ ...SUMME_STIL, ...BETRAG_STIL }}>
                      <Zahllast cent={summe('zahllastCent')} />
                    </Table.Td>
                  </Table.Tr>
                </Table.Tfoot>
              </AuswertungTabelle>
            </Stack>
          ) : (
            <Text c="dimmed">Keine Umsatzsteuer-Buchungen in diesem Zeitraum.</Text>
          )}
        </>
      )}
    </Stack>
  );
}
