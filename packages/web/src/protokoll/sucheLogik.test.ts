import { describe, expect, it } from 'vitest';
import type { ProtokollListeAntwort } from '@c4/shared';
import { jahrBereichAnpassen, protokollJahre, startStelle, stelleWechseln } from './sucheLogik';

describe('protokollJahre', () => {
  it('collects years of closed app protocols and archive entries, newest first, without duplicates', () => {
    const liste = {
      protokolle: [
        { status: 'abgeschlossen', beginn: '2024-03-01T18:00:00Z' },
        { status: 'entwurf', beginn: '2026-03-01T18:00:00Z' },
        { status: 'abgeschlossen', beginn: '2024-05-01T18:00:00Z' },
      ],
      archiv: [{ datum: '2009-01-02' }, { datum: '2015-06-07' }],
    } as unknown as ProtokollListeAntwort;
    expect(protokollJahre(liste)).toEqual(['2024', '2015', '2009']);
  });

  it('keeps years from the URL and ignores invalid ones', () => {
    expect(protokollJahre(undefined, ['2020', 'x', ''])).toEqual(['2020']);
  });
});

describe('jahrBereichAnpassen', () => {
  it('moves Bis up when Von is set above it', () => {
    expect(jahrBereichAnpassen({ von: '', bis: '2015' }, { von: '2020' })).toEqual({
      von: '2020',
      bis: '2020',
    });
  });
  it('moves Von down when Bis is set below it', () => {
    expect(jahrBereichAnpassen({ von: '2018', bis: '' }, { bis: '2010' })).toEqual({
      von: '2010',
      bis: '2010',
    });
  });
  it('leaves a valid or incomplete range alone and allows clearing', () => {
    expect(jahrBereichAnpassen({ von: '2010', bis: '2020' }, { von: '2012' })).toEqual({
      von: '2012',
      bis: '2020',
    });
    expect(jahrBereichAnpassen({ von: '2010', bis: '2020' }, { bis: '' })).toEqual({
      von: '2010',
      bis: '',
    });
  });
});

describe('startStelle / stelleWechseln', () => {
  it('finds the first hit in the Fundstelle, else 0', () => {
    const stellen = [{ seite: 1 }, { seite: 2 }, { seite: 2 }, { seite: 3 }];
    expect(startStelle(stellen, (s) => s.seite === 2)).toBe(1);
    expect(startStelle(stellen, (s) => s.seite === 9)).toBe(0);
    expect(startStelle([], () => true)).toBe(0);
  });
  it('clamps at both ends', () => {
    expect(stelleWechseln(0, 3, -1)).toBe(0);
    expect(stelleWechseln(0, 3, 1)).toBe(1);
    expect(stelleWechseln(2, 3, 1)).toBe(2);
    expect(stelleWechseln(0, 0, 1)).toBe(0);
  });
});
