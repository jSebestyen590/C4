import { LineChart } from '@mantine/charts';
import { Paper, Stack, Text, Title } from '@mantine/core';
import { centAnzeigen, type KontingentDetailDto } from '@c4/shared';
import { formatDatum, formatDatumZeit, formatZeit } from './datum';
import { achsenZeiten, kontingentVerlauf } from './kontingentVerlauf';

const aenderungAnzeigen = (cent: number) =>
  `${cent < 0 ? '−' : '+'}${centAnzeigen(Math.abs(cent))}`;

/** Rest (Vorauszahlung) or Summe over time as a small step chart; nothing below two changes. */
export function KontingentVerlaufDiagramm({ k }: Readonly<{ k: KontingentDetailDto }>) {
  const punkte = kontingentVerlauf(k.art, k.eintraege, k.abschluesse);
  const erster = punkte[0];
  const letzter = punkte[punkte.length - 1];
  if (!erster || !letzter || punkte.length < 2) return null;

  const name = k.art === 'vorauszahlung' ? 'Rest' : 'Summe';
  const einTag = formatDatum(erster.x) === formatDatum(letzter.x);
  const zeitText = (v: number) => (einTag ? formatZeit(v) : formatDatum(v, 'jahrKurz'));

  return (
    <Stack gap="xs">
      <Title order={3}>{name} über die Zeit</Title>
      <div
        role="img"
        aria-label={`${name} über die Zeit: ${punkte.length} Änderungen, zuletzt ${centAnzeigen(letzter.cent)}`}
      >
        <LineChart
          h={180}
          data={punkte}
          dataKey="x"
          curveType="stepAfter"
          strokeWidth={2}
          textColor="var(--mantine-color-text)"
          series={[{ name: 'cent', label: name, color: 'indigo.6' }]}
          yAxisProps={{ width: 72, domain: [0, 'auto'], tickFormatter: centAnzeigen }}
          xAxisProps={{
            type: 'number',
            scale: 'time',
            domain: ['dataMin', 'dataMax'],
            ticks: achsenZeiten(erster.x, letzter.x, zeitText),
            minTickGap: 40,
            tickFormatter: zeitText,
          }}
          tooltipProps={{
            content: ({ payload }) => {
              const p = payload?.[0]?.payload as (typeof punkte)[number] | undefined;
              if (!p) return null;
              return (
                <Paper withBorder shadow="sm" p="xs">
                  <Text fw={600} size="sm">
                    {formatDatumZeit(p.x, 'jahrKurz')}
                  </Text>
                  <Text size="sm">
                    {name}: {centAnzeigen(p.cent)}
                  </Text>
                  <Text size="sm">Änderung: {aenderungAnzeigen(p.aenderungCent)}</Text>
                </Paper>
              );
            },
          }}
        />
      </div>
    </Stack>
  );
}
