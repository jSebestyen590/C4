import { heuteBerlin, stundeBerlin, tagNachher } from '@c4/shared';
import type { Benachrichtigungen, Sendung } from './benachrichtigungen';
import type { KalenderStore } from './kalender';
import type { KontingentStore } from './kontingente';
import { mitgliederMitRecht } from './privatpartyBenachrichtigungen';

// Push for Getränke-Kontingente: a reminder to close them after an event and a daily notice for the
// Finanzer:innen. See docs/kontingente.md and docs/benachrichtigungen.md.

const ABSCHLIESSEN = 'kontingente.abschliessen';
const FINANZEN = 'kontingente.finanzen';
/** Berlin local hour of the reminder on the day after the event. */
const FOLGETAG_UHR = 12;
/** Berlin local hour from which the daily notice for the Finanzen goes out. */
const FINANZEN_AB_UHR = 9;
/** Days looked back for events that ended. */
const RUECKBLICK_TAGE = 3;
/** Recipient names listed in a text before "und N weitere". */
const MAX_NAMEN = 3;

export type AbschlussStufe = 'ende' | 'folgetag';

/** The instant of `uhr`:00 Europe/Berlin on `tag` (`YYYY-MM-DD`), summer and winter time alike. */
function berlinZeit(tag: string, uhr: number): Date {
  for (const utcStunde of [uhr - 2, uhr - 1]) {
    const kandidat = new Date(`${tag}T${String(utcStunde).padStart(2, '0')}:00:00Z`);
    if (stundeBerlin(kandidat) === uhr && heuteBerlin(kandidat) === tag) return kandidat;
  }
  return new Date(`${tag}T${String(uhr - 1).padStart(2, '0')}:00:00Z`);
}

/**
 * Which reminder is due for an event ending at `ende`: `ende` from the end on, `folgetag` from 12:00
 * Berlin time on the day after the last event day (the last day is the one of `ende - 1 ms`, so an
 * all-day event ending at midnight counts for the day before). `folgetag` replaces `ende`; after that
 * day nothing is due any more. Null when nothing is due.
 */
export function abschlussStufe(ende: Date, jetzt: Date): AbschlussStufe | null {
  const folgetag = tagNachher(heuteBerlin(new Date(ende.getTime() - 1)), 1);
  if (jetzt >= berlinZeit(folgetag, FOLGETAG_UHR)) {
    return heuteBerlin(jetzt) > folgetag ? null : 'folgetag';
  }
  return ende <= jetzt ? 'ende' : null;
}

const mehrzahl = (n: number, einzahl: string, vielzahl: string) =>
  `${n} ${n === 1 ? einzahl : vielzahl}`;

export function abschliessenText(
  eventTitel: string,
  stufe: AbschlussStufe,
  namen: readonly string[],
): string {
  const n = namen.length;
  const gezeigt = namen.slice(0, MAX_NAMEN).join(', ');
  const rest = n > MAX_NAMEN ? ` und ${n - MAX_NAMEN} weitere` : '';
  const offen = `${mehrzahl(n, 'Kontingent ist', 'Kontingente sind')} noch offen (${gezeigt}${rest})`;
  return stufe === 'ende'
    ? `${eventTitel} ist vorbei: ${offen}. Bitte abschließen.`
    : `Erinnerung zu ${eventTitel}: ${offen}. Bitte abschließen.`;
}

export function finanzenText(offen: number, rechnung: number): string {
  const teile: string[] = [];
  if (offen > 0) teile.push(`${mehrzahl(offen, 'Kontingent', 'Kontingente')} noch offen`);
  if (rechnung > 0) {
    teile.push(
      offen > 0
        ? `${rechnung} per Rechnung ohne Rechnungsentwurf`
        : `${mehrzahl(rechnung, 'Kontingent', 'Kontingente')} per Rechnung ohne Rechnungsentwurf`,
    );
  }
  return `Neu: ${teile.join(', ')}.`;
}

export interface KontingentAufgabenDeps {
  kalender: Pick<KalenderStore, 'events'>;
  kontingente: Pick<KontingentStore, 'fuerEvent' | 'uebersicht'>;
  posten: Parameters<typeof mitgliederMitRecht>[0]['posten'];
  rechteUeberlassungen?: Parameters<typeof mitgliederMitRecht>[0]['rechteUeberlassungen'];
  userAdmin: Parameters<typeof mitgliederMitRecht>[0]['userAdmin'];
  /** Display names (username, else real name) of members by sub. */
  namen(subs: string[]): Promise<Map<string, string>>;
}

type Sender = Pick<Benachrichtigungen, 'sendenAlle' | 'einmalGesetzt' | 'einmalBelegen'>;

/** Registers the Kontingent tasks with the generic job runner. */
export function registriereKontingentAufgaben(
  benachrichtigungen: Benachrichtigungen,
  deps: KontingentAufgabenDeps,
): void {
  benachrichtigungen.registriereAufgabe('kontingente.abschliessen', (jetzt) =>
    kontingenteAbschliessen(benachrichtigungen, deps, jetzt),
  );
  benachrichtigungen.registriereAufgabe('kontingente.finanzen', (jetzt) =>
    kontingenteFinanzen(benachrichtigungen, deps, jetzt),
  );
}

/**
 * After the end of an event and on the next day from 12:00: tells the members of the last Schicht and
 * the responsible member that Kontingente are still open. Once per event, end and stage.
 */
export async function kontingenteAbschliessen(
  benachrichtigungen: Sender,
  deps: Pick<KontingentAufgabenDeps, 'kalender' | 'kontingente' | 'namen'>,
  jetzt: Date,
): Promise<void> {
  const heute = heuteBerlin(jetzt);
  const events = await deps.kalender.events(tagNachher(heute, -RUECKBLICK_TAGE), heute);
  const sendungen: Sendung[] = [];
  for (const event of events) {
    if (event.abgesagt) continue;
    const stufe = abschlussStufe(new Date(event.ende), jetzt);
    if (!stufe) continue;
    const schluessel = `${ABSCHLIESSEN}:${event.id}:${event.ende}:${stufe}`;
    if (await benachrichtigungen.einmalGesetzt(schluessel)) continue;

    const offen = (await deps.kontingente.fuerEvent(event.id)).filter(
      (k) => k.stand.abschluss === null,
    );
    if (offen.length === 0) {
      // Nothing to remind of: mark the stage, so later runs skip the queries.
      await benachrichtigungen.einmalBelegen(schluessel);
      continue;
    }

    const spaeteste = Math.max(...event.schichten.map((s) => new Date(s.ende).getTime()));
    const subs = new Set<string>();
    for (const schicht of event.schichten) {
      if (new Date(schicht.ende).getTime() !== spaeteste) continue;
      for (const dienst of schicht.dienste) {
        if (dienst.person.art === 'mitglied') subs.add(dienst.person.sub);
      }
    }
    if (event.verantwortlich) subs.add(event.verantwortlich.sub);
    if (subs.size === 0) continue;

    const namenVon = await deps.namen(
      offen.flatMap((k) => (k.row.mitgliedSub ? [k.row.mitgliedSub] : [])),
    );
    const namen = offen.map(
      (k) => (k.row.mitgliedSub && namenVon.get(k.row.mitgliedSub)) || k.row.externName || 'Jemand',
    );
    const einziges = offen.length === 1 ? offen[0] : undefined;
    sendungen.push({
      subs: [...subs],
      art: ABSCHLIESSEN,
      titel: 'Kontingent abschließen',
      text: abschliessenText(event.anzeigeTitel, stufe, namen),
      url: einziges
        ? `/app/kalender/events/${event.id}/kontingente/${einziges.row.id}`
        : `/app/kalender/events/${event.id}`,
      dedupeSchluessel: schluessel,
    });
  }
  try {
    await benachrichtigungen.sendenAlle(sendungen);
  } catch (err) {
    console.error('Kontingent reminders failed', err);
  }
}

/**
 * Daily from 09:00: tells the holders of `finanzen:buchen` about Kontingente not reported yet whose
 * event is over and that are still open or were closed per Rechnung without a Rechnungsentwurf. A
 * Kontingent is reported once per state (an Abschluss reversed and made again counts as new).
 */
export async function kontingenteFinanzen(
  benachrichtigungen: Sender,
  deps: Pick<
    KontingentAufgabenDeps,
    'kontingente' | 'posten' | 'rechteUeberlassungen' | 'userAdmin'
  >,
  jetzt: Date,
): Promise<void> {
  if (stundeBerlin(jetzt) < FINANZEN_AB_UHR) return;
  const heute = heuteBerlin(jetzt);
  const tagesMarke = `${FINANZEN}:tag:${heute}`;
  if (await benachrichtigungen.einmalGesetzt(tagesMarke)) return;

  const alle = await deps.kontingente.uebersicht('alle');
  const kandidaten = alle.flatMap((z): { art: 'offen' | 'rechnung'; marker: string }[] => {
    if (z.event.ende > jetzt) return [];
    if (z.stand.abschluss === null) {
      return [{ art: 'offen', marker: `${FINANZEN}:${z.row.id}:offen` }];
    }
    if (
      z.stand.abschluss.art === 'rechnung' &&
      z.rechnungsentwurfId === null &&
      z.rechnung === null
    ) {
      return [
        {
          art: 'rechnung',
          // A reversed Rechnung makes the Abschluss due again, so it gets a new marker.
          marker:
            `${FINANZEN}:${z.row.id}:rechnung:${z.stand.abschluss.id}` +
            (z.stornierteRechnungen ? `:${z.stornierteRechnungen}` : ''),
        },
      ];
    }
    return [];
  });
  const gemeldet = await Promise.all(
    kandidaten.map((k) => benachrichtigungen.einmalGesetzt(k.marker)),
  );
  const neu = kandidaten.filter((_, i) => !gemeldet[i]);

  if (neu.length > 0) {
    const offen = neu.filter((k) => k.art === 'offen').length;
    const rechnung = neu.length - offen;
    const subs = await mitgliederMitRecht(deps, 'finanzen:buchen', heute);
    try {
      await benachrichtigungen.sendenAlle([
        {
          subs,
          art: FINANZEN,
          titel: 'Getränke-Kontingente',
          text: finanzenText(offen, rechnung),
          url: '/app/finanzen/kontingente',
        },
      ]);
    } catch (err) {
      console.error('Kontingent finance notice failed', err);
      return;
    }
    for (const k of neu) await benachrichtigungen.einmalBelegen(k.marker);
  }
  await benachrichtigungen.einmalBelegen(tagesMarke);
}
