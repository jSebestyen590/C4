import { describe, expect, it } from 'vitest';
import { adressenFehler, adressenTrennen, emailGueltig } from './rechnungVersandLogik';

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
});
