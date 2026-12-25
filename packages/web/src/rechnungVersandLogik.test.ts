import { describe, expect, it } from 'vitest';
import {
  adressenFehler,
  adressenNormalisieren,
  adressenTrennen,
  adressenUebernehmen,
  emailGueltig,
} from './rechnungVersandLogik';

describe('rechnungVersandLogik', () => {
  it('prüft E-Mail-Adressen', () => {
    expect(emailGueltig('a@b.de')).toBe(true);
    expect(emailGueltig('a@b')).toBe(false);
    expect(emailGueltig('a b@c.de')).toBe(false);
  });
  it('trennt bei Komma, Semikolon und Leerzeichen ohne Duplikate', () => {
    expect(adressenTrennen('a@b.de; c@d.de, A@b.de  e@f.de')).toEqual([
      'a@b.de',
      'c@d.de',
      'e@f.de',
    ]);
  });
  it('liefert Fehlertexte', () => {
    expect(adressenFehler([], true)).toMatch(/mindestens/);
    expect(adressenFehler([], false)).toBeNull();
    expect(adressenFehler(['x'], true)).toMatch(/x/);
    expect(adressenFehler(Array(11).fill('a@b.de'), false)).toMatch(/höchstens/);
  });
  describe('adressenUebernehmen', () => {
    it('lässt Text ohne Trenner im Feld', () => {
      expect(adressenUebernehmen(['a@b.de'], 'c@d')).toEqual({ adressen: ['a@b.de'], rest: 'c@d' });
    });
    it.each([',', ';', ' ', '\n'])('macht den Text bei Trenner %j sofort zum Eintrag', (t) => {
      expect(adressenUebernehmen([], `c@d.de${t}`)).toEqual({ adressen: ['c@d.de'], rest: '' });
    });
    it('behält den Rest nach dem letzten Trenner', () => {
      expect(adressenUebernehmen(['a@b.de'], 'c@d.de, e@f')).toEqual({
        adressen: ['a@b.de', 'c@d.de'],
        rest: 'e@f',
      });
    });
    it('trennt eingefügte Listen mit Zeilenumbrüchen ohne Duplikate', () => {
      expect(adressenUebernehmen(['A@b.de'], 'a@b.de\nc@d.de;e@f.de\r\nC@D.de\n')).toEqual({
        adressen: ['A@b.de', 'c@d.de', 'e@f.de'],
        rest: '',
      });
    });
    it('nimmt ungültige Adressen als Eintrag', () => {
      expect(adressenUebernehmen([], 'kaputt ').adressen).toEqual(['kaputt']);
    });
    it('ignoriert reine Trenner', () => {
      expect(adressenUebernehmen(['a@b.de'], ' , ')).toEqual({ adressen: ['a@b.de'], rest: '' });
    });
  });
  it('fasst Einträge zusammen', () => {
    expect(adressenNormalisieren(['a@b.de c@d.de', 'A@B.de'])).toEqual(['a@b.de', 'c@d.de']);
  });
});
