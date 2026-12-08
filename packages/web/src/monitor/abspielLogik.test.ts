import { describe, expect, it } from 'vitest';
import type { MonitorAnzeigeEintragDto } from '@c4/shared';
import { dauerMs, mischen, naechstePosition, rundeBilden } from './abspielLogik';

const e = (id: string, dauerS = 10): MonitorAnzeigeEintragDto => ({
  id,
  art: 'bild',
  bildUrl: null,
  qr: null,
  dauerS,
});
const liste = [e('a'), e('b'), e('c'), e('d')];

describe('mischen', () => {
  it('keeps all entries and does not change the input', () => {
    const eingabe = ['a', 'b', 'c', 'd'];
    const gemischt = mischen(eingabe, () => 0.3);
    expect([...gemischt].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(eingabe).toEqual(['a', 'b', 'c', 'd']);
  });

  it('is deterministic for a given random source', () => {
    expect(mischen([1, 2, 3], () => 0)).toEqual([2, 3, 1]);
  });
});

describe('rundeBilden', () => {
  it('keeps the order in mode reihenfolge', () => {
    expect(rundeBilden(liste, 'reihenfolge', 'a').map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('shuffles in mode zufall and contains every entry once', () => {
    const runde = rundeBilden(liste, 'zufall', null, () => 0.5);
    expect(runde.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('does not start with the entry that ended the previous round', () => {
    for (const letzte of ['a', 'b', 'c', 'd']) {
      for (const z of [0, 0.4, 0.99]) {
        expect(rundeBilden(liste, 'zufall', letzte, () => z)[0]!.id).not.toBe(letzte);
      }
    }
  });

  it('handles a single entry', () => {
    expect(rundeBilden([e('a')], 'zufall', 'a').map((x) => x.id)).toEqual(['a']);
  });
});

describe('naechstePosition', () => {
  it('advances and wraps around with a new round', () => {
    expect(naechstePosition(0, 3)).toEqual({ position: 1, neueRunde: false });
    expect(naechstePosition(2, 3)).toEqual({ position: 0, neueRunde: true });
    expect(naechstePosition(0, 1)).toEqual({ position: 0, neueRunde: true });
  });
});

describe('dauerMs', () => {
  it('converts seconds and enforces a minimum', () => {
    expect(dauerMs(e('a', 7))).toBe(7000);
    expect(dauerMs(e('a', 0))).toBe(1000);
  });
});
