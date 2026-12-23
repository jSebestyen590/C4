import { Alert, Badge, Loader, Paper, Stack, Table, Text } from '@mantine/core';
import { datumAnzeigen, type BeschlussListenDto } from '@c4/shared';
import { KartenOderTabelle } from '../KartenOderTabelle';
import { mitgliedName } from '../mitglied';
import { useBeschluesse } from '../protokollDaten';
import { SortierAuswahl, SortierKopf, useSortierungParam, type SortSpalte } from '../sortierung';
import { StatusName } from '../StatusAnzeige';
import { useTextParam } from '../urlParameter';
import { BausteinDrawer } from '../protokoll/BausteinDrawer';
import { aufTaste, BausteinListeKopf, useBausteinOeffnen } from '../protokoll/BausteinListeKopf';
import {
  beschlussSuchtext,
  beschlussText,
  entscheidungText,
  filtereListe,
} from '../protokoll/bausteinListenLogik';

type Spalte = 'datum' | 'beschluss' | 'entscheidung';

const SPALTEN: Record<Spalte, SortSpalte<BeschlussListenDto>> = {
  datum: { label: 'Datum', wert: (b) => b.sitzungDatum },
  beschluss: { label: 'Beschluss', wert: beschlussText },
  entscheidung: { label: 'Entscheidung', wert: entscheidungText },
};

/** The Beschluss text; for Aufnahme / Austritt the person is a bold status-colored name (no link). */
function BeschlussAnzeige({ b }: Readonly<{ b: BeschlussListenDto }>) {
  if (b.art === 'abstimmung' || b.art === 'auswahl') return <>{b.titel}</>;
  const vorne = b.art === 'aufnahme' ? 'Aufnahme von ' : 'Ehrenmitgliedschaft von ';
  let name: React.ReactNode = 'Person offen';
  if (b.person) name = <StatusName status={b.person.status}>{mitgliedName(b.person)}</StatusName>;
  else if (b.personName) name = b.personName;
  return (
    <>
      {vorne}
      {name}
    </>
  );
}

function EntscheidungBadge({ b }: Readonly<{ b: BeschlussListenDto }>) {
  const text = entscheidungText(b);
  let farbe = 'gray';
  if (b.art === 'auswahl') farbe = b.optionen.length > 0 ? 'green' : 'gray';
  else if (b.entscheidung === 'angenommen') farbe = 'green';
  else if (b.entscheidung === 'abgelehnt') farbe = 'red';
  return (
    <Badge
      color={farbe}
      variant="light"
      size="lg"
      style={{ maxWidth: '100%' }}
      styles={{ label: { textOverflow: 'clip', whiteSpace: 'normal' } }}
    >
      {text}
    </Badge>
  );
}

/** All decisions (Abstimmung, Aufnahme, Austritt, Auswahl) of the closed protocols. */
export function BeschluessePage() {
  const beschluesse = useBeschluesse();
  const [q, setQ] = useTextParam('q', '');
  const oeffnen = useBausteinOeffnen();
  const gefiltert = filtereListe(beschluesse.data ?? [], q, beschlussSuchtext);
  const { sortiert, sortierung, setSortierung, umschalten } = useSortierungParam<
    BeschlussListenDto,
    Spalte
  >(gefiltert, SPALTEN, { key: 'datum', richtung: 'ab' });

  return (
    <Stack maw={{ base: '100%', md: 960 }}>
      <BausteinListeKopf
        titel="Beschlüsse"
        q={q}
        onQ={setQ}
        sortierAuswahl={
          <SortierAuswahl spalten={SPALTEN} sortierung={sortierung} onSortierung={setSortierung} />
        }
      />
      {beschluesse.isPending && <Loader m="md" aria-label="Beschlüsse werden geladen" />}
      {beschluesse.isError && (
        <Alert color="red">Die Beschlüsse konnten nicht geladen werden.</Alert>
      )}
      {beschluesse.data && sortiert.length === 0 && (
        <Text c="dimmed">Keine Beschlüsse gefunden.</Text>
      )}
      <KartenOderTabelle
        zeilen={sortiert}
        zeilenKey={(b) => `${b.protokollId}:${b.bausteinId}`}
        kartenAlsStapel
        minWidth={600}
        karte={(b) => (
          <Paper
            withBorder
            p="md"
            role="button"
            tabIndex={0}
            style={{ cursor: 'pointer' }}
            onClick={() => oeffnen(b)}
            onKeyDown={aufTaste(() => oeffnen(b))}
            data-testid="beschluss-karte"
          >
            <Stack gap={6} align="flex-start">
              <Text size="sm" c="dimmed">
                {datumAnzeigen(b.sitzungDatum)}
              </Text>
              <Text fw={600} component="div" style={{ overflowWrap: 'anywhere' }}>
                <BeschlussAnzeige b={b} />
              </Text>
              <EntscheidungBadge b={b} />
            </Stack>
          </Paper>
        )}
        kopf={
          <Table.Tr>
            <SortierKopf spalte="datum" sortierung={sortierung} onUmschalten={umschalten}>
              Datum
            </SortierKopf>
            <SortierKopf spalte="beschluss" sortierung={sortierung} onUmschalten={umschalten}>
              Beschluss
            </SortierKopf>
            <SortierKopf spalte="entscheidung" sortierung={sortierung} onUmschalten={umschalten}>
              Entscheidung
            </SortierKopf>
          </Table.Tr>
        }
        zeile={(b) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            tabIndex={0}
            onClick={() => oeffnen(b)}
            onKeyDown={aufTaste(() => oeffnen(b))}
            data-testid="beschluss-zeile"
          >
            <Table.Td style={{ whiteSpace: 'nowrap' }}>{datumAnzeigen(b.sitzungDatum)}</Table.Td>
            <Table.Td fw={600} style={{ overflowWrap: 'anywhere' }}>
              <BeschlussAnzeige b={b} />
            </Table.Td>
            <Table.Td>
              <EntscheidungBadge b={b} />
            </Table.Td>
          </Table.Tr>
        )}
      />
      <BausteinDrawer titel="Beschluss" />
    </Stack>
  );
}
