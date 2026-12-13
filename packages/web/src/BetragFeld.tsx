import { Button, SimpleGrid, Stack, TextInput, type TextInputProps } from '@mantine/core';
import { useRef, useState } from 'react';
import { centAnzeigen } from '@c4/shared';
import { betragFormatieren, betragLesen, betragRechnen } from './betragEingabe';

/**
 * Amount field for the Finanzen work pages: the amount is typed in German notation (`1,10`,
 * `1.234,56`), right-aligned with tabular digits, and formatted when the field loses focus. The
 * value is whole cent (null = empty or invalid). No -/+ buttons (see `ZahlFeld` for counts).
 * Amounts are positive; the direction (Zugang/Abgang) is a separate choice.
 */
export function BetragFeld({
  value,
  onWert,
  error,
  onBlur,
  negativ = false,
  rechnen = false,
  formel = null,
  ergebnisAnzeigen = false,
  rechenTasten = false,
  ...rest
}: Readonly<
  Omit<TextInputProps, 'value' | 'onChange' | 'type' | 'inputMode' | 'rightSection' | 'styles'> & {
    value: number | null;
    /** `exaktCent` is the unrounded result of a calculation (only with `rechnen`), else the same as `cent`. */
    onWert: (cent: number | null, exaktCent?: number | null, formel?: string | null) => void;
    /** Negative amounts may be typed (corrections, refunds). */
    negativ?: boolean;
    /** The text may be a calculation with `+ - * /` and parentheses, e.g. `(7,99 + 4,50)/12`. */
    rechnen?: boolean;
    /** With `rechnen`: the typed calculation, shown instead of the result (also after leaving the field). */
    formel?: string | null;
    /** With `rechnen`: shows the result of a calculation as `= 4,50 €` under the field. */
    ergebnisAnzeigen?: boolean;
    /** With `rechnen`: a row of + − × ÷ buttons under the field (the iPhone number keyboard has no operators). */
    rechenTasten?: boolean;
  }
>) {
  const [text, setText] = useState(formel ?? (value === null ? '' : betragFormatieren(value)));
  const [beruehrt, setBeruehrt] = useState(false);
  const [fokus, setFokus] = useState(false);
  const eingabe = useRef<HTMLInputElement>(null);
  const lesen = (t: string) => (rechnen ? betragRechnen(t, negativ) : betragLesen(t, negativ));
  // (`betragRechnen` of a plain amount returns the same cent as `betragLesen`.)
  const gelesen = lesen(text);

  // Follow outside changes (form reset, prefill) but never overwrite what is being typed.
  const [vorher, setVorher] = useState(value);
  if (value !== vorher) {
    setVorher(value);
    // Never rewrite the text while the user types in it (a half typed "-30," has no value yet).
    if (!fokus && gelesen.cent !== value)
      setText(formel ?? (value === null ? '' : betragFormatieren(value)));
  }

  const aendern = (neu: string) => {
    setText(neu);
    const l = lesen(neu);
    const rechnung = 'rechnung' in l && l.rechnung === true;
    onWert(
      l.cent,
      'exaktCent' in l ? (l.exaktCent as number | null) : l.cent,
      rechnung ? neu.trim() : null,
    );
  };

  /** Inserts an operator at the cursor, keeping focus (and the keyboard) in the field. */
  const zeichenEinfuegen = (z: string) => {
    const el = eingabe.current;
    if (!el) return;
    const von = el.selectionStart ?? text.length;
    const bis = el.selectionEnd ?? von;
    aendern(text.slice(0, von) + z + text.slice(bis));
    el.focus();
    const pos = von + z.length;
    requestAnimationFrame(() => el.setSelectionRange(pos, pos));
  };

  const feld = (
    <TextInput
      {...rest}
      ref={eingabe}
      style={rechenTasten && rechnen ? undefined : rest.style}
      className={rechenTasten && rechnen ? undefined : rest.className}
      value={text}
      inputMode="decimal"
      autoComplete="off"
      placeholder={rest.placeholder ?? '0,00'}
      rightSection={
        <span aria-hidden style={{ opacity: 0.6 }}>
          €
        </span>
      }
      rightSectionPointerEvents="none"
      description={
        rest.description ??
        (ergebnisAnzeigen &&
        rechnen &&
        'rechnung' in gelesen &&
        gelesen.rechnung &&
        gelesen.cent !== null
          ? `= ${centAnzeigen(gelesen.cent)}`
          : // Reserve the line so the field and buttons below don't jump when the result appears.
            ergebnisAnzeigen && rechnen
            ? ' '
            : undefined)
      }
      error={(beruehrt && gelesen.fehler) || error}
      onChange={(e) => aendern(e.currentTarget.value)}
      onFocus={(e) => {
        setFokus(true);
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFokus(false);
        setBeruehrt(true);
        const l = lesen(e.currentTarget.value);
        // A calculation stays as typed (so it can be corrected); a plain amount is reformatted.
        const rechnung = 'rechnung' in l && l.rechnung === true;
        if (l.cent !== null && !rechnung) setText(betragFormatieren(l.cent));
        onBlur?.(e);
      }}
      styles={{
        input: {
          textAlign: 'right',
          fontVariantNumeric: 'tabular-nums',
          fontSize: 'max(16px, 1rem)',
        },
      }}
    />
  );

  if (!rechenTasten || !rechnen) return feld;
  return (
    <Stack gap="xs" style={{ ...rest.style, minWidth: 0 }} className={rest.className}>
      {feld}
      <SimpleGrid cols={4} spacing="xs">
        {RECHENZEICHEN.map(([zeichen, name]) => (
          <Button
            key={zeichen}
            type="button"
            variant="default"
            size="md"
            fz="lg"
            px={0}
            aria-label={name}
            // Keep the focus in the field so the keyboard stays open.
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => zeichenEinfuegen(zeichen)}
          >
            {zeichen}
          </Button>
        ))}
      </SimpleGrid>
    </Stack>
  );
}

const RECHENZEICHEN = [
  ['+', 'Plus'],
  ['−', 'Minus'],
  ['×', 'Mal'],
  ['÷', 'Geteilt'],
] as const;
