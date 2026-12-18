import { Badge, Group, Paper, Stack, Table, Text, Title } from '@mantine/core';
import {
  formatEuro,
  heuteBerlin,
  marktVon,
  tagesUebersicht,
  wirksamerPreis,
  type AngebotDto,
  type AngebotGebindePreis,
  type StandardGebinde,
  type VergleichDto,
} from '@c4/shared';
import { formatTagKurz } from './datum';
import { AppBadge, useKlickZu, wareDetailLink, WareName } from './AngebotAnzeige';
import { AKTIVE_MAERKTE, gebindePreisText, gebindeRechnungText } from './angeboteDaten';

/** Small calculation of a scaled Gebindepreis (`6 × 3,99 € = 23,94 €`), wraps below the price. */
function rechnung(
  m: { angebot: AngebotDto; gebindePreis: AngebotGebindePreis | null },
  g: StandardGebinde | null,
) {
  const text = m.gebindePreis && g ? gebindeRechnungText(m.angebot, m.gebindePreis, g) : null;
  return (
    text && (
      <Text size="xs" c="dimmed" w="100%">
        {text}
      </Text>
    )
  );
}

/**
 * Merkliste by day: per day the Waren with the offers valid that day, per market the cheapest. With
 * `darfVerwalten` a card/row opens the Ware's Angebote detail page.
 */
export function AngebotTagesUebersicht({
  vergleiche,
  darfVerwalten,
}: Readonly<{ vergleiche: VergleichDto[]; darfVerwalten: boolean }>) {
  const klickZu = useKlickZu();
  const heute = heuteBerlin();
  const tage = tagesUebersicht(vergleiche, heute);
  if (tage.length === 0)
    return <Text c="dimmed">In den nächsten Tagen gibt es keine Angebote.</Text>;
  return (
    <Stack gap="md">
      {tage.map((t) => (
        <Stack key={t.tag} gap="xs">
          <Title order={4}>
            {t.tag === heute ? `Heute, ${formatTagKurz(t.tag)}` : formatTagKurz(t.tag)}
          </Title>
          <Table.ScrollContainer minWidth={560} visibleFrom="md">
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Ware</Table.Th>
                  {AKTIVE_MAERKTE.map((m) => (
                    <Table.Th key={m.id}>{m.label}</Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {t.waren.map((w) => {
                  const guenstigster = w.maerkte.length > 1 ? w.maerkte[0]?.markt : undefined;
                  return (
                    <Table.Tr key={w.wareId} {...klickZu(wareDetailLink(w.wareId, darfVerwalten))}>
                      <Table.Td fw={600} style={{ overflowWrap: 'anywhere' }}>
                        <WareName name={w.name} to={wareDetailLink(w.wareId, darfVerwalten)} />
                      </Table.Td>
                      {AKTIVE_MAERKTE.map((mk) => {
                        const m = w.maerkte.find((x) => x.markt === mk.id);
                        return (
                          <Table.Td
                            key={mk.id}
                            style={
                              m && mk.id === guenstigster
                                ? { background: 'var(--mantine-color-green-light)' }
                                : undefined
                            }
                          >
                            {m ? (
                              <Group gap="xs" wrap="wrap">
                                <Text fw={700}>
                                  {m.gebindePreis && w.standardGebinde
                                    ? gebindePreisText(m.gebindePreis, w.standardGebinde)
                                    : formatEuro(wirksamerPreis(m.angebot))}
                                </Text>
                                {m.angebot.appPreisCent !== null && <AppBadge kurz />}
                                {m.inhaltUnbekannt && (
                                  <Badge variant="light" color="gray">
                                    Inhalt unbekannt
                                  </Badge>
                                )}
                                {rechnung(m, w.standardGebinde)}
                              </Group>
                            ) : (
                              '–'
                            )}
                          </Table.Td>
                        );
                      })}
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {t.waren.map((w) => (
            <Paper
              hiddenFrom="md"
              key={w.wareId}
              withBorder
              p="sm"
              {...klickZu(wareDetailLink(w.wareId, darfVerwalten))}
            >
              <Stack gap={4}>
                <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                  <WareName name={w.name} to={wareDetailLink(w.wareId, darfVerwalten)} />
                </Text>
                {w.maerkte.map((m) => (
                  <Group key={m.markt} gap="xs" align="center">
                    <Text size="sm">
                      {marktVon(m.markt).label}{' '}
                      <Text span fw={700}>
                        {m.gebindePreis && w.standardGebinde
                          ? gebindePreisText(m.gebindePreis, w.standardGebinde)
                          : formatEuro(wirksamerPreis(m.angebot))}
                      </Text>
                    </Text>
                    {m.angebot.appPreisCent !== null && <AppBadge kurz />}
                    {m.inhaltUnbekannt && (
                      <Badge variant="light" color="gray">
                        Inhalt unbekannt
                      </Badge>
                    )}
                    {rechnung(m, w.standardGebinde)}
                  </Group>
                ))}
              </Stack>
            </Paper>
          ))}
        </Stack>
      ))}
    </Stack>
  );
}
