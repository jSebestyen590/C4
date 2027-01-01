// @vitest-environment jsdom
import { Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, describe, expect, it } from 'vitest';
import { bausteinErzeugen, type ProtokollKnoten } from '@c4/shared';
import { BAUSTEIN_KNOTEN } from './BausteinKnoten';
import { AbschnittKnoten, ListenPunkt, ProtokollDokumentKnoten } from './schema';

const absatz = (text?: string): ProtokollKnoten => ({
  type: 'paragraph',
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

function baue(gegenwaertiges: ProtokollKnoten[], editable = true) {
  const element = document.createElement('div');
  document.body.append(element);
  editor = new Editor({
    element,
    editable,
    extensions: [
      ProtokollDokumentKnoten,
      AbschnittKnoten,
      StarterKit.configure({ document: false, listItem: false }),
      ListenPunkt,
      ...BAUSTEIN_KNOTEN,
    ],
    content: {
      type: 'doc',
      content: ['vergangenes', 'gegenwaertiges', 'zukuenftiges', 'sonstiges'].map((art) => ({
        type: 'abschnitt',
        attrs: { art },
        content: art === 'gegenwaertiges' ? gegenwaertiges : [absatz()],
      })),
    },
  });
  return editor;
}

function klick(e: Editor, art: string) {
  e.view.dom
    .querySelector(`[data-art="${art}"] > .protokoll-abschnitt-titel`)!
    .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  return e.state.selection.$head;
}

describe('click on a section heading', () => {
  it('puts the cursor at the start of that section', () => {
    const e = baue([absatz('eins'), absatz('zwei')]);
    const $head = klick(e, 'gegenwaertiges');
    expect($head.node(1).attrs.art).toBe('gegenwaertiges');
    expect($head.parent.textContent).toBe('eins');
    expect($head.parentOffset).toBe(0);
    expect(klick(e, 'sonstiges').node(1).attrs.art).toBe('sonstiges');
  });

  it('skips the notes of a Baustein at the top of the section', () => {
    const thema = bausteinErzeugen('bausteinThema', undefined, [absatz('Notiz')]);
    const $head = klick(baue([thema, absatz('danach')]), 'gegenwaertiges');
    expect($head.depth).toBe(2);
    expect($head.parent.textContent).toBe('danach');
  });

  it('does nothing in a read-only document', () => {
    // ProseMirror's own mousedown handling runs then; jsdom has no layout.
    document.elementFromPoint = () => null;
    const e = baue([absatz('eins')], false);
    const vorher = e.state.selection.head;
    expect(klick(e, 'gegenwaertiges').pos).toBe(vorher);
  });
});
