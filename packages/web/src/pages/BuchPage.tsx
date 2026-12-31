import { Alert, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core';
import { centAnzeigen } from '@c4/shared';
import { BuchInhaber, BuchSaldo, useBuchMeine } from '../buchDaten';
import { BuchRangliste } from '../BuchRangliste';
import { BuchVerlauf } from '../BuchVerlauf';
import { HILFE } from '../finanzenHilfe';
import { InfoHinweis } from '../InfoHinweis';

/** The balance as a sentence; a negative balance means the member owes the Verein. */
function saldoSatz(cent: number): string {
  if (cent === 0) return 'Dein Buch ist ausgeglichen.';
  const betrag = centAnzeigen(Math.abs(cent));
  return cent < 0 ? `Du schuldest dem Verein ${betrag}.` : `Du hast ${betrag} Guthaben.`;
}

/** The caller's own Buch page with balance and Verlauf, plus the Rangliste. Mobile first. */
export function BuchPage() {
  const meine = useBuchMeine();
  return (
    <Stack maw={720}>
      <Title order={2}>Mein Buch</Title>
      {meine.isPending && <Loader m="md" aria-label="Dein Buch wird geladen" />}
      {meine.isError && <Alert color="red">Dein Buch konnte nicht geladen werden.</Alert>}
      {meine.data && meine.data.seiten.length === 0 && (
        <Paper withBorder p="md">
          <Text>
            Du hast noch keine Buchseite. Wende dich an die Finanzen, wenn du eine haben möchtest.
          </Text>
        </Paper>
      )}
      {meine.data?.seiten.map((s) => (
        <Stack key={s.id} gap="md">
          <Paper withBorder p="md" radius="md">
            <Stack gap={4}>
              <Text c="dimmed">Seite {s.nummer}</Text>
              <Group gap={2} align="center">
                <Text size="sm" c="dimmed">
                  Dein Saldo
                </Text>
                <InfoHinweis feld="Saldo" text={HILFE.buch.saldo} />
              </Group>
              <Text fz={36} lh={1.1}>
                <BuchSaldo cent={s.saldoCent} maxUeberzugCent={s.tarif?.maxUeberzugCent} />
              </Text>
              <Text>{saldoSatz(s.saldoCent)}</Text>
              <Text size="sm" c="dimmed">
                <BuchInhaber seite={s} verlinken={false} />
                {!s.tarif && ' · Noch kein Tarif hinterlegt'}
              </Text>
              {s.tarif && (
                <Group gap="md">
                  <Group gap={2}>
                    <Text size="sm" c="dimmed">
                      Strich {centAnzeigen(s.tarif.strichwertCent)}
                    </Text>
                    <InfoHinweis feld="Strich" text={HILFE.buch.strich} />
                  </Group>
                  <Group gap={2}>
                    <Text size="sm" c="dimmed">
                      Überzug bis {centAnzeigen(s.tarif.maxUeberzugCent)}
                    </Text>
                    <InfoHinweis feld="Überzug" text={HILFE.buch.ueberzug} />
                  </Group>
                </Group>
              )}
            </Stack>
          </Paper>
          <Title order={3}>Verlauf</Title>
          <BuchVerlauf eintraege={s.verlauf} />
        </Stack>
      ))}
      <BuchRangliste />
    </Stack>
  );
}
