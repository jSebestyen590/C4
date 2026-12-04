import { MITGLIED_STATUS_LABELS, type Anrede, type MitgliedStatus } from '@c4/shared';
import type { Benachrichtigungen } from './benachrichtigungen';

export const MITGLIED_AKTIVIERT = 'mitglieder.aktiviert';

export interface AktiviertMeldung {
  sub: string;
  username: string | null;
  vorname: string;
  nachname: string;
  status: MitgliedStatus;
  anrede: Anrede;
}

/** Name as shown to members: "username (Vorname Nachname)", or whichever of the two is set. */
export function aktiviertName(m: AktiviertMeldung): string {
  const name = `${m.vorname} ${m.nachname}`.trim();
  return m.username && name ? `${m.username} (${name})` : m.username || name;
}

/** Text of the push message: status in the member's form of address and who joined („Anwärter:in X ist jetzt dabei.“). */
export function aktiviertText(m: AktiviertMeldung): string {
  return `${MITGLIED_STATUS_LABELS[m.status][m.anrede]} ${aktiviertName(m)} ist jetzt dabei.`;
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
