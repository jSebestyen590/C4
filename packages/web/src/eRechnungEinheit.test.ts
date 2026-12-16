import { describe, expect, it } from 'vitest';
import { einheitText } from './eRechnungEinheit';

describe('einheitText', () => {
  it('uses the singular only for exactly 1', () => {
    expect(einheitText('XBC', 1000)).toBe('Kasten');
    expect(einheitText('XBC', 6000)).toBe('Kästen');
    expect(einheitText('XBC', 500)).toBe('Kästen');
    expect(einheitText('XBC', 0)).toBe('Kästen');
    expect(einheitText('XBO', 1000)).toBe('Flasche');
    expect(einheitText('XBO', 12000)).toBe('Flaschen');
  });

  it('keeps unknown codes and handles none', () => {
    expect(einheitText('ZZZ', 1000)).toBe('ZZZ');
    expect(einheitText(null, 1000)).toBe('');
  });
});
