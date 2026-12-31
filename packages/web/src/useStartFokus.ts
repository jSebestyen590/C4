import { useEffect, useRef } from 'react';

/** Mouse and keyboard on a wide screen: only there a field is focused on load (no phone keyboard). */
export const amDesktop = () => window.matchMedia('(pointer: fine) and (min-width: 48em)').matches;

/** The first `data-nav` field of the form that has no value yet. */
export const erstesLeeres = (form: HTMLElement | null) =>
  [...(form?.querySelectorAll<HTMLInputElement>('input[data-nav]') ?? [])].find((f) => !f.value);

/**
 * Focuses `ziel` once, as soon as the form is there (`bereit`), on the desktop only. Later renders
 * and refetches never move the focus again.
 */
export function useStartFokus(bereit: boolean, ziel: () => HTMLElement | null | undefined) {
  const erledigt = useRef(false);
  useEffect(() => {
    if (!bereit || erledigt.current) return;
    erledigt.current = true;
    if (amDesktop()) ziel()?.focus();
  });
}
