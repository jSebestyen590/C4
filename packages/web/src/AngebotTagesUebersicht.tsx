import { Badge, Group, Paper, Stack, Text, Title } from '@mantine/core';
import {
  formatEuro,
  heuteBerlin,
  marktVon,
  tagesUebersicht,
  wirksamerPreis,
  type VergleichDto,
} from '@c4/shared';
import { formatTagKurz } from './datum';
import { AppBadge } from './AngebotAnzeige';
import { gebindePreisText } from './angeboteDaten';

/** Merkliste by day: per day the Waren with the offers valid that day, per market the cheapest. */
export function AngebotTagesUebersicht({ vergleiche }: Readonly<{ vergleiche: VergleichDto[] }>) {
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
          {t.waren.map((w) => (
            <Paper key={w.wareId} withBorder p="sm">
              <Stack gap={4}>
                <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                  {w.name}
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
