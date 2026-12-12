// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { trefferRanges } from './textHervorheben';

const texte = (html: string, begriffe: string[], trenner?: 'knoten') => {
  const el = document.createElement('div');
  el.innerHTML = html;
  return trefferRanges(el, begriffe, { trenner }).map((r) => r.toString());
};

describe('trefferRanges', () => {
  it('finds hits ignoring case and umlauts, in several text nodes', () => {
    expect(
      texte('<p>Die Übergabe war gut.</p><p><b>ÜBERGABE</b> morgen, ubergabe</p>', ['übergabe']),
    ).toEqual(['Übergabe', 'ÜBERGABE', 'ubergabe']);
  });

  it('matches word starts (prefix) but not the middle of a word', () => {
    expect(texte('<p>Finanzen und Refinanzierung</p>', ['finanz'])).toEqual(['Finanz']);
  });

  it('finds a phrase within one text node', () => {
    expect(texte('<p>Der neue Vorstand tagt</p>', ['neue vorstand'])).toEqual(['neue Vorstand']);
  });

  it('finds a phrase across inline nodes and block boundaries', () => {
    expect(texte('<p>Der neue <b>Vor</b>stand tagt</p>', ['neue vorstand'])).toEqual([
      'neue Vorstand',
    ]);
    expect(texte('<p>Der neue</p><p>Vorstand</p>', ['neue vorstand'])).toEqual(['neueVorstand']);
  });

  it('joins PDF spans with a space', () => {
    expect(
      texte('<div><span>der neue</span><span>Vorstand</span></div>', ['neue vorstand'], 'knoten'),
    ).toEqual(['neueVorstand']);
  });

  it('returns nothing without terms or hits', () => {
    expect(texte('<p>Text</p>', [])).toEqual([]);
    expect(texte('<p>Text</p>', ['  '])).toEqual([]);
    expect(texte('<p>Text</p>', ['xyz'])).toEqual([]);
  });
});
