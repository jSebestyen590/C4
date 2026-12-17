import { describe, expect, it } from 'vitest';
import { auswahlSortiert } from './BetragAuswahl';

describe('auswahlSortiert', () => {
  const pool = [
    { bezeichnung: 'Bier Mitglied', betragCent: 110 },
    { bezeichnung: 'Bier extern', betragCent: 150 },
  ];
  const alt = { bezeichnung: 'Alt', betragCent: 90 };

  it('orders by the list, stale buttons at the end', () => {
    const gewaehlt = new Set(['Bier extern|150', 'Alt|90', 'Bier Mitglied|110']);
    expect(auswahlSortiert(pool, [alt], gewaehlt)).toEqual([...pool, alt]);
  });

  it('drops deselected and unknown buttons', () => {
    expect(auswahlSortiert(pool, [alt], new Set(['Bier extern|150']))).toEqual([pool[1]]);
  });
});
