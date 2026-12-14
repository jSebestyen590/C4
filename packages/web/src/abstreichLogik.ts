/** Runs async tasks strictly one after another (order and Rest checks stay correct on fast tapping). */
export class SeriellWarteschlange {
  private ende: Promise<unknown> = Promise.resolve();

  einreihen<T>(aufgabe: () => Promise<T>): Promise<T> {
    const ergebnis = this.ende.then(aufgabe, aufgabe);
    this.ende = ergebnis.catch(() => undefined);
    return ergebnis;
  }
}

/** A button is greyed out when it would exceed the Rest of a Vorauszahlung (`restCent` null = no limit). */
export function tasteGesperrt(betragCent: number, restCent: number | null): boolean {
  return restCent !== null && betragCent > restCent;
}
