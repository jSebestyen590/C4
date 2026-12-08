import type { Gegendert } from './anrede';

/** Membership category: candidate, member, honorary member, external. Only admins change it. */
export const MITGLIED_STATI = ['anwaerter', 'mitglied', 'em', 'extern'] as const;
export type MitgliedStatus = (typeof MITGLIED_STATI)[number];

export const MITGLIED_STATUS_LABELS: Record<MitgliedStatus, Gegendert> = {
  anwaerter: { maennlich: 'Anwärter', weiblich: 'Anwärterin', neutral: 'Anwärter:in' },
  mitglied: { maennlich: 'Mitglied', weiblich: 'Mitglied', neutral: 'Mitglied' },
  em: { maennlich: 'EM', weiblich: 'EM', neutral: 'EM' },
  extern: { maennlich: 'Externer', weiblich: 'Externe', neutral: 'Externe:r' },
};

/** Statuses of active members (together with not being deactivated): Anwärter:in and Mitglied. */
export const AKTIVE_STATI = ['anwaerter', 'mitglied'] as const satisfies readonly MitgliedStatus[];

/** The usual path through the club; each step goes to the next one. */
const STUFEN: readonly MitgliedStatus[] = ['anwaerter', 'mitglied', 'em'];

/**
 * Whether a status change follows the usual order: Anwärter -> Mitglied -> EM, one step at a time.
 * Becoming Externe:r is always usual, and an Externe:r may start the path as Anwärter:in. Any other
 * change (skipping a step, going back) is allowed but asks for confirmation in the UI.
 */
export function statusUebergangUeblich(von: MitgliedStatus, nach: MitgliedStatus): boolean {
  if (von === nach || nach === 'extern') return true;
  if (von === 'extern') return nach === 'anwaerter';
  return STUFEN.indexOf(nach) === STUFEN.indexOf(von) + 1;
}
