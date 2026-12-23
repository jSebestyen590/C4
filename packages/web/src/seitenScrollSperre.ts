import { useEffect } from 'react';

const STILE = ['position', 'top', 'left', 'right', 'width', 'overflow'] as const;

let sperren = 0;
let gemerkt: { scrollY: number; stile: Record<string, string> } | null = null;

/** Locks page scrolling (reference counted): only the first lock sets, only the last release restores. */
export function seitenScrollSperren(): () => void {
  const body = document.body;
  if (sperren === 0) {
    const scrollY = window.scrollY;
    const stile: Record<string, string> = {};
    for (const s of STILE) stile[s] = body.style[s];
    gemerkt = { scrollY, stile };
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
  }
  sperren += 1;
  let frei = false;
  return () => {
    if (frei) return;
    frei = true;
    sperren -= 1;
    if (sperren === 0 && gemerkt) {
      for (const s of STILE) body.style[s] = gemerkt.stile[s] ?? '';
      window.scrollTo({ top: gemerkt.scrollY, left: 0, behavior: 'instant' });
      gemerkt = null;
    }
  };
}

/**
 * Locks page scrolling while `aktiv`. On iOS Safari `overflow: hidden` alone does not stop the page
 * behind a modal, so the body is fixed in place (position fixed) and the scroll position restored.
 */
export function useSeitenScrollSperre(aktiv: boolean) {
  useEffect(() => {
    if (!aktiv) return;
    return seitenScrollSperren();
  }, [aktiv]);
}
