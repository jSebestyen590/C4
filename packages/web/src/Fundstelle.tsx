import { Mark, Stack, Text } from '@mantine/core';
import type { ProtokollFundstelleDto } from '@c4/shared';
import { ausschnittTeile, ortZeile } from './fundstelleLogik';

/** Text excerpt of a search hit with the matches highlighted (`Mark`), preceded by its location. */
export function Fundstelle({ fundstelle }: Readonly<{ fundstelle: ProtokollFundstelleDto }>) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed" fw={600} style={{ overflowWrap: 'anywhere' }}>
        {ortZeile(fundstelle)}
      </Text>
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {ausschnittTeile(fundstelle.ausschnitt, fundstelle.markierungen).map((t, i) =>
          t.markiert ? <Mark key={i}>{t.text}</Mark> : <span key={i}>{t.text}</span>,
        )}
      </Text>
    </Stack>
  );
}
