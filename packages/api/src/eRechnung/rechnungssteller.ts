import type { ERechnungPartei, RechnungsstellerDto } from '@c4/shared';

/** USt-IdNr. / Steuernummer for comparing: no spaces, slashes or dashes, upper case. */
export const kennungNormalisieren = (k: string | null | undefined): string =>
  (k ?? '').replace(/[\s/.-]+/g, '').toUpperCase();

/**
 * The existing Rechnungssteller an e-invoice comes from: by USt-IdNr., else by Steuernummer, else by name
 * (case-insensitive). Archived ones never match.
 */
export function rechnungsstellerFinden(
  liste: readonly Pick<
    RechnungsstellerDto,
    'id' | 'name' | 'archiviert' | 'ustId' | 'steuernummer'
  >[],
  verkaeufer: Pick<ERechnungPartei, 'name' | 'ustIdNr' | 'steuernummer'>,
): { id: string; name: string } | null {
  const offen = liste.filter((r) => !r.archiviert);
  const ust = kennungNormalisieren(verkaeufer.ustIdNr);
  if (ust) {
    const t = offen.find((r) => kennungNormalisieren(r.ustId) === ust);
    if (t) return t;
  }
  const steuer = kennungNormalisieren(verkaeufer.steuernummer);
  if (steuer) {
    const t = offen.find((r) => kennungNormalisieren(r.steuernummer) === steuer);
    if (t) return t;
  }
  const name = verkaeufer.name?.trim().toLowerCase();
  if (name) return offen.find((r) => r.name.trim().toLowerCase() === name) ?? null;
  return null;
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
