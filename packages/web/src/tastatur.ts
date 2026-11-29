/**
 * iOS Safari opens the keyboard only for a focus that happens synchronously inside a tap handler.
 * A Mantine Modal focuses its `data-autofocus` field after the transition, which is too late. Call
 * this in the onClick that opens the dialog: it focuses an invisible helper input right away (so the
 * keyboard opens) and removes it once the real field has focus, or after a timeout.
 */
export function tastaturVorbereiten(): void {
  if (typeof document === 'undefined') return;
  const hilfe = document.createElement('input');
  hilfe.setAttribute('aria-hidden', 'true');
  hilfe.tabIndex = -1;
  // fixed + opacity 0 + 16px font: no scrolling, no zoom, not visible.
  hilfe.style.cssText =
    'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none;';
  document.body.appendChild(hilfe);
  hilfe.focus({ preventScroll: true });
  const entfernen = () => {
    clearTimeout(timer);
    document.removeEventListener('focusin', beiFokus);
    hilfe.remove();
  };
  const beiFokus = (e: FocusEvent) => {
    if (e.target !== hilfe && e.target instanceof HTMLInputElement) entfernen();
  };
  const timer = setTimeout(entfernen, 1000);
  document.addEventListener('focusin', beiFokus);
}
