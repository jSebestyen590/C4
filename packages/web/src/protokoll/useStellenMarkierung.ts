import { useEffect, useRef, type RefObject } from 'react';
import { textHervorheben } from '../textHervorheben';
import { startStelleInBaustein } from './sucheLogik';

/**
 * Reports the marked positions of a document: all ranges, the index of the current one and a function
 * that names the place of a range (for the header line). `behalten` = the document was rendered again
 * (e.g. members arrived), so the caller keeps the current index if it still exists.
 */
export type StellenMelden = (
  ranges: Range[],
  start: number,
  ortFuer?: (range: Range) => string | undefined,
  behalten?: boolean,
) => void;

const NACHRENDERN_MS = 150;

/**
 * Marks the search terms in the document inside `host` (CSS Custom Highlight API) and reports the
 * positions. The effect depends only on stable values (terms, Baustein id): the callbacks are read
 * from refs, so a re-render of the parent neither marks again nor clears the positions. Later
 * changes of the DOM (members, categories, images arrive) are caught by a debounced MutationObserver;
 * marking itself does not touch the DOM, so this does not loop. The positions are cleared only when
 * the inputs change or the component unmounts.
 */
export function useStellenMarkierung(
  host: RefObject<HTMLElement | null>,
  {
    begriffe,
    knotenId,
    ort: fundort,
    onStellen,
    ortBauen,
  }: Readonly<{
    begriffe: readonly string[];
    knotenId?: string;
    /** `ort` of the Fundstelle (section or "Kopf"), used when there is no `knotenId`. */
    ort?: string;
    onStellen: StellenMelden;
    /** Called after each marking; returns the function that names the place of a range. */
    ortBauen?: () => ((range: Range) => string | undefined) | undefined;
  }>,
): void {
  const melden = useRef(onStellen);
  const ort = useRef(ortBauen);
  // Before the marking effect below (effects run in order), so it always sees the latest callbacks.
  useEffect(() => {
    melden.current = onStellen;
    ort.current = ortBauen;
  });
  const schluessel = begriffe.join('\u0000');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let aufraeumen = () => {};
    const markieren = (neu: boolean) => {
      aufraeumen();
      const markiert = textHervorheben(el, schluessel ? schluessel.split('\u0000') : []);
      aufraeumen = markiert.aufraeumen;
      const anker = knotenId ? el.querySelector(`[data-id="${CSS.escape(knotenId)}"]`) : null;
      // The first hit inside the chosen Baustein is the current one (else the first of the document).
      const start = startStelleInBaustein(markiert.ranges, knotenId, el, fundort);
      melden.current(markiert.ranges, start, ort.current?.(), neu);
      if (!neu && markiert.ranges.length === 0) {
        (anker ?? el).scrollIntoView({ block: 'start' });
      }
    };
    // After the first render of the document.
    const erst = setTimeout(() => markieren(false), 50);
    let nachrendern: ReturnType<typeof setTimeout> | undefined;
    const beobachter = new MutationObserver(() => {
      clearTimeout(nachrendern);
      nachrendern = setTimeout(() => markieren(true), NACHRENDERN_MS);
    });
    beobachter.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      clearTimeout(erst);
      clearTimeout(nachrendern);
      beobachter.disconnect();
      aufraeumen();
      melden.current([], 0);
    };
  }, [host, schluessel, knotenId, fundort]);
}
