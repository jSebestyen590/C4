import { TextInput, type TextInputProps } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useRef, useState } from 'react';
import { centAnzeigen } from '@c4/shared';
import { betragFormatieren, betragLesen, betragRechnen } from './betragEingabe';
import { RechenTastatur, zeichenEinfuegen, zeichenLoeschen } from './RechenTastatur';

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
  ...rest
}: Readonly<
  Omit<TextInputProps, 'value' | 'onChange' | 'type' | 'inputMode' | 'rightSection' | 'styles'> & {
    value: number | null;
    /** `exaktCent` is the unrounded result of a calculation (only with `rechnen`), else the same as `cent`. */
    onWert: (cent: number | null, exaktCent?: number | null, formel?: string | null) => void;
    /** Negative amounts may be typed (corrections, refunds). */
    negativ?: boolean;
    /** The text may be a calculation with `+ - * /` and parentheses, e.g. `(7,99 + 4,50)/12`. On touch devices a calculator keypad (`RechenTastatur`) replaces the system keyboard. */
    rechnen?: boolean;
    /** With `rechnen`: the typed calculation, shown instead of the result (also after leaving the field). */
    formel?: string | null;
    /** With `rechnen`: shows the result of a calculation as `= 4,50 €` under the field. */
    ergebnisAnzeigen?: boolean;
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

  const touch = useMediaQuery('(pointer: coarse)') ?? false;
  const tastatur = rechnen && touch && !rest.disabled && !rest.readOnly;

  /** Applies an edit at the cursor, keeping the focus (and the keypad) in the field. */
  const bearbeiten = (
    f: (t: string, von: number, bis: number) => { text: string; pos: number },
  ) => {
    const el = eingabe.current;
    if (!el) return;
    const von = el.selectionStart ?? text.length;
    const bis = el.selectionEnd ?? von;
    const r = f(text, von, bis);
    aendern(r.text);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(r.pos, r.pos));
  };

  // Where the current touch started (null: not a candidate for the focus tap).
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const feld = (
    <TextInput
      {...rest}
      ref={eingabe}
      value={text}
      inputMode={tastatur ? 'none' : 'decimal'}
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
      // iOS scrolls a tapped field into view itself (even with inputMode="none"), which leaves the keypad in the
      // middle of the screen. So focus an unfocused field ourselves, without scrolling.
      onTouchStart={(e) => {
        const t = e.touches[0];
        touchStart.current =
          tastatur && t && document.activeElement !== e.currentTarget
            ? { x: t.clientX, y: t.clientY }
            : null;
        rest.onTouchStart?.(e);
      }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        touchStart.current = null;
        const t = e.changedTouches[0];
        const el = e.currentTarget;
        if (
          start &&
          t &&
          e.touches.length === 0 &&
          Math.hypot(t.clientX - start.x, t.clientY - start.y) < 10
        ) {
          e.preventDefault();
          el.focus({ preventScroll: true });
          el.setSelectionRange(el.value.length, el.value.length);
        }
        rest.onTouchEnd?.(e);
      }}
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

  return (
    <>
      {feld}
      {tastatur && fokus && (
        <RechenTastatur
          eingabe={eingabe}
          onZeichen={(z) => bearbeiten((t, von, bis) => zeichenEinfuegen(t, von, bis, z))}
          onLoeschen={() => bearbeiten(zeichenLoeschen)}
          onAllesLoeschen={() => bearbeiten(() => ({ text: '', pos: 0 }))}
          onFertig={() => eingabe.current?.blur()}
        />
      )}
    </>
  );
}
