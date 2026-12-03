import type { TeilnahmeDto } from '@c4/shared';

/**
 * Subs of the effectively taking-part members of an event (not declined), sorted by `name`, minus
 * those already listed on the Termin. These are the checkboxes of the Abschluss/Nachtrag dialog.
 */
export function abschlussKandidaten(
  teilnahmen: readonly TeilnahmeDto[],
  bereitsEnthalten: ReadonlySet<string>,
  name: (p: TeilnahmeDto['person']) => string,
): TeilnahmeDto['person'][] {
  return teilnahmen
    .filter((t) => t.zustand === 'teilnahme' && !bereitsEnthalten.has(t.person.sub))
    .map((t) => t.person)
    .sort((a, b) => name(a).localeCompare(name(b), 'de'));
}

/** The chosen subs of the dialog: the ticked candidates plus the additionally picked members, without duplicates. */
export const abschlussAuswahl = (
  abgehakt: readonly string[],
  weitere: readonly string[],
): string[] => [...new Set([...abgehakt, ...weitere])];
