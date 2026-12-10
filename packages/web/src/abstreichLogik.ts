import { centAnzeigen } from '@c4/shared';

/** Runs async tasks strictly one after another (order and Rest checks stay correct on fast tapping). */
export class SeriellWarteschlange {
  private ende: Promise<unknown> = Promise.resolve();

  einreihen<T>(aufgabe: () => Promise<T>): Promise<T> {
    const ergebnis = this.ende.then(aufgabe, aufgabe);
    this.ende = ergebnis.catch(() => undefined);
    return ergebnis;
  }
}

/** One booked Abstreichen of the current series (undo works on the last one). */
export interface Strich {
  id: string;
  betragCent: number;
}

/** `1,50 € abgestrichen` for one tap, `3 × abgestrichen, 4,50 €` for a series. */
export function abstreichMeldung(serie: readonly Strich[]): string {
  const summe = serie.reduce((s, x) => s + x.betragCent, 0);
  if (serie.length <= 1) return `${centAnzeigen(summe)} abgestrichen`;
  return `${serie.length} × abgestrichen, ${centAnzeigen(summe)}`;
}

/** A button is greyed out when it would exceed the Rest of a Vorauszahlung (`restCent` null = no limit). */
export function tasteGesperrt(betragCent: number, restCent: number | null): boolean {
  return restCent !== null && betragCent > restCent;
}
