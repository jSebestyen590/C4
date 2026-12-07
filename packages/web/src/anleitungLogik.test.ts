import { describe, expect, it } from 'vitest';
import type { AnleitungInhalt, AnleitungListeEintrag } from '@c4/shared';
import { anleitungenFiltern, textVorschau } from './anleitungLogik';

const eintrag = (o: Partial<AnleitungListeEintrag>): AnleitungListeEintrag => ({
  id: '1',
  titel: 'Kaffeemaschine reinigen',
  beschreibung: null,
  schrittTitel: [],
  schrittAnzahl: 0,
  geaendertAm: '2026-01-01T00:00:00.000Z',
  geaendertVon: null,
  ...o,
});

describe('anleitungenFiltern', () => {
  const liste = [
    eintrag({ id: '1' }),
    eintrag({
      id: '2',
      titel: 'Zapfanlage',
      beschreibung: 'Bier zapfen',
      schrittTitel: ['Fass anschließen'],
    }),
  ];
  it('keeps everything for an empty search', () => {
    expect(anleitungenFiltern(liste, '  ')).toHaveLength(2);
  });
  it('searches title, description and step titles, all words, case-insensitive', () => {
    expect(anleitungenFiltern(liste, 'KAFFEE').map((a) => a.id)).toEqual(['1']);
    expect(anleitungenFiltern(liste, 'bier').map((a) => a.id)).toEqual(['2']);
    expect(anleitungenFiltern(liste, 'fass zapf').map((a) => a.id)).toEqual(['2']);
    expect(anleitungenFiltern(liste, 'fass kaffee')).toEqual([]);
  });
});

describe('textVorschau', () => {
  const doc: AnleitungInhalt = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Hallo' }] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Welt' }] }],
          },
        ],
      },
    ],
  };
  it('joins blocks with a space', () => {
    expect(textVorschau(doc)).toBe('Hallo Welt');
  });
  it('cuts long text', () => {
    expect(textVorschau(doc, 3)).toBe('Hal…');
  });
});
