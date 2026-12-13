import { Alert, Anchor, Checkbox, Group, Loader, Stack, Text } from '@mantine/core';
import { Link } from 'react-router-dom';
import { centAnzeigen, type KontingentBetragDto, type KontingentTasteDto } from '@c4/shared';

const schluessel = (t: KontingentTasteDto): string => `${t.bezeichnung ?? ''}|${t.betragCent}`;

/** Selection in display order: the list's order first, buttons no longer in the list at the end. */
export function auswahlSortiert(
  pool: readonly KontingentTasteDto[],
  alt: readonly KontingentTasteDto[],
  gewaehlt: ReadonlySet<string>,
): KontingentTasteDto[] {
  const imPool = new Set(pool.map(schluessel));
  const veraltet = alt.filter((t) => !imPool.has(schluessel(t)));
  return [...pool, ...veraltet]
    .filter((t) => gewaehlt.has(schluessel(t)))
    .map((t) => ({ bezeichnung: t.bezeichnung, betragCent: t.betragCent }));
}

/**
 * Tappable checkbox rows for choosing the amounts of a Kontingent from the Finanzen list. Buttons the
 * Kontingent already has but that left the list are shown with a note; once removed they vanish.
 */
export function BetragAuswahl({
  pool,
  laedt = false,
  value,
  onChange,
  kannVerwalten = false,
}: Readonly<{
  pool: readonly KontingentBetragDto[];
  laedt?: boolean;
  value: readonly KontingentTasteDto[];
  onChange: (tasten: KontingentTasteDto[]) => void;
  /** Whether to link to the list when it is empty. */
  kannVerwalten?: boolean;
}>) {
  if (laedt) return <Loader size="sm" />;
  const imPool = new Set(pool.map(schluessel));
  const veraltet = value.filter((t) => !imPool.has(schluessel(t)));
  if (pool.length === 0 && veraltet.length === 0) {
    return (
      <Alert color="gray">
        Die Finanzen haben noch keine Beträge hinterlegt.
        {kannVerwalten && (
          <>
            {' '}
            <Anchor component={Link} to="/finanzen/kontingente/betraege">
              Beträge hinterlegen
            </Anchor>
          </>
        )}
      </Alert>
    );
  }
  const gewaehlt = new Set(value.map(schluessel));
  const umschalten = (t: KontingentTasteDto) => {
    const neu = new Set(gewaehlt);
    if (neu.has(schluessel(t))) neu.delete(schluessel(t));
    else neu.add(schluessel(t));
    onChange(auswahlSortiert(pool, value, neu));
  };
  const zeile = (t: KontingentTasteDto, nichtMehr: boolean) => {
    const an = gewaehlt.has(schluessel(t));
    return (
      <Checkbox.Card
        key={schluessel(t)}
        checked={an}
        onClick={() => umschalten(t)}
        radius="md"
        p="sm"
        style={{ minHeight: 42, display: 'flex', alignItems: 'center' }}
      >
        <Group wrap="nowrap" gap="sm" w="100%" align="center">
          <Checkbox.Indicator />
          <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
            <Text fw={500} style={{ overflowWrap: 'anywhere' }}>
              {t.bezeichnung ?? 'Ohne Bezeichnung'}
            </Text>
            {nichtMehr && (
              <Text size="xs" c="dimmed">
                nicht mehr in den Vorgaben
              </Text>
            )}
          </Stack>
          <Text fw={700} style={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
            {centAnzeigen(t.betragCent)}
          </Text>
        </Group>
      </Checkbox.Card>
    );
  };
  return (
    <Stack gap="xs">
      {pool.map((t) => zeile(t, false))}
      {veraltet.map((t) => zeile(t, true))}
    </Stack>
  );
}
