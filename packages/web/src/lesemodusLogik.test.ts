import { describe, expect, it } from 'vitest';
import { schrittKlemmen, wischRichtung } from './lesemodusLogik';

describe('schrittKlemmen', () => {
  it('keeps valid values', () => expect(schrittKlemmen('3', 5)).toBe(3));
  it('clamps too large and too small', () => {
    expect(schrittKlemmen('9', 5)).toBe(5);
    expect(schrittKlemmen('0', 5)).toBe(1);
    expect(schrittKlemmen('-2', 5)).toBe(1);
  });
  it('falls back to 1 for invalid input', () => {
    expect(schrittKlemmen(null, 5)).toBe(1);
    expect(schrittKlemmen('abc', 5)).toBe(1);
    expect(schrittKlemmen('2', 0)).toBe(1);
  });
});

describe('wischRichtung', () => {
  it('detects left and right swipes', () => {
    expect(wischRichtung(-80, 10)).toBe(1);
    expect(wischRichtung(80, -10)).toBe(-1);
  });
  it('ignores short or vertical moves', () => {
    expect(wischRichtung(-30, 0)).toBe(0);
    expect(wischRichtung(-80, 70)).toBe(0);
  });
});
