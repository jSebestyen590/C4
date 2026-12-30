import { describe, expect, it } from 'vitest';
import { regelText } from './eRechnungRegeln';

describe('regelText', () => {
  it('returns the German text of a known rule', () => {
    expect(regelText('BR-CO-15')).toContain('Gesamtbetrag mit Umsatzsteuer');
  });
  it('returns null for unknown rules and no code', () => {
    expect(regelText('BR-DE-99')).toBeNull();
    expect(regelText(undefined)).toBeNull();
    expect(regelText('')).toBeNull();
  });
});
