import { TagsInput, type TagsInputProps } from '@mantine/core';
import { useState } from 'react';
import { adressenNormalisieren, adressenUebernehmen } from './rechnungVersandLogik';

const TRENNER = [',', ';', ' '];

type Eigenschaften = Omit<
  TagsInputProps,
  'value' | 'onChange' | 'searchValue' | 'onSearchChange' | 'splitChars' | 'error'
> & {
  value: string[];
  onChange: (adressen: string[]) => void;
  /** Error text for the list; gets the text still being typed. */
  fehler: (suche: string) => string | null | undefined;
  /** Reports the text that is typed but not an entry yet. */
  onRest?: (text: string) => void;
};

/**
 * E-mail address list (To, CC): a separator (comma, semicolon, whitespace, line break) or Enter turns the typed or
 * pasted text into entries at once. Mantine checks `splitChars` only on keydown and paste, which phone keyboards
 * often don't report (key "Unidentified"), so the text is also split on every input event.
 */
export function AdressenFeld({
  value,
  onChange,
  fehler,
  onKeyDown,
  onRest,
  ...rest
}: Readonly<Eigenschaften>) {
  const [suche, setSucheText] = useState('');
  const setSuche = (text: string) => {
    setSucheText(text);
    onRest?.(text);
  };

  return (
    <TagsInput
      {...rest}
      value={value}
      onChange={(w) => onChange(adressenNormalisieren(w))}
      searchValue={suche}
      onSearchChange={(text) => {
        const { adressen, rest: ueberrest } = adressenUebernehmen(value, text);
        // Mantine adds a tag (onChange) and then clears the search (onSearchChange('')): only set the list when this
        // text held a separator, otherwise the stale `value` here would overwrite the tag just added.
        if (adressen !== value) onChange(adressen);
        setSuche(ueberrest);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        // Enter from a keyboard that reports no usable `key` (Mantine only knows `key === 'Enter'`).
        if (e.key === 'Enter' || e.nativeEvent.keyCode !== 13) return;
        e.preventDefault();
        onChange(adressenUebernehmen(value, `${e.currentTarget.value} `).adressen);
        setSuche('');
      }}
      splitChars={TRENNER}
      acceptValueOnBlur
      inputMode="email"
      error={fehler(suche) ?? undefined}
    />
  );
}
