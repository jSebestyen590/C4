import { Paper, Text } from '@mantine/core';
import type { ReactNode } from 'react';

/** Small card with a label, one big value and an optional second line (key figures of an overview). */
export function KennzahlKachel({
  label,
  wert,
  zusatz,
}: Readonly<{ label: string; wert: ReactNode; zusatz?: ReactNode }>) {
  return (
    <Paper withBorder p="sm" h="100%">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      {/* div: `wert`/`zusatz` may be block content (e.g. two lines), which a <p> must not contain. */}
      <Text component="div" fw={700} fz="lg" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {wert}
      </Text>
      {zusatz && (
        <Text component="div" size="xs" c="dimmed">
          {zusatz}
        </Text>
      )}
    </Paper>
  );
}

/** "12,5 Tage" / "1 Tag"; a dash without a value. */
export const tageAnzeige = (tage: number | null | undefined): string =>
  tage === null || tage === undefined
    ? '–'
    : `${tage.toLocaleString('de-DE', { maximumFractionDigits: 1 })} ${tage === 1 ? 'Tag' : 'Tage'}`;
