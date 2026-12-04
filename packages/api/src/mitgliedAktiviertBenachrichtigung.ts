import type { Benachrichtigungen } from './benachrichtigungen';

export const MITGLIED_AKTIVIERT = 'mitglieder.aktiviert';

export interface AktiviertMeldung {
  sub: string;
  username: string | null;
  vorname: string;
  nachname: string;
}

/** Name as shown to members: the username, else "Vorname Nachname". */
export function aktiviertName(m: AktiviertMeldung): string {
  return m.username || `${m.vorname} ${m.nachname}`.trim() || 'Ein neues Mitglied';
}

/** Text of the push message: who joined. */
export function aktiviertText(m: AktiviertMeldung): string {
  return `${aktiviertName(m)} ist jetzt dabei.`;
}

/** Tells all other members that a new member activated their account (once per member). */
export async function meldeMitgliedAktiviert(
  sender: Pick<Benachrichtigungen, 'senden'>,
  m: AktiviertMeldung,
): Promise<void> {
  await sender.senden({
    subs: 'alle',
    ausser: [m.sub],
    art: MITGLIED_AKTIVIERT,
    titel: 'Neues Mitglied',
    text: aktiviertText(m),
    url: `/app/mitglieder/${encodeURIComponent(m.username || m.sub)}`,
    dedupeSchluessel: `mitglied-aktiviert:${m.sub}`,
  });
}
