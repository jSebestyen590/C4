import type { ERechnungPartei, RechnungsstellerDto } from '@c4/shared';

/** USt-IdNr. / Steuernummer for comparing: no spaces, slashes or dashes, upper case. */
export const kennungNormalisieren = (k: string | null | undefined): string =>
  (k ?? '').replace(/[\s/.-]+/g, '').toUpperCase();

/**
 * The existing Rechnungssteller an e-invoice comes from: by USt-IdNr., else by Steuernummer, else by name
 * (case-insensitive). Active ones are tried first; only without a match the archived ones, in the same order.
 */
export function rechnungsstellerFinden(
  liste: readonly Pick<
    RechnungsstellerDto,
    'id' | 'name' | 'archiviert' | 'ustId' | 'steuernummer'
  >[],
  verkaeufer: Pick<ERechnungPartei, 'name' | 'ustIdNr' | 'steuernummer'>,
): { id: string; name: string; archiviert: boolean } | null {
  const suche = (kandidaten: typeof liste) => {
    const ust = kennungNormalisieren(verkaeufer.ustIdNr);
    if (ust) {
      const t = kandidaten.find((r) => kennungNormalisieren(r.ustId) === ust);
      if (t) return t;
    }
    const steuer = kennungNormalisieren(verkaeufer.steuernummer);
    if (steuer) {
      const t = kandidaten.find((r) => kennungNormalisieren(r.steuernummer) === steuer);
      if (t) return t;
    }
    const name = verkaeufer.name?.trim().toLowerCase();
    return name ? kandidaten.find((r) => r.name.trim().toLowerCase() === name) : undefined;
  };
  const t = suche(liste.filter((r) => !r.archiviert)) ?? suche(liste.filter((r) => r.archiviert));
  return t ? { id: t.id, name: t.name, archiviert: t.archiviert } : null;
}

const nameNormalisieren = (n: string | null | undefined): string =>
  (n ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Whether two sellers are the same: same USt-IdNr., else same Steuernummer, else same name (normalised). */
export function verkaeuferGleich(
  a: Pick<ERechnungPartei, 'name' | 'ustIdNr' | 'steuernummer'>,
  b: Pick<ERechnungPartei, 'name' | 'ustIdNr' | 'steuernummer'>,
): boolean {
  const ust = kennungNormalisieren(a.ustIdNr);
  if (ust && ust === kennungNormalisieren(b.ustIdNr)) return true;
  const steuer = kennungNormalisieren(a.steuernummer);
  if (steuer && steuer === kennungNormalisieren(b.steuernummer)) return true;
  const name = nameNormalisieren(a.name);
  return name !== '' && name === nameNormalisieren(b.name);
}

/** Invoice numbers for comparing: trimmed, case-insensitive. */
export const rechnungsnummerNormalisieren = (n: string | null | undefined): string =>
  (n ?? '').trim().toLowerCase();
