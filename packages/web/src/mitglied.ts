import type { Mitglied } from '@c4/shared';

type Namen = Pick<Mitglied, 'username' | 'vorname' | 'nachname' | 'email'>;

const vollerName = (m: Pick<Namen, 'vorname' | 'nachname'>) => `${m.vorname} ${m.nachname}`.trim();

/** Shown for a member without username and name. */
export const OHNE_NAMEN = 'Ohne Namen';

/** Primary label: the username, then the full name, then the email (not yet activated users). */
export const anzeigename = (m: Namen) => m.username ?? (vollerName(m) || m.email || OHNE_NAMEN);

/** Label of a member embedded in another DTO: the username, else "Vorname Nachname" (no email there). */
export const mitgliedName = (m: Pick<Mitglied, 'username' | 'vorname' | 'nachname'>) =>
  m.username ?? (vollerName(m) || OHNE_NAMEN);

/** Secondary label: the full name below the username. */
export const nebenname = (m: Namen) => (m.username ? vollerName(m) : '');

/** URL of the detail page: by username, or by sub while the member has not chosen one. */
export const mitgliedLink = (m: Pick<Mitglied, 'username' | 'sub'>) =>
  `/mitglieder/${encodeURIComponent(m.username ?? m.sub)}`;

/** The details the contact channel links are built from. */
export const kontaktangaben = (m: Pick<Mitglied, 'telefon' | 'email' | 'discordName'>) => ({
  telefon: m.telefon,
  email: m.email,
  discordName: m.discordName,
});
