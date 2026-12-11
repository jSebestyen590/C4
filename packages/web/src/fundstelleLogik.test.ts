import { describe, expect, it } from 'vitest';
import { ausschnittTeile, ortZeile } from './fundstelleLogik';

describe('ausschnittTeile', () => {
  it('markiert die Bereiche', () => {
    expect(ausschnittTeile('Der Haushalt 2026', [[4, 12]])).toEqual([
      { text: 'Der ', markiert: false },
      { text: 'Haushalt', markiert: true },
      { text: ' 2026', markiert: false },
    ]);
  });

  it('ignoriert ungültige und überlappende Bereiche', () => {
    expect(
      ausschnittTeile('abcdef', [
        [2, 4],
        [3, 5],
        [9, 12],
        [1, 1],
      ]),
    ).toEqual([
      { text: 'ab', markiert: false },
      { text: 'cd', markiert: true },
      { text: 'e', markiert: true },
      { text: 'f', markiert: false },
    ]);
  });

  it('gibt ohne Markierung den ganzen Text zurück', () => {
    expect(ausschnittTeile('abc', [])).toEqual([{ text: 'abc', markiert: false }]);
  });
});

describe('ortZeile', () => {
  it('zeigt nur den Ort ohne Pfad', () => {
    expect(ortZeile({ ort: 'Gegenwärtiges' })).toBe('Gegenwärtiges');
    expect(ortZeile({ ort: 'Kopf', pfad: [] })).toBe('Kopf');
  });

  it('hängt den Pfad der Gliederung an', () => {
    expect(ortZeile({ ort: 'Gegenwärtiges', pfad: ['Finanzen', 'Haushalt'] })).toBe(
      'Gegenwärtiges · Finanzen → Haushalt',
    );
  });
});
