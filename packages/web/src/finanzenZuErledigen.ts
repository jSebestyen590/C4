import { centAnzeigen, heuteBerlin, monatAnzeigen, tagNachher } from '@c4/shared';
import { formatDatum } from './datum';

/** Counts of the "Zu erledigen" block; undefined: not loaded (yet). */
export interface ZuErledigenZahlen {
  posteingang?: number;
  eingereicht?: number;
  auslagen?: { anzahl: number; summeCent: number };
  sumupTage?: number;
  zaehlungen?: number;
  /** Time of the latest Abrechnung of the Buch (null: none yet), if the user may settle. */
  buchAbrechnung?: { erstelltAm: string | null; heute: string };
  ueberfaellig?: number;
  /** The month to close next, if the user may close it. */
  festschreiben?: { monat: string; faellig: boolean } | null;
}

export interface Aufgabe {
  to: string;
  anzahl: number;
  text: string;
  hervorheben?: boolean;
}

/** The rows of the block: only what is not zero, with the matching singular or plural. */
export function aufgaben(z: ZuErledigenZahlen): Aufgabe[] {
  const ergebnis: Aufgabe[] = [];
  const zeile = (anzahl: number | undefined, to: string, eins: string, viele: string) => {
    if (anzahl) ergebnis.push({ to, anzahl, text: anzahl === 1 ? eins : viele });
  };
  zeile(
    z.posteingang,
    '/finanzen/belege?reiter=posteingang',
    'Rechnung im Posteingang',
    'Rechnungen im Posteingang',
  );
  zeile(z.eingereicht, '/finanzen/belege', 'eingereichter Beleg', 'eingereichte Belege');
  if (z.auslagen) {
    const summe = `, zusammen ${centAnzeigen(z.auslagen.summeCent)}`;
    zeile(
      z.auslagen.anzahl,
      '/finanzen/auslagen',
      `Beleg mit offener Auslage${summe}`,
      `Belege mit offenen Auslagen${summe}`,
    );
  }
  zeile(z.sumupTage, '/finanzen/sumup', 'ungebuchter SumUp-Tag', 'ungebuchte SumUp-Tage');
  zeile(z.zaehlungen, '/finanzen/kassen', 'offene Zählung', 'offene Zählungen');
  if (z.buchAbrechnung) {
    const { erstelltAm, heute } = z.buchAbrechnung;
    // Calendar days in Berlin: due from the eighth day after the last Abrechnung.
    const tag = erstelltAm && heuteBerlin(new Date(erstelltAm));
    if (!tag || tagNachher(tag, 7) < heute) {
      ergebnis.push({
        to: '/finanzen/buch/abrechnen',
        anzahl: 1,
        text: tag
          ? `Buch abrechnen (zuletzt am ${formatDatum(tag)})`
          : 'Buch abrechnen (noch keine Abrechnung)',
      });
    }
  }
  zeile(
    z.ueberfaellig,
    '/finanzen/rechnungen?ueberfaellig=1',
    'überfällige Rechnung',
    'überfällige Rechnungen',
  );
  if (z.festschreiben) {
    const { monat, faellig } = z.festschreiben;
    ergebnis.push({
      to: '/finanzen/festschreibung',
      anzahl: 1,
      text: `Monat ${monatAnzeigen(monat)} festschreiben${faellig ? ' (fällig)' : ''}`,
      hervorheben: faellig,
    });
  }
  return ergebnis;
}
