/** A pragmatic e-mail check (the API validates strictly with zod). */
export function emailGueltig(adresse: string): boolean {
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(adresse.trim());
}

/** Splits free text at comma, semicolon, whitespace; drops empty parts and duplicates (case-insensitive). */
export function adressenTrennen(text: string): string[] {
  const gesehen = new Set<string>();
  const ergebnis: string[] = [];
  for (const teil of text.split(/[\s,;]+/)) {
    const adresse = teil.trim();
    if (adresse === '' || gesehen.has(adresse.toLowerCase())) continue;
    gesehen.add(adresse.toLowerCase());
    ergebnis.push(adresse);
  }
  return ergebnis;
}

/** The addresses that are not valid e-mails. */
export function ungueltigeAdressen(adressen: string[]): string[] {
  return adressen.filter((a) => !emailGueltig(a));
}

/** Error text for an address list (null when fine); `pflicht` requires at least one entry. */
export function adressenFehler(adressen: string[], pflicht: boolean, max = 10): string | null {
  if (pflicht && adressen.length === 0) return 'Bitte gib mindestens eine E-Mail-Adresse an.';
  if (adressen.length > max) return `Es sind höchstens ${max} Adressen erlaubt.`;
  const falsch = ungueltigeAdressen(adressen);
  if (falsch.length > 0) return `Keine gültige E-Mail-Adresse: ${falsch.join(', ')}`;
  return null;
}
