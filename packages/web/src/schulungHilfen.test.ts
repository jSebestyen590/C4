import { describe, expect, it } from 'vitest';
import type { TeilnahmeDto } from '@c4/shared';
import { abschlussAuswahl, abschlussKandidaten } from './schulungHilfen';

const t = (sub: string, zustand: 'teilnahme' | 'absage'): TeilnahmeDto =>
  ({
    person: { art: 'mitglied', sub, username: sub },
    zustand,
    eingeladen: true,
  }) as unknown as TeilnahmeDto;

describe('abschlussKandidaten', () => {
  it('keeps participants only, sorted, without the already listed', () => {
    const liste = [t('c', 'teilnahme'), t('a', 'teilnahme'), t('b', 'absage'), t('d', 'teilnahme')];
    const r = abschlussKandidaten(liste, new Set(['d']), (p) => (p as { sub: string }).sub);
    expect(r.map((p) => p.sub)).toEqual(['a', 'c']);
  });

  it('leaves out deactivated members', () => {
    const liste = [t('a', 'teilnahme'), t('b', 'teilnahme')];
    const r = abschlussKandidaten(
      liste,
      new Set(),
      (p) => (p as { sub: string }).sub,
      (s) => s === 'b',
    );
    expect(r.map((p) => p.sub)).toEqual(['b']);
  });
});

describe('abschlussAuswahl', () => {
  it('merges without duplicates', () => {
    expect(abschlussAuswahl(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });
});
