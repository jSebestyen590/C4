import type { AnleitungInhalt, AnleitungListeEintrag } from '@c4/shared';

// Pure helpers of the Anleitungen pages: search filter and text preview of a step.

const normal = (t: string) => t.toLocaleLowerCase('de-DE');

/** Entries whose title, description or a step title contains every word of `suche` (empty search: all). */
export function anleitungenFiltern(
  liste: readonly AnleitungListeEintrag[],
  suche: string,
): AnleitungListeEintrag[] {
  const woerter = normal(suche).split(/\s+/).filter(Boolean);
  if (woerter.length === 0) return [...liste];
  return liste.filter((a) => {
    const heu = normal([a.titel, a.beschreibung ?? '', ...a.schrittTitel].join('\n'));
    return woerter.every((w) => heu.includes(w));
  });
}

interface Knoten {
  type?: string;
  text?: string;
  content?: Knoten[];
}

const BLOECKE = new Set(['paragraph', 'listItem', 'bulletList', 'orderedList', 'heading']);

function textSammeln(k: Knoten, aus: string[]) {
  if (typeof k.text === 'string') aus.push(k.text);
  for (const kind of k.content ?? []) textSammeln(kind, aus);
  if (k.type && BLOECKE.has(k.type)) aus.push(' ');
}

/** Plain text of a TipTap document, whitespace collapsed and cut to `max` characters (with "…"). */
export function textVorschau(inhalt: AnleitungInhalt, max = 120): string {
  const teile: string[] = [];
  textSammeln(inhalt as Knoten, teile);
  const text = teile.join('').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** An empty TipTap document. */
export const leererInhalt = (): AnleitungInhalt => ({
  type: 'doc',
  content: [{ type: 'paragraph' }],
});
