import { describe, expect, it } from 'vitest';
import { zielZelle } from './zielZelle';

const alles = { start: 0, ende: 2, laenge: 2 };
const amAnfang = { start: 0, ende: 0, laenge: 2 };
const amEnde = { start: 2, ende: 2, laenge: 2 };
const mitte = { start: 1, ende: 1, laenge: 2 };

describe('zielZelle', () => {
  it('moves up and down in the same column, whatever the cursor does', () => {
    expect(zielZelle('ArrowDown', [0, 1], 3, 2, mitte)).toEqual([1, 1]);
    expect(zielZelle('ArrowUp', [2, 0], 3, 2, mitte)).toEqual([1, 0]);
  });

  it('stays at the first and last row', () => {
    expect(zielZelle('ArrowUp', [0, 0], 3, 2, alles)).toBe('bleiben');
    expect(zielZelle('ArrowDown', [2, 0], 3, 2, alles)).toBe('bleiben');
  });

  it('moves to the neighbour column from a selected field or from the matching edge', () => {
    expect(zielZelle('ArrowRight', [1, 0], 3, 2, alles)).toEqual([1, 1]);
    expect(zielZelle('ArrowRight', [1, 0], 3, 2, amEnde)).toEqual([1, 1]);
    expect(zielZelle('ArrowLeft', [1, 1], 3, 2, amAnfang)).toEqual([1, 0]);
    expect(zielZelle('ArrowLeft', [1, 1], 3, 2, { start: 0, ende: 0, laenge: 0 })).toEqual([1, 0]);
  });

  it('leaves the cursor movement alone otherwise', () => {
    expect(zielZelle('ArrowRight', [1, 0], 3, 2, amAnfang)).toBeNull();
    expect(zielZelle('ArrowLeft', [1, 1], 3, 2, amEnde)).toBeNull();
    expect(zielZelle('ArrowLeft', [1, 1], 3, 2, mitte)).toBeNull();
    expect(zielZelle('ArrowLeft', [1, 0], 3, 2, alles)).toBeNull();
    expect(zielZelle('ArrowRight', [1, 0], 3, 1, alles)).toBeNull();
    expect(zielZelle('Enter', [1, 0], 3, 2, alles)).toBeNull();
  });
});
