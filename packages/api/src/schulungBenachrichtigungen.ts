import {
  datumAnzeigen,
  datumBerlin,
  heuteBerlin,
  stundeBerlin,
  tagNachher,
  type KettenSchulungsEintrag,
  type SchulungAbschlussInhalt,
} from '@c4/shared';
import type { UserAdmin } from './admin';
import type { Benachrichtigungen, Sendung } from './benachrichtigungen';
import type { PostenStore } from './posten';
import { mitgliederMitRecht } from './privatpartyBenachrichtigungen';
import type { RechteUeberlassungenStore } from './rechteUeberlassungen';
import type { AbschlussErgebnis, SchulungenStore, TerminDetail } from './schulungen';

// Pushes of the Schulungen (docs/schulungen.md, docs/benachrichtigungen.md): the request to confirm
// right after an Abschluss/Nachtrag, daily reminders on the 4 following days, and on the 5th day
// one message to those responsible when somebody is still open.

const ART_BESTAETIGEN = 'schulungen.bestaetigen';
const ART_UNBESTAETIGT = 'schulungen.unbestaetigt';
/** Berlin local hour from which the reminders go out. */
const AB_UHR = 18;
/** Reminders on the days 1 to 4 after the Abschluss, the message to those responsible on day 5. */
const ERINNERUNG_TAGE = [1, 2, 3, 4] as const;
const ZUSTAENDIGE_TAG = 5;
/** Entries older than this cannot trigger anything any more. */
const FENSTER_TAGE = 6;
/** From this many names on, the list is shortened to three names and "und n weitere". */
const NAMEN_KURZ_AB = 5;

export const bestaetigenText = (name: string, datum: string): string =>
  `Bitte bestätige deine Teilnahme an der Schulung ${name} vom ${datumAnzeigen(datum)}.`;

/** "a, b, c" or, from 5 names on, "a, b, c und n weitere". */
export function namenListe(namen: readonly string[]): string {
  if (namen.length < NAMEN_KURZ_AB) return namen.join(', ');
  return `${namen.slice(0, 3).join(', ')} und ${namen.length - 3} weitere`;
}

export const unbestaetigtText = (name: string, datum: string, namen: readonly string[]): string =>
  `Noch nicht bestätigt (${name}, ${datumAnzeigen(datum)}): ${namenListe(namen)}`;

/** Push right after an Abschluss/Nachtrag to all listed members, the acting person included. */
export async function schulungSofortPush(
  benachrichtigungen: Pick<Benachrichtigungen, 'senden'>,
  e: AbschlussErgebnis,
): Promise<void> {
  if (e.teilnehmende.length === 0) return;
  await benachrichtigungen.senden({
    subs: e.teilnehmende,
    art: ART_BESTAETIGEN,
    titel: 'Schulung bestätigen',
    text: bestaetigenText(e.schulungName, e.datum),
    url: '/app/schulungen',
  });
}

export interface SchulungErinnerungDeps {
  benachrichtigungen: Pick<Benachrichtigungen, 'senden' | 'sendenAlle'>;
  store: Pick<SchulungenStore, 'abschluesseSeit' | 'termineHolen' | 'zustaendigeInhaber'>;
  /** Display names (username, fallback "Vorname Nachname") of the given subs. */
  namen: (subs: readonly string[]) => Promise<Map<string, string>>;
  /** Fallback recipients: holders of `schulungen:verwalten`. */
  posten: Pick<PostenStore, 'inhaberMitRecht'>;
  rechteUeberlassungen?: Pick<RechteUeberlassungenStore, 'empfaengerMitRecht'>;
  userAdmin: Pick<UserAdmin, 'rollen'>;
}

/**
 * From 18:00 Berlin time: members who still have to confirm get a reminder on each of the 4 days
 * after the Abschluss/Nachtrag; on the 5th day those responsible hear who is still open. The day
 * counts from the Berlin calendar day of the entry.
 */
export async function schulungErinnerungen(
  deps: SchulungErinnerungDeps,
  jetzt: Date,
): Promise<void> {
  if (stundeBerlin(jetzt) < AB_UHR) return;
  const heute = heuteBerlin(jetzt);
  const seit = new Date(jetzt.getTime() - FENSTER_TAGE * 86_400_000);
  const eintraege = await deps.store.abschluesseSeit(seit);
  const faellige = eintraege.flatMap((e) => {
    const tag = datumBerlin(
      typeof e.erstelltAm === 'string' ? e.erstelltAm : e.erstelltAm.toISOString(),
    );
    const heuteTage = [...ERINNERUNG_TAGE, ZUSTAENDIGE_TAG].find(
      (n) => tagNachher(tag, n) === heute,
    );
    return heuteTage === undefined ? [] : [{ e, heuteTage }];
  });
  if (faellige.length === 0) return;
  const termine = await deps.store.termineHolen(faellige.map(({ e }) => e.terminId));
  const sendungen: Sendung[] = [];
  for (const { e, heuteTage } of faellige) {
    const offen = offeneSubs(termine.get(e.terminId), e);
    if (offen.length === 0) continue;
    const inhalt = e.inhalt as SchulungAbschlussInhalt;
    if (heuteTage < ZUSTAENDIGE_TAG) {
      for (const sub of offen) {
        sendungen.push({
          subs: [sub],
          art: ART_BESTAETIGEN,
          titel: 'Schulung bestätigen',
          text: bestaetigenText(inhalt.schulung_name, inhalt.datum),
          url: '/app/schulungen',
          dedupeSchluessel: `schulung-bestaetigen:${e.seq}:${sub}:${heute}`,
        });
      }
    } else {
      await zustaendigeInformieren(deps, e, inhalt, offen, heute);
    }
  }
  await deps.benachrichtigungen.sendenAlle(sendungen);
}

/** Members listed in the entry who are not deactivated and have not answered yet. */
function offeneSubs(termin: TerminDetail | undefined, e: KettenSchulungsEintrag): string[] {
  if (!termin) return [];
  const gelistet = new Set((e.inhalt as SchulungAbschlussInhalt).teilnehmende);
  return termin.teilnehmende
    .filter((t) => gelistet.has(t.sub) && t.aktiv && t.antwort === null)
    .map((t) => t.sub);
}

async function zustaendigeInformieren(
  deps: SchulungErinnerungDeps,
  e: KettenSchulungsEintrag,
  inhalt: SchulungAbschlussInhalt,
  offen: readonly string[],
  heute: string,
): Promise<void> {
  const inhaber = await deps.store.zustaendigeInhaber(inhalt.schulung_id, heute);
  const empfaenger =
    inhaber.length > 0
      ? inhaber
      : await mitgliederMitRecht(
          {
            posten: deps.posten,
            ...(deps.rechteUeberlassungen && { rechteUeberlassungen: deps.rechteUeberlassungen }),
            userAdmin: deps.userAdmin,
          },
          'schulungen:verwalten',
          heute,
        );
  if (empfaenger.length === 0) return;
  const namenJeSub = await deps.namen(offen);
  const namen = offen
    .map((sub) => namenJeSub.get(sub) ?? sub)
    .sort((a, b) => a.localeCompare(b, 'de'));
  await deps.benachrichtigungen.senden({
    subs: empfaenger,
    art: ART_UNBESTAETIGT,
    titel: 'Schulung nicht bestätigt',
    text: unbestaetigtText(inhalt.schulung_name, inhalt.datum, namen),
    url: `/app/kalender/events/${inhalt.event_id}`,
    dedupeSchluessel: `schulung-offen:${e.seq}`,
  });
}

/** Registers the reminder task with the generic job runner. */
export function registriereSchulungAufgaben(
  benachrichtigungen: Pick<Benachrichtigungen, 'registriereAufgabe'>,
  deps: SchulungErinnerungDeps,
): void {
  benachrichtigungen.registriereAufgabe('schulungen.erinnerungen', (jetzt) =>
    schulungErinnerungen(deps, jetzt),
  );
}
