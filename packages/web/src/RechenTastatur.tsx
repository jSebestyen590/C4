import { Button, Portal } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { vibrieren } from './haptik';
import classes from './RechenTastatur.module.css';

/** Inserts `z` at the selection (replacing it); returns the new text and cursor position. */
export function zeichenEinfuegen(text: string, von: number, bis: number, z: string) {
  const a = Math.min(von, bis);
  const b = Math.max(von, bis);
  return { text: text.slice(0, a) + z + text.slice(b), pos: a + z.length };
}

/** Deletes the selection, or the character left of the cursor if nothing is selected. */
export function zeichenLoeschen(text: string, von: number, bis: number) {
  const a = Math.min(von, bis);
  const b = Math.max(von, bis);
  if (a !== b) return { text: text.slice(0, a) + text.slice(b), pos: a };
  if (a === 0) return { text, pos: 0 };
  return { text: text.slice(0, a - 1) + text.slice(a), pos: a - 1 };
}

const TASTEN: ReadonlyArray<readonly [string, string, 'zeichen' | 'op' | 'loeschen']> = [
  ['(', 'Klammer auf', 'op'],
  [')', 'Klammer zu', 'op'],
  ['⌫', 'Löschen', 'loeschen'],
  ['÷', 'Geteilt', 'op'],
  ['7', '7', 'zeichen'],
  ['8', '8', 'zeichen'],
  ['9', '9', 'zeichen'],
  ['×', 'Mal', 'op'],
  ['4', '4', 'zeichen'],
  ['5', '5', 'zeichen'],
  ['6', '6', 'zeichen'],
  ['−', 'Minus', 'op'],
  ['1', '1', 'zeichen'],
  ['2', '2', 'zeichen'],
  ['3', '3', 'zeichen'],
  ['+', 'Plus', 'op'],
  [',', 'Komma', 'zeichen'],
  ['0', '0', 'zeichen'],
];

const LANG_MS = 500;

// Body padding before the keypad opened, and the pending (delayed) restore. Module-wide so that a quick
// reopen neither takes the keypad padding as "original" nor lets the old restore cut it off.
let ursprung: string | null = null;
let rueckbau: (() => void) | null = null;

/**
 * Calculator keypad for `BetragFeld` with `rechnen` on touch devices (native phone keypads have no
 * operators). Fixed at the bottom, gives the page bottom padding of its own height while open and
 * scrolls the field into view. Tapping outside the field and the keypad calls `onFertig`.
 */
export function RechenTastatur({
  eingabe,
  onZeichen,
  onLoeschen,
  onAllesLoeschen,
  onFertig,
}: Readonly<{
  eingabe: React.RefObject<HTMLInputElement | null>;
  onZeichen: (z: string) => void;
  onLoeschen: () => void;
  onAllesLoeschen: () => void;
  onFertig: () => void;
}>) {
  // State, not a ref: the Portal mounts its children after this component, so the effect must re-run then.
  const [leiste, setLeiste] = useState<HTMLDivElement | null>(null);
  const langGedrueckt = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fertigRef = useRef(onFertig);
  useEffect(() => {
    fertigRef.current = onFertig;
  });

  // Room at the bottom of the page and keep the field visible above the keypad.
  useEffect(() => {
    const el = leiste;
    if (!el) return;
    rueckbau?.(); // abort a restore still pending from a keypad that just closed
    ursprung ??= document.body.style.paddingBottom;
    let zeigerUnten = false;
    const runter = () => {
      zeigerUnten = true;
    };
    document.addEventListener('pointerdown', runter, true);
    const ruhig = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const anpassen = () => {
      const hoehe = el.getBoundingClientRect().height;
      document.body.style.paddingBottom = `${hoehe}px`;
      const feld = eingabe.current;
      if (!feld) return;
      // A caller may widen the visible area (e.g. field plus its submit button) with `data-rechentastatur-ziel`.
      const ziel =
        feld.closest('[data-rechentastatur-ziel]') ??
        feld.closest('.mantine-InputWrapper-root') ??
        feld;
      const rahmen = ziel.getBoundingClientRect();
      // End position: the keypad is still sliding in, its current top is not final (fixed at the bottom).
      const kante = window.innerHeight - hoehe;
      const zuTief = rahmen.bottom + 8 - kante;
      if (zuTief > 0) window.scrollBy({ top: zuTief, behavior: ruhig ? 'auto' : 'smooth' });
    };
    anpassen();
    const beobachter = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(anpassen);
    beobachter?.observe(el);
    // Mobile browsers scroll a focused field into view themselves, after our check (iOS moves it towards the
    // middle, the button below then ends up under the keypad). Check again once scrolling has settled, but only
    // shortly after opening, so the user can scroll freely afterwards.
    let ruhe: ReturnType<typeof setTimeout> | undefined;
    const gescrollt = () => {
      clearTimeout(ruhe);
      ruhe = setTimeout(anpassen, 150);
    };
    window.addEventListener('scroll', gescrollt, { passive: true });
    window.visualViewport?.addEventListener('scroll', gescrollt);
    const nachpruefenEnde = setTimeout(() => {
      window.removeEventListener('scroll', gescrollt);
      window.visualViewport?.removeEventListener('scroll', gescrollt);
    }, 1000);
    return () => {
      beobachter?.disconnect();
      clearTimeout(ruhe);
      clearTimeout(nachpruefenEnde);
      window.removeEventListener('scroll', gescrollt);
      window.visualViewport?.removeEventListener('scroll', gescrollt);
      document.removeEventListener('pointerdown', runter, true);
      const zuruecksetzen = () => {
        document.body.style.paddingBottom = ursprung ?? '';
        ursprung = null;
        rueckbau = null;
      };
      if (!zeigerUnten) return zuruecksetzen();
      // The tap that closes the keypad is still running: shrinking the page now would clamp the scroll
      // position, the content jumps and the click misses its button. Restore after the click.
      const ende = () => {
        clearTimeout(frist);
        document.removeEventListener('click', ende, true);
        document.removeEventListener('pointercancel', ende, true);
        zuruecksetzen();
      };
      const frist = setTimeout(ende, 600);
      document.addEventListener('click', ende, true);
      document.addEventListener('pointercancel', ende, true);
      rueckbau = () => {
        clearTimeout(frist);
        document.removeEventListener('click', ende, true);
        document.removeEventListener('pointercancel', ende, true);
        rueckbau = null;
      };
    };
  }, [eingabe, leiste]);

  // Tap outside field and keypad ends the input.
  useEffect(() => {
    const aussen = (e: PointerEvent) => {
      const ziel = e.target as Node | null;
      if (ziel && (leiste?.contains(ziel) || eingabe.current?.contains(ziel))) return;
      fertigRef.current();
    };
    document.addEventListener('pointerdown', aussen);
    return () => document.removeEventListener('pointerdown', aussen);
  }, [eingabe, leiste]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const halten = (e: React.SyntheticEvent) => e.preventDefault(); // keep the focus in the field

  return (
    <Portal>
      <div ref={setLeiste} className={classes.leiste} data-rechentastatur>
        <div className={classes.raster}>
          {TASTEN.map(([zeichen, name, art]) => (
            <Button
              key={zeichen}
              type="button"
              size="md"
              h={52}
              fz={22}
              px={0}
              variant={art === 'zeichen' ? 'default' : 'light'}
              aria-label={name}
              onPointerDown={(e) => {
                halten(e);
                if (art !== 'loeschen') return;
                langGedrueckt.current = false;
                timer.current = setTimeout(() => {
                  langGedrueckt.current = true;
                  vibrieren(30);
                  onAllesLoeschen();
                }, LANG_MS);
              }}
              onPointerUp={() => timer.current && clearTimeout(timer.current)}
              onPointerLeave={() => timer.current && clearTimeout(timer.current)}
              onPointerCancel={() => timer.current && clearTimeout(timer.current)}
              onMouseDown={halten}
              onClick={() => {
                if (art !== 'loeschen') return onZeichen(zeichen);
                if (langGedrueckt.current) langGedrueckt.current = false;
                else onLoeschen();
              }}
            >
              {zeichen}
            </Button>
          ))}
          <Button
            type="button"
            size="md"
            h={52}
            fz="lg"
            className={classes.fertig}
            onPointerDown={halten}
            onMouseDown={halten}
            onClick={onFertig}
          >
            Fertig
          </Button>
        </div>
      </div>
    </Portal>
  );
}
