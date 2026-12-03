import { Checkbox, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { ZahlFeld } from './ZahlFeld';

/**
 * Invitation proposal of a Schulung: months until expiry and the EM option. Used by the event form (Termin
 * of a Schulung) and the poll form (scheduling poll for a Schulung); the proposal itself comes from
 * `useEinladungsvorschlag`.
 */
export function SchulungEinladungFelder({
  gueltigkeitMonate,
  monate,
  em,
  onMonate,
  onEm,
  bezug,
  children,
  ueberschreibHinweis,
}: Readonly<{
  gueltigkeitMonate: number;
  monate: number;
  em: boolean;
  onMonate: (n: number) => void;
  onEm: (b: boolean) => void;
  /** What the reference date is, e.g. "der Tag des Termins". */
  bezug: string;
  /** Intro text above the fields. */
  children?: ReactNode;
  /** Shown below the fields: manual changes to the invited people are overwritten. */
  ueberschreibHinweis?: string;
}>) {
  return (
    <Stack gap="xs">
      <Title order={4}>Schulung</Title>
      {children}
      <ZahlFeld
        label="Einladen, wenn die Gültigkeit innerhalb von … Monaten abläuft"
        description={`Eingeladen wird, wer noch keine gültige Schulung hat oder wessen Gültigkeit bis dahin abläuft. Bezugsdatum ist ${bezug} (0 = nur ohne gültige Schulung).`}
        min={0}
        max={gueltigkeitMonate}
        allowDecimal={false}
        value={monate}
        onChange={(v) => {
          const n = typeof v === 'number' ? v : Number.parseInt(v, 10);
          if (Number.isFinite(n)) onMonate(Math.max(0, Math.min(gueltigkeitMonate, n)));
        }}
      />
      <Checkbox
        size="md"
        label="Auch EMs mit ablaufender Schulung einladen"
        description="EMs ohne bisherige Schulung werden nicht eingeladen."
        checked={em}
        onChange={(e) => onEm(e.currentTarget.checked)}
      />
      {ueberschreibHinweis && (
        <Text size="sm" c="dimmed">
          {ueberschreibHinweis}
        </Text>
      )}
    </Stack>
  );
}
