import { describe, expect, it } from 'vitest';
import { csvAlsDatensaetze, csvParsen, csvSchreiben } from './csv';

describe('csvParsen', () => {
  it('liest Quotes, Kommas und Zeilenumbrüche in Feldern', () => {
    const text = 'a,b,c\r\n1,"x, y","Zeile 1\nZeile 2"\r\n"mit ""Quote""",,3\r\n';
    expect(csvParsen(text)).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'Zeile 1\nZeile 2'],
      ['mit "Quote"', '', '3'],
    ]);
  });

  it('entfernt die BOM und liest ; als Trenner', () => {
    expect(csvParsen('﻿a;b\n1;2', ';')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('macht aus der Kopfzeile Spaltennamen und überspringt Leerzeilen', () => {
    expect(csvAlsDatensaetze('x,y\n1,2\n\n3,4\n')).toEqual([
      { x: '1', y: '2' },
      { x: '3', y: '4' },
    ]);
  });
});

describe('csvSchreiben', () => {
  it('schreibt BOM, ; und quotet nur wo nötig', () => {
    const out = csvSchreiben(
      ['a', 'b'],
      [
        { a: 'x;y', b: 'Zeile\n2' },
        { a: 'sag "hi"', b: 'ok' },
      ],
    );
    expect(out.startsWith('﻿')).toBe(true);
    expect(out).toBe('﻿a;b\r\n"x;y";"Zeile\n2"\r\n"sag ""hi""";ok\r\n');
  });

  it('übersteht eine Runde Schreiben und Lesen', () => {
    const zeilen = [{ a: 'Ä, ö;ü', b: 'm\nn "q"' }];
    expect(csvAlsDatensaetze(csvSchreiben(['a', 'b'], zeilen), ';')).toEqual(zeilen);
  });
});
