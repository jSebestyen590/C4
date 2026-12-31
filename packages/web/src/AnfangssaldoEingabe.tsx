import { SegmentedControl, Stack } from '@mantine/core';
import { useState } from 'react';
import { BUCH_ANFANGSSALDO_MAX } from '@c4/shared';
import { BetragFeld } from './BetragFeld';
import { betragLesen } from './betragEingabe';
import { HILFE } from './finanzenHilfe';
import { FeldLabel } from './InfoHinweis';

/**
 * Opening balance of a Buch page: the direction is a separate choice, so the sign cannot be
 * mistyped. `onWert` gets signed cent (debt negative, null = none); `gueltig` is false while the
 * typed text is not a usable amount.
 */
export function AnfangssaldoEingabe({
  onWert,
  label,
}: Readonly<{ onWert: (cent: number | null, gueltig: boolean) => void; label: string }>) {
  const [schulden, setSchulden] = useState(true);
  const [text, setText] = useState('');
  const { cent: betrag } = betragLesen(text, false);
  const zuHoch = betrag !== null && betrag > BUCH_ANFANGSSALDO_MAX;

  const melden = (s: boolean, t: string) => {
    const { cent } = betragLesen(t, false);
    const gueltig = cent === null ? t.trim() === '' : cent <= BUCH_ANFANGSSALDO_MAX;
    onWert(gueltig && cent ? (s ? -cent : cent) : null, gueltig);
  };

  return (
    <Stack gap="xs">
      <BetragFeld
        size="md"
        label={<FeldLabel text={label} hilfe={HILFE.buch.anfangssaldo} />}
        value={betrag}
        error={zuHoch ? 'Der Betrag ist zu hoch.' : undefined}
        // The field reports only usable amounts; the raw text also tells an unreadable one apart.
        onInput={(e) => {
          setText(e.currentTarget.value);
          melden(schulden, e.currentTarget.value);
        }}
        onWert={() => undefined}
      />
      <SegmentedControl
        fullWidth
        aria-label="Schulden oder Guthaben"
        size="md"
        value={schulden ? 'schulden' : 'guthaben'}
        onChange={(v) => {
          setSchulden(v === 'schulden');
          melden(v === 'schulden', text);
        }}
        data={[
          { value: 'schulden', label: 'Schulden' },
          { value: 'guthaben', label: 'Guthaben' },
        ]}
      />
    </Stack>
  );
}
