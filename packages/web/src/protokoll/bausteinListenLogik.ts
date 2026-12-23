import {
  suchNormalisieren,
  type BeschlussListenDto,
  type ProtokollMitgliedDto,
  type WahlListenDto,
} from '@c4/shared';
import { mitgliedName } from '../mitglied';

/** Name of the person of a list entry: username / full name, else the free text, else null. */
function personText(person: ProtokollMitgliedDto | null, freitext: string | null): string | null {
  if (person) return mitgliedName(person);
  return freitext?.trim() ? freitext.trim() : null;
}

/** Text of the Beschluss column: the title, or "Aufnahme von X" / "Ehrenmitgliedschaft von X". */
export function beschlussText(b: BeschlussListenDto): string {
  if (b.art === 'abstimmung' || b.art === 'auswahl') return b.titel;
  const name = personText(b.person, b.personName) ?? 'Person offen';
  return `${b.art === 'aufnahme' ? 'Aufnahme von' : 'Ehrenmitgliedschaft von'} ${name}`;
}

/** Text of the decision column: "Angenommen", "Abgelehnt", "Ergebnis: A, B" (Auswahl) or "Offen". */
export function entscheidungText(b: BeschlussListenDto): string {
  if (b.art === 'auswahl') {
    return b.optionen.length > 0 ? `Ergebnis: ${b.optionen.join(', ')}` : 'Offen';
  }
  if (b.entscheidung === 'angenommen') return 'Angenommen';
  if (b.entscheidung === 'abgelehnt') return 'Abgelehnt';
  return 'Offen';
}

const personenTexte = (m: ProtokollMitgliedDto | null, freitext: string | null): string[] =>
  m ? [m.username ?? '', m.vorname, m.nachname] : freitext ? [freitext] : [];

/** Text to search in for one Beschluss. */
export function beschlussSuchtext(b: BeschlussListenDto): string {
  return [
    beschlussText(b),
    b.titel,
    ...personenTexte(b.person, b.personName),
    entscheidungText(b),
    b.sitzungTitel,
  ].join(' ');
}

/** Text to search in for one Wahl. */
export function wahlSuchtext(w: WahlListenDto): string {
  return [
    w.posten,
    ...w.gewaehlt.flatMap((g) => personenTexte(g.person, g.name)),
    w.sitzungTitel,
  ].join(' ');
}

/** Keeps the entries whose search text contains every word of `q` (case, umlauts and ß ignored). */
export function filtereListe<T>(liste: readonly T[], q: string, suchtext: (e: T) => string): T[] {
  const woerter = suchNormalisieren(q).split(' ').filter(Boolean);
  if (woerter.length === 0) return [...liste];
  return liste.filter((e) => {
    const text = suchNormalisieren(suchtext(e));
    return woerter.every((w) => text.includes(w));
  });
}

/** Query value `baustein` of an entry: `protokollId:bausteinId`. */
export const bausteinParam = (e: { protokollId: string; bausteinId: string }): string =>
  `${e.protokollId}:${e.bausteinId}`;

/** Splits the `baustein` query value; null if malformed. */
export function bausteinParamLesen(
  wert: string | null,
): { protokollId: string; bausteinId: string } | null {
  if (!wert) return null;
  const i = wert.indexOf(':');
  if (i <= 0 || i === wert.length - 1) return null;
  return { protokollId: wert.slice(0, i), bausteinId: wert.slice(i + 1) };
}
