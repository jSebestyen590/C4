import { describe, expect, it } from 'vitest';
import { monitorPlaylist, type PlaylistRessource } from './monitorPlaylist';

const jetzt = new Date('2026-06-10T12:00:00Z');
const res = (id: string, typId: string, extra: Partial<PlaylistRessource> = {}) => ({
  id,
  typId,
  startAm: null,
  ablaufAm: null,
  erstelltAm: new Date(`2026-01-0${id.length}T00:00:00Z`),
  ...extra,
});
const plan = { standardDauerS: 10 };
const ids = (l: ReturnType<typeof monitorPlaylist>) => l.map((e) => e.ressource.id);

describe('monitorPlaylist', () => {
  it('expands a type to all of its resources, oldest first', () => {
    const rs = [
      res('bb', 't1', { erstelltAm: new Date('2026-02-01') }),
      res('a', 't1'),
      res('c', 't2'),
    ];
    const l = monitorPlaylist(
      plan,
      [{ typId: 't1', ressourceId: null, dauerS: null }],
      rs,
      new Set(),
      jetzt,
    );
    expect(ids(l)).toEqual(['a', 'bb']);
  });

  it('keeps single resources in the order of the plan', () => {
    const rs = [res('a', 't1'), res('bb', 't1')];
    const l = monitorPlaylist(
      plan,
      [
        { typId: null, ressourceId: 'bb', dauerS: null },
        { typId: null, ressourceId: 'a', dauerS: null },
      ],
      rs,
      new Set(),
      jetzt,
    );
    expect(ids(l)).toEqual(['bb', 'a']);
  });

  it('drops resources that are not valid yet or expired', () => {
    const rs = [
      res('a', 't1', { startAm: new Date('2026-06-11T00:00:00Z') }),
      res('bb', 't1', { ablaufAm: new Date('2026-06-09T21:59:59Z') }),
      res('ccc', 't1', {
        startAm: new Date('2026-06-01T00:00:00Z'),
        ablaufAm: new Date('2026-06-30T00:00:00Z'),
      }),
    ];
    const l = monitorPlaylist(
      plan,
      [{ typId: 't1', ressourceId: null, dauerS: null }],
      rs,
      new Set(),
      jetzt,
    );
    expect(ids(l)).toEqual(['ccc']);
  });

  it('removes duplicates, the first position wins', () => {
    const rs = [res('a', 't1'), res('bb', 't2')];
    const l = monitorPlaylist(
      plan,
      [
        { typId: null, ressourceId: 'bb', dauerS: 5 },
        { typId: 't1', ressourceId: null, dauerS: null },
        { typId: 't2', ressourceId: null, dauerS: 30 },
        { typId: null, ressourceId: 'a', dauerS: 99 },
      ],
      rs,
      new Set(),
      jetzt,
    );
    expect(l.map((e) => [e.ressource.id, e.dauerS])).toEqual([
      ['bb', 5],
      ['a', 10],
    ]);
  });

  it('skips resources of archived types, also as single entries', () => {
    const rs = [res('a', 't1'), res('bb', 't2')];
    const l = monitorPlaylist(
      plan,
      [
        { typId: 't1', ressourceId: null, dauerS: null },
        { typId: null, ressourceId: 'bb', dauerS: null },
      ],
      rs,
      new Set(['t1']),
      jetzt,
    );
    expect(ids(l)).toEqual(['bb']);
  });

  it('falls back to the standard duration', () => {
    const l = monitorPlaylist(
      { standardDauerS: 25 },
      [{ typId: null, ressourceId: 'a', dauerS: null }],
      [res('a', 't1')],
      new Set(),
      jetzt,
    );
    expect(l[0]?.dauerS).toBe(25);
  });

  it('ignores unknown resources and empty plans', () => {
    expect(monitorPlaylist(plan, [], [res('a', 't1')], new Set(), jetzt)).toEqual([]);
    expect(
      monitorPlaylist(
        plan,
        [{ typId: null, ressourceId: 'x', dauerS: null }],
        [],
        new Set(),
        jetzt,
      ),
    ).toEqual([]);
  });
});
