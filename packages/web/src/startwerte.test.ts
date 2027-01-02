import { describe, expect, it } from 'vitest';
import { istGeaendert } from './startwerte';

describe('istGeaendert', () => {
  it('erkennt gleiche und geänderte Werte', () => {
    expect(istGeaendert({ a: 'x', b: [1, 2] }, { a: 'x', b: [1, 2] })).toBe(false);
    expect(istGeaendert({ a: 'x' }, { a: 'y' })).toBe(true);
    expect(istGeaendert({ b: [1, 2] }, { b: [1] })).toBe(true);
  });

  it('behandelt Zahl und Zahl-String als gleich', () => {
    expect(istGeaendert({ n: 5 }, { n: '5' })).toBe(false);
    expect(istGeaendert({ n: '5' }, { n: 5 })).toBe(false);
    expect(istGeaendert({ n: 6 }, { n: '5' })).toBe(true);
  });

  it('lässt Text mit führender Null und leeren Text unverändert unterscheidbar', () => {
    expect(istGeaendert({ t: '01' }, { t: '1' })).toBe(true);
    expect(istGeaendert({ t: '' }, { t: '0' })).toBe(true);
  });
});
