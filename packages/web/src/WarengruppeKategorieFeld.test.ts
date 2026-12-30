import { describe, expect, it } from 'vitest';
import { kategorieGeaendert } from './WarengruppeKategorieFeld';
import { erbtVon } from './WarengruppeKategorieDialog';

describe('kategorieGeaendert', () => {
  it('is false for the same value and true otherwise', () => {
    expect(kategorieGeaendert(null, null)).toBe(false);
    expect(kategorieGeaendert('a', 'a')).toBe(false);
    expect(kategorieGeaendert('a', null)).toBe(true);
    expect(kategorieGeaendert(null, 'a')).toBe(true);
  });
});

describe('erbtVon', () => {
  const g = (id: string, parentId: string | null, kategorieId: string | null) =>
    ({ id, parentId, name: id, kategorieId }) as never;
  const alle = [g('w', null, 'k'), g('x', 'w', null), g('y', 'x', null)];
  it('finds the nearest ancestor with its own Kategorie', () => {
    expect(erbtVon({ parentId: 'y' }, alle)).toBe('w');
    expect(erbtVon({ parentId: 'w' }, alle)).toBe('w');
    expect(erbtVon({ parentId: null }, alle)).toBeNull();
  });
});
