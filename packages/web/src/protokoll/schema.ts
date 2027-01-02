import { Extension, mergeAttributes, Node } from '@tiptap/react';
import { ListItem } from '@tiptap/extension-list';
import { Plugin, PluginKey, Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import {
  BAUSTEIN_TYPEN,
  BILD_TYP,
  PROTOKOLL_ABSCHNITTE,
  istVerschachtelbar,
  type ProtokollAbschnitt,
} from '@c4/shared';
import { zitatInPunktVerlassen } from './einfuegen';
import { mausFokusPlugin } from './formular';

// Document structure of the minutes: four fixed sections, each holding text blocks and Bausteine.

export const ABSCHNITT_TITEL: Record<ProtokollAbschnitt, string> = {
  vergangenes: 'Vergangenes',
  gegenwaertiges: 'Gegenwärtiges',
  zukuenftiges: 'Zukünftiges',
  sonstiges: 'Sonstiges',
};

const istAbschnittArt = (art: unknown): art is ProtokollAbschnitt =>
  (PROTOKOLL_ABSCHNITTE as readonly string[]).includes(art as string);

const blockPunktKey = new PluginKey<DecorationSet>('blockPunkt');

/** Whether the list item is an empty paragraph followed by a block (not by a paragraph or a list). */
export function istBlockPunktKnoten(item: PmNode): boolean {
  if (item.type.name !== 'listItem' || item.childCount < 2) return false;
  const erstes = item.child(0);
  const zweites = item.child(1).type.name;
  return (
    erstes.type.name === 'paragraph' &&
    erstes.content.size === 0 &&
    zweites !== 'paragraph' &&
    zweites !== 'bulletList' &&
    zweites !== 'orderedList'
  );
}

export function blockPunkte(doc: PmNode): DecorationSet {
  const dekorationen: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (istBlockPunktKnoten(node)) {
      dekorationen.push(Decoration.node(pos, pos + node.nodeSize, { class: 'pk-ohne-punkt' }));
    }
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, dekorationen);
}

/**
 * A list item: its text, then further blocks and nested lists, and also the nestable Bausteine (votes,
 * erscheint / geht, Todo, Thema) and quotes: a Baustein inserted from a list item becomes a child of the
 * previous item (see `einfuegeStelle`). Whether a Baustein may stand there is the insertion's and the
 * validation's job (`protokollDokumentPruefen`), not the schema's.
 */
export const ListenPunkt = ListItem.extend({
  content: 'paragraph (block | notizbaustein | thema)*',

  addProseMirrorPlugins() {
    return [
      // Marks the items that only carry a block (empty first line, then a Baustein or quote): the CSS hides
      // their bullet and the empty line. A decoration instead of a DOM selector, so it does not depend on
      // how the node views render.
      new Plugin({
        key: blockPunktKey,
        state: {
          init: (_config, state) => blockPunkte(state.doc),
          apply: (tr, alt) => (tr.docChanged ? blockPunkte(tr.doc) : alt),
        },
        props: { decorations: (state) => blockPunktKey.getState(state) },
      }),
    ];
  },

  addKeyboardShortcuts() {
    const eltern = this.parent?.() ?? {};
    return {
      ...eltern,
      // Enter on the empty last line of a quote in a list item continues in the next item (same level).
      Enter: (args) => {
        const tr = zitatInPunktVerlassen(this.editor.state);
        if (tr) {
          this.editor.view.dispatch(tr);
          return true;
        }
        return eltern.Enter?.(args) ?? false;
      },
    };
  },
});

/** The document is exactly the four sections (old documents get an empty "Sonstiges" on loading). */
export const ProtokollDokumentKnoten = Node.create({
  name: 'doc',
  topNode: true,
  content: 'abschnitt{4}',
});

/**
 * The cursor for a click on the heading of the section at `pos`: its first own line of text, so that what is
 * inserted there belongs to the section and not to the notes of a Baustein. Without one: the nearest place.
 */
export function abschnittCursor(doc: PmNode, pos: number): Selection {
  const abschnitt = doc.nodeAt(pos);
  let kind = pos + 1;
  for (let i = 0; abschnitt && i < abschnitt.childCount; i++) {
    if (abschnitt.child(i).isTextblock) return TextSelection.create(doc, kind + 1);
    kind += abschnitt.child(i).nodeSize;
  }
  return Selection.near(doc.resolve(pos + 1));
}

/**
 * A click on a section heading. The heading is not part of the text, so the browser would only focus the
 * editor and leave the cursor where it was (at first: the document start, i.e. "Vergangenes").
 */
function titelKlick(view: EditorView, event: MouseEvent): boolean {
  if (!view.editable || event.button !== 0 || !(event.target instanceof Element)) return false;
  const titel = event.target.closest('.protokoll-abschnitt-titel');
  const inhalt = titel?.parentElement?.querySelector(':scope > .protokoll-abschnitt-inhalt');
  if (!inhalt || !view.dom.contains(inhalt)) return false;
  event.preventDefault();
  const pos = view.state.doc.resolve(view.posAtDOM(inhalt, 0)).before(1);
  view.dispatch(view.state.tr.setSelection(abschnittCursor(view.state.doc, pos)));
  view.focus();
  return true;
}

/**
 * One fixed section. Its heading is rendered by `renderHTML` outside of the content hole, so it is not
 * part of the text. `isolating` keeps joins (Backspace/Delete at a boundary) and lifts from crossing it.
 */
export const AbschnittKnoten = Node.create({
  name: 'abschnitt',
  content: '(block | thema | bild)+',
  isolating: true,
  selectable: false,
  draggable: false,
  defining: true,

  addProseMirrorPlugins() {
    return [new Plugin({ props: { handleDOMEvents: { mousedown: titelKlick } } })];
  },

  addAttributes() {
    return {
      art: {
        default: 'vergangenes',
        parseHTML: (el) => el.getAttribute('data-art'),
        renderHTML: (attrs) => ({ 'data-art': attrs.art as string }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'section[data-art]', contentElement: '.protokoll-abschnitt-inhalt' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const art = node.attrs.art as unknown;
    return [
      'section',
      mergeAttributes(HTMLAttributes, { class: 'protokoll-abschnitt' }),
      [
        'div',
        {
          class: 'protokoll-abschnitt-titel',
          contenteditable: 'false',
          role: 'heading',
          'aria-level': '2',
        },
        istAbschnittArt(art) ? ABSCHNITT_TITEL[art] : '',
      ],
      ['div', { class: 'protokoll-abschnitt-inhalt' }, 0],
    ];
  },
});

/** Whether the document still has the four sections in the fixed order. */
export function abschnitteIntakt(doc: PmNode): boolean {
  if (doc.childCount !== PROTOKOLL_ABSCHNITTE.length) return false;
  for (let i = 0; i < doc.childCount; i++) {
    const kind = doc.child(i);
    if (kind.type.name !== 'abschnitt' || kind.attrs.art !== PROTOKOLL_ABSCHNITTE[i]) return false;
  }
  return true;
}

/**
 * Adds an empty paragraph to every section that does not end with a text block, and to every Baustein
 * whose free text ends with an Abstimmung / Meinungsbild / Wahl / Thema (a place to type after it). Returns whether it did.
 */
export function absatzAmEndeEinfuegen(tr: Transaction): boolean {
  const stellen: number[] = [];
  tr.doc.descendants((node, pos) => {
    if (node.type.name === 'abschnitt') {
      if (!node.lastChild?.isTextblock) stellen.push(pos + node.nodeSize - 1);
    } else if (
      node.type.name !== 'listItem' &&
      node.lastChild &&
      (istVerschachtelbar(node.lastChild.type.name) || node.lastChild.type.name === BILD_TYP)
    ) {
      stellen.push(pos + node.nodeSize - 1);
    }
    return true;
  });
  // Bottom up, so the earlier positions stay valid.
  for (const pos of stellen.sort((a, b) => b - a)) {
    tr.insert(pos, tr.doc.type.schema.nodes.paragraph!.create());
  }
  return stellen.length > 0;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bausteinNamen = new Set<string>(BAUSTEIN_TYPEN);
const key = new PluginKey('protokollAbsicherung');

/**
 * Tab never leaves the Notizen: it indents a list item or does nothing, Shift+Tab outdents or does
 * nothing. Low priority, so the Slash/@ popup (Tab picks an entry) and the list item's own handling win.
 */
export const NotizenTabulator = Extension.create({
  name: 'notizenTabulator',
  priority: 10,

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        this.editor.commands.sinkListItem('listItem');
        return true;
      },
      'Shift-Tab': () => {
        this.editor.commands.liftListItem('listItem');
        return true;
      },
    };
  },
});

/**
 * Safeguards of the structure:
 * - Backspace/Delete over a selection that spans sections only empties them (`addKeyboardShortcuts`).
 * - `filterTransaction` rejects every change that would remove, merge, reorder or re-label a section
 *   (Backspace/Delete at a boundary, select-all + delete, paste over several sections).
 * - `appendTransaction` keeps an empty paragraph at the end of every section (a place to type after a
 *   Baustein) and gives Bausteine a fresh id when it is missing or duplicated (copy and paste).
 */
export const ProtokollAbsicherung = Extension.create({
  name: 'protokollAbsicherung',

  addExtensions() {
    return [NotizenTabulator];
  },

  addKeyboardShortcuts() {
    // A selection over several sections (select all) is deleted section by section, so the sections
    // survive and just lose the selected content.
    const loeschen = () =>
      this.editor.commands.command(({ state, tr, dispatch }) => {
        const { from, to, empty } = state.selection;
        if (empty || state.doc.resolve(from).index(0) === state.doc.resolve(to).index(0))
          return false;
        const bereiche: [number, number][] = [];
        state.doc.forEach((abschnitt, pos) => {
          const von = Math.max(from, pos + 1);
          const bis = Math.min(to, pos + abschnitt.nodeSize - 1);
          if (von < bis) bereiche.push([von, bis]);
        });
        // Bottom up, so the earlier positions stay valid.
        for (const [von, bis] of bereiche.reverse()) tr.delete(von, bis);
        tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size))));
        dispatch?.(tr.scrollIntoView());
        return true;
      });
    return { Backspace: loeschen, Delete: loeschen };
  },

  addProseMirrorPlugins() {
    return [
      mausFokusPlugin(),
      new Plugin({
        key,
        filterTransaction: (tr) => !tr.docChanged || abschnitteIntakt(tr.doc),
        appendTransaction: (transactions, _alt, state) => {
          if (!transactions.some((t) => t.docChanged)) return null;
          const tr = state.tr;
          const gesehen = new Set<string>();
          state.doc.descendants((node, pos) => {
            if (!bausteinNamen.has(node.type.name)) return;
            const id: unknown = node.attrs.id;
            if (typeof id === 'string' && GUID.test(id) && !gesehen.has(id)) {
              gesehen.add(id);
              return;
            }
            const neu = globalThis.crypto.randomUUID();
            gesehen.add(neu);
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: neu });
          });
          absatzAmEndeEinfuegen(tr);
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});
