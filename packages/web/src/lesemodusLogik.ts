/** Clamps the 1-based step from the URL (`?schritt=`) to 1..anzahl; invalid values become 1. */
export function schrittKlemmen(roh: string | null | undefined, anzahl: number): number {
  if (anzahl <= 0) return 1;
  const n = Number.parseInt(roh ?? '', 10);
  if (!Number.isFinite(n)) return 1;
  return Math.min(Math.max(n, 1), anzahl);
}

/**
 * Direction of a horizontal swipe: 1 = next step (swipe left), -1 = previous (swipe right),
 * 0 = no swipe (too short or not clearly horizontal).
 */
export function wischRichtung(dx: number, dy: number, schwelle = 50): -1 | 0 | 1 {
  if (Math.abs(dx) < schwelle || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
