import { Text } from '@mantine/core';
import { buchungsdatumFuer, datumAnzeigen, monateVerschieben, monatAnzeigen } from '@c4/shared';
import { useFestschreibungen } from './finanzenDaten';

/** Earliest day a fixed-date booking may have (null: nothing is closed) and the hint text for it. */
export function useDatumsgrenze() {
  const q = useFestschreibungen();
  const festBis = q.data?.festgeschriebenBis ?? null;
  return {
    festBis,
    min: q.data?.ersterOffenerTag ?? null,
    hinweis: festBis
      ? `Bis ${datumAnzeigen(festBis)} ist festgeschrieben. Buche mit einem Datum ab ${datumAnzeigen(q.data?.ersterOffenerTag ?? festBis)}.`
      : null,
  };
}

/** Text for a booking date inside a closed month: it is booked on the first open day; null otherwise. */
export function verschiebText(datum: string, festBis: string | null): string | null {
  if (!datum) return null;
  const e = buchungsdatumFuer(datum, festBis, true);
  if (e.fehler !== undefined || !e.verschoben) return null;
  return `Der Monat ${monatAnzeigen(datum)} ist festgeschrieben, gebucht wird mit Datum ${datumAnzeigen(e.datum)}.`;
}

/** Info line under a date field of a source that is shifted into the first open day. */
export function VerschiebHinweis({ datum }: Readonly<{ datum: string }>) {
  const { festBis } = useDatumsgrenze();
  const text = verschiebText(datum, festBis);
  if (!text) return null;
  return (
    <Text size="sm" c="orange.8" role="status">
      {text}
    </Text>
  );
}

/** Hint under a date field of a fixed-date booking (free booking, Umbuchung, Storno). */
export function DatumsgrenzeHinweis() {
  const { hinweis } = useDatumsgrenze();
  if (!hinweis) return null;
  return (
    <Text size="sm" c="dimmed">
      {hinweis}
    </Text>
  );
}

/** True from the 10th of the month after `naechsterMonat` (`YYYY-MM-01`) on: the month is due. */
export function festschreibungFaellig(naechsterMonat: string | null, heute: string): boolean {
  if (!naechsterMonat) return false;
  return heute >= `${monateVerschieben(naechsterMonat, 1).slice(0, 8)}10`;
}

/** "Dezember 2026" for any day of the month. */
export const monatName = (monat: string): string =>
  new Date(`${monat.slice(0, 7)}-01T12:00:00`).toLocaleDateString('de-DE', {
    month: 'long',
    year: 'numeric',
  });

/**
 * Why there is no month to close. Without a closed month the data cannot tell "no booking yet" from
 * "bookings in the running month only", so that text covers both.
 */
export function nichtsFestzuschreibenText(festBis: string | null, heute: string): string {
  if (!festBis) {
    const laufend = `${heute.slice(0, 7)}-01`;
    return `In abgelaufenen Monaten gibt es noch keine Buchung. ${monatName(laufend)} läuft noch, festschreiben geht ab dem ${datumAnzeigen(monateVerschieben(laufend, 1))}.`;
  }
  const naechster = monateVerschieben(`${festBis.slice(0, 7)}-01`, 1);
  const ab = monateVerschieben(naechster, 1);
  const stand =
    naechster.slice(0, 7) === heute.slice(0, 7) ? 'läuft noch' : 'ist noch nicht vorbei';
  return `${monatName(naechster)} ${stand}. Festschreiben kannst du ihn ab dem ${datumAnzeigen(ab)}.`;
}
