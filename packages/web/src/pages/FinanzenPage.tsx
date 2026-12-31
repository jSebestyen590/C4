import { Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';
import { centAnzeigen, heuteBerlin } from '@c4/shared';
import { useAuth } from '../auth';
import { sichtbareGruppen, type FinanzEintrag } from '../finanzenGruppen';
import { useRechnungen } from '../finanzenDaten';
import { ZuErledigen } from '../ZuErledigen';

function Kachel({ eintrag, text }: Readonly<{ eintrag: FinanzEintrag; text: string }>) {
  const Icon = eintrag.icon;
  return (
    <Paper
      withBorder
      p="md"
      component={Link}
      to={eintrag.to}
      style={{ color: 'inherit', textDecoration: 'none' }}
    >
      <Stack gap={4}>
        <Icon size={28} />
        <Text fw={600}>{eintrag.titel}</Text>
        <Text size="sm" c="dimmed">
          {text}
        </Text>
      </Stack>
    </Paper>
  );
}

/** Entry page of the Finanzen area: what is to do, then the sub pages the user may open, in groups. */
export function FinanzenPage() {
  const { can } = useAuth();
  // The key figures count all Rechnungen; the year filter only keeps the list short.
  const rechnungen = useRechnungen(
    { jahr: heuteBerlin().slice(0, 4) },
    { eigeneFehlermeldung: true },
  ).data;
  const rechnungenText = (standard: string) =>
    rechnungen
      ? `Offen: ${centAnzeigen(rechnungen.offeneSummeCent)}${
          rechnungen.ueberfaelligAnzahl > 0 ? `, ${rechnungen.ueberfaelligAnzahl} überfällig` : ''
        }. ${standard}`
      : standard;
  return (
    <Stack>
      <Title order={2}>Finanzen</Title>
      <ZuErledigen />
      {sichtbareGruppen(can).map((g) => (
        <Stack key={g.label} gap="xs">
          <Title order={3}>{g.label}</Title>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
            {g.eintraege.map((e) => (
              <Kachel
                key={e.to}
                eintrag={e}
                text={e.to === '/finanzen/rechnungen' ? rechnungenText(e.text) : e.text}
              />
            ))}
          </SimpleGrid>
        </Stack>
      ))}
    </Stack>
  );
}
