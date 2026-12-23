import { Alert, Loader, Paper, Stack, Table, Text } from '@mantine/core';
import { Fragment } from 'react';
import { datumAnzeigen, type WahlListenDto } from '@c4/shared';
import { KartenOderTabelle } from '../KartenOderTabelle';
import { mitgliedName } from '../mitglied';
import { useWahlen } from '../protokollDaten';
import { SortierAuswahl, SortierKopf, useSortierungParam, type SortSpalte } from '../sortierung';
import { StatusName } from '../StatusAnzeige';
import { useTextParam } from '../urlParameter';
import { BausteinDrawer } from '../protokoll/BausteinDrawer';
import { aufTaste, BausteinListeKopf, useBausteinOeffnen } from '../protokoll/BausteinListeKopf';
import { filtereListe, wahlSuchtext } from '../protokoll/bausteinListenLogik';

type Spalte = 'datum' | 'posten';

const SPALTEN: Record<Spalte, SortSpalte<WahlListenDto>> = {
  datum: { label: 'Datum', wert: (w) => w.sitzungDatum },
  posten: { label: 'Posten', wert: (w) => w.posten },
};

/** The elected persons: bold status-colored names (no link), free-text names as plain text. */
function Gewaehlt({ w }: Readonly<{ w: WahlListenDto }>) {
  if (w.gewaehlt.length === 0) return <Text c="dimmed">Kein Ergebnis</Text>;
  return (
    <>
      {w.gewaehlt.map((g, i) => (
        <Fragment key={`${g.person?.sub ?? g.name}-${i}`}>
          {i > 0 && ', '}
          {g.person ? (
            <StatusName status={g.person.status}>{mitgliedName(g.person)}</StatusName>
          ) : (
            g.name
          )}
        </Fragment>
      ))}
    </>
  );
}

/** All elections of the closed protocols with the elected persons. */
export function WahlenPage() {
  const wahlen = useWahlen();
  const [q, setQ] = useTextParam('q', '');
  const oeffnen = useBausteinOeffnen();
  const gefiltert = filtereListe(wahlen.data ?? [], q, wahlSuchtext);
  const { sortiert, sortierung, setSortierung, umschalten } = useSortierungParam<
    WahlListenDto,
    Spalte
  >(gefiltert, SPALTEN, { key: 'datum', richtung: 'ab' });

  return (
    <Stack maw={{ base: '100%', md: 960 }}>
      <BausteinListeKopf
        titel="Wahlen"
        q={q}
        onQ={setQ}
        sortierAuswahl={
          <SortierAuswahl spalten={SPALTEN} sortierung={sortierung} onSortierung={setSortierung} />
        }
      />
      {wahlen.isPending && <Loader m="md" aria-label="Wahlen werden geladen" />}
      {wahlen.isError && <Alert color="red">Die Wahlen konnten nicht geladen werden.</Alert>}
      {wahlen.data && sortiert.length === 0 && <Text c="dimmed">Keine Wahlen gefunden.</Text>}
      <KartenOderTabelle
        zeilen={sortiert}
        zeilenKey={(w) => `${w.protokollId}:${w.bausteinId}`}
        kartenAlsStapel
        minWidth={560}
        karte={(w) => (
          <Paper
            withBorder
            p="md"
            role="button"
            tabIndex={0}
            style={{ cursor: 'pointer' }}
            onClick={() => oeffnen(w)}
            onKeyDown={aufTaste(() => oeffnen(w))}
            data-testid="wahl-karte"
          >
            <Stack gap={4}>
              <Text size="sm" c="dimmed">
                {datumAnzeigen(w.sitzungDatum)}
              </Text>
              <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                {w.posten}
              </Text>
              <Text size="sm" component="div">
                <Gewaehlt w={w} />
              </Text>
            </Stack>
          </Paper>
        )}
        kopf={
          <Table.Tr>
            <SortierKopf spalte="datum" sortierung={sortierung} onUmschalten={umschalten}>
              Datum
            </SortierKopf>
            <SortierKopf spalte="posten" sortierung={sortierung} onUmschalten={umschalten}>
              Posten
            </SortierKopf>
            <Table.Th>Gewählt</Table.Th>
          </Table.Tr>
        }
        zeile={(w) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            tabIndex={0}
            onClick={() => oeffnen(w)}
            onKeyDown={aufTaste(() => oeffnen(w))}
            data-testid="wahl-zeile"
          >
            <Table.Td style={{ whiteSpace: 'nowrap' }}>{datumAnzeigen(w.sitzungDatum)}</Table.Td>
            <Table.Td fw={600} style={{ overflowWrap: 'anywhere' }}>
              {w.posten}
            </Table.Td>
            <Table.Td>
              <Gewaehlt w={w} />
            </Table.Td>
          </Table.Tr>
        )}
      />
      <BausteinDrawer titel="Wahl" />
    </Stack>
  );
}
