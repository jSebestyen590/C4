/**
 * Vibration feedback (`navigator.vibrate`): Android/Chrome only, iOS Safari does not know it, so the
 * call is guarded and silently does nothing there. `muster` is a duration in ms or a pattern.
 */
export function vibrieren(muster: number | number[]): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate(muster);
  } catch {
    // Vibration is only a hint; never let it break the action.
  }
}
