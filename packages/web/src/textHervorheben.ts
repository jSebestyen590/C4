import { trefferBereiche } from '@c4/shared';
import './textHervorheben.css';

/** Name of the highlight (`::highlight(protokoll-treffer)` in `textHervorheben.css`). */
export const TREFFER_HIGHLIGHT = 'protokoll-treffer';

/** Name of the highlight of the current hit (`::highlight(protokoll-treffer-aktiv)`), drawn over the others. */
export const TREFFER_AKTIV_HIGHLIGHT = 'protokoll-treffer-aktiv';

const BLOCK = 'p,li,h1,h2,h3,h4,h5,h6,div,section,td,th,tr,blockquote,pre,br';

export interface TrefferOptionen {
  /**
   * Where a space is inserted between two text nodes in the joined text, so words do not stick
   * together: `'block'` (default) at block boundaries, `'knoten'` between every two text nodes (the
   * items of a PDF text layer; the archive index joins the items with a space too).
   */
  trenner?: 'block' | 'knoten';
}

/**
 * Ranges of all hits of the search terms in the text of `container` (same rules as the search:
 * umlauts, case, word-start prefix, phrases). The text nodes are joined into one text, so a hit may
 * span several nodes (marks, mentions, PDF text spans). Fuzzy hits that do not occur literally are
 * not marked.
 */
export function trefferRanges(
  container: Element,
  begriffe: readonly string[],
  optionen: TrefferOptionen = {},
): Range[] {
  const ranges: Range[] = [];
  if (begriffe.every((b) => b.trim() === '')) return ranges;
  const knoten: { node: Text; start: number }[] = [];
  let text = '';
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let letzterBlock: Element | null = null;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const block = n.parentElement?.closest(BLOCK) ?? null;
    if (knoten.length > 0 && (optionen.trenner === 'knoten' || block !== letzterBlock)) text += ' ';
    letzterBlock = block;
    knoten.push({ node: n, start: text.length });
    text += n.data;
  }
  // Offset in the joined text -> position in a node; offsets in a separator move to the next
  // node (start) or the previous one (end).
  const position = (offset: number, ende: boolean): [Text, number] | null => {
    for (let i = knoten.length - 1; i >= 0; i--) {
      const k = knoten[i]!;
      if (offset >= k.start) {
        const innen = offset - k.start;
        if (innen <= k.node.data.length && (ende || innen < k.node.data.length))
          return [k.node, innen];
        if (ende) return [k.node, k.node.data.length];
        const naechster = knoten[i + 1];
        return naechster ? [naechster.node, 0] : null;
      }
    }
    return null;
  };
  for (const [start, ende] of trefferBereiche(text, begriffe)) {
    const von = position(start, false);
    const bis = position(ende, true);
    if (!von || !bis) continue;
    const range = document.createRange();
    range.setStart(von[0], von[1]);
    range.setEnd(bis[0], bis[1]);
    ranges.push(range);
  }
  return ranges;
}

/** Scrolls the element around a range into view. */
export function zuRangeScrollen(range: Range): void {
  const el = range.startContainer.parentElement;
  el?.scrollIntoView({ block: 'center' });
}

/**
 * Marks the hits in `container` with the CSS Custom Highlight API (without the API nothing is marked)
 * and returns the ranges (empty without hits) plus a function that removes the marking again.
 */
export function textHervorheben(
  container: Element,
  begriffe: readonly string[],
  optionen?: TrefferOptionen,
): { ranges: Range[]; aufraeumen: () => void } {
  const ranges = trefferRanges(container, begriffe, optionen);
  const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined;
  if (registry && typeof Highlight !== 'undefined' && ranges.length > 0) {
    const vorher = registry.get(TREFFER_HIGHLIGHT);
    const neu = new Highlight();
    // Several containers (e.g. the pages of a PDF) share one highlight: add to it.
    if (vorher) for (const r of vorher) neu.add(r);
    for (const r of ranges) neu.add(r);
    registry.set(TREFFER_HIGHLIGHT, neu);
  }
  return {
    ranges,
    aufraeumen: () => {
      const hl = registry?.get(TREFFER_HIGHLIGHT);
      if (!hl) return;
      for (const r of ranges) hl.delete(r);
      if (hl.size === 0) registry?.delete(TREFFER_HIGHLIGHT);
    },
  };
}

/**
 * Marks one range as the current hit (stronger than the others) and returns a function that removes
 * the marking. Without the Highlight API nothing is marked.
 */
export function aktiveStelleMarkieren(range: Range): () => void {
  const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined;
  if (!registry || typeof Highlight === 'undefined') return () => {};
  const hl = new Highlight(range);
  hl.priority = 1;
  registry.set(TREFFER_AKTIV_HIGHLIGHT, hl);
  return () => {
    if (registry.get(TREFFER_AKTIV_HIGHLIGHT) === hl) registry.delete(TREFFER_AKTIV_HIGHLIGHT);
  };
}
