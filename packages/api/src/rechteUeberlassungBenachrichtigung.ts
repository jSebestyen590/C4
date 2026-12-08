import { PERMISSION_LABELS, datumAnzeigen, type PostenRecht } from '@c4/shared';
import type { Benachrichtigungen } from './benachrichtigungen';

export const RECHTE_UEBERLASSEN = 'rechte.ueberlassen';

export interface UeberlassungMeldung {
  empfaengerSub: string;
  /** Name of the giver as shown to members (username). */
  vonName: string;
  /** Title of the giver at the Posten (matching their form of address); null = granted directly. */
  postenBezeichnung: string | null;
  rechte: readonly PostenRecht[];
  start: string;
  ende: string | null;
  heute: string;
}

/** Text of the push message to the recipient: who passed on which rights, and for how long. */
export function ueberlassungText(m: UeberlassungMeldung): string {
  const von = m.postenBezeichnung
    ? `${m.vonName} hat dir als ${m.postenBezeichnung}`
    : `${m.vonName} hat dir`;
  const rechte = m.rechte.map((r) => PERMISSION_LABELS[r]).join(', ');
  const zeitraum = [
    m.start > m.heute ? `ab ${datumAnzeigen(m.start)}` : null,
    m.ende ? `bis ${datumAnzeigen(m.ende)}` : null,
  ].filter(Boolean);
  return `${von} folgende Rechte überlassen: ${rechte}${zeitraum.length ? ` (${zeitraum.join(', ')})` : ''}.`;
}

/** Tells the recipient right after the Überlassung was created. */
export async function meldeUeberlassung(
  sender: Pick<Benachrichtigungen, 'senden'>,
  m: UeberlassungMeldung,
): Promise<void> {
  await sender.senden({
    subs: [m.empfaengerSub],
    art: RECHTE_UEBERLASSEN,
    titel: 'Rechte überlassen',
    text: ueberlassungText(m),
    url: '/app/profil',
  });
}
