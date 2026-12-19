import { Group, Stack, TextInput } from '@mantine/core';

export interface AdressWerte {
  strasse: string;
  plz: string;
  ort: string;
  land: string;
}

export const LEERE_ADRESSE: AdressWerte = { strasse: '', plz: '', ort: '', land: 'DE' };

/**
 * Structured postal address fields (Straße, PLZ + Ort in one row, Land as two-letter code). The
 * inputs of the row sit on the bottom of the tallest label and wrap on narrow screens. Used for the
 * club address (Rechnungs-Einstellungen) and for a Rechnungsempfänger.
 */
export function AdressFelder({
  werte,
  onAendern,
  fehler = {},
  disabled,
  autofocus,
}: Readonly<{
  werte: AdressWerte;
  onAendern: (patch: Partial<AdressWerte>) => void;
  /** Error texts by field. */
  fehler?: Partial<Record<keyof AdressWerte, string | undefined>>;
  disabled?: boolean;
  autofocus?: boolean;
}>) {
  return (
    <Stack gap="md">
      <TextInput
        label="Straße und Hausnummer"
        maxLength={120}
        value={werte.strasse}
        onChange={(e) => onAendern({ strasse: e.currentTarget.value })}
        error={fehler.strasse}
        disabled={disabled}
        {...(autofocus && { 'data-autofocus': true })}
      />
      <Group align="flex-end" gap="md" wrap="wrap">
        <TextInput
          label="PLZ"
          maxLength={10}
          w={110}
          autoComplete="postal-code"
          value={werte.plz}
          onChange={(e) => onAendern({ plz: e.currentTarget.value })}
          error={fehler.plz}
          disabled={disabled}
        />
        <TextInput
          label="Ort"
          maxLength={80}
          style={{ flex: '1 1 160px' }}
          value={werte.ort}
          onChange={(e) => onAendern({ ort: e.currentTarget.value })}
          error={fehler.ort}
          disabled={disabled}
        />
        <TextInput
          label="Land"
          description="Ländercode"
          maxLength={2}
          w={110}
          value={werte.land}
          onChange={(e) => onAendern({ land: e.currentTarget.value.toUpperCase() })}
          error={fehler.land}
          disabled={disabled}
        />
      </Group>
    </Stack>
  );
}
