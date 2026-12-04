import { describe, expect, it } from 'vitest';
import { kindAktiv, navSichtbar, pfadAktiv, type NavDefinition } from './navigation';

const gruppe = (protokolle: boolean, themen: boolean): NavDefinition<string> => ({
  label: 'Sitzungen',
  icon: 'i',
  show: true,
  kinder: [
    { to: '/protokolle', label: 'Protokolle', icon: 'p', show: protokolle },
    { to: '/themen', label: 'Themen', icon: 't', show: themen },
  ],
});

describe('pfadAktiv', () => {
  it('matches the page and pages below it, not a longer name', () => {
    expect(pfadAktiv('/themen', '/themen')).toBe(true);
    expect(pfadAktiv('/themen/abc', '/themen')).toBe(true);
    expect(pfadAktiv('/themenx', '/themen')).toBe(false);
    expect(pfadAktiv('/themen', '/')).toBe(false);
    expect(pfadAktiv('/', '/')).toBe(true);
  });
});

describe('navSichtbar', () => {
  it('keeps both children and links the group to the first one', () => {
    const [g] = navSichtbar([gruppe(true, true)]);
    expect(g?.to).toBe('/protokolle');
    expect(g?.kinder?.map((k) => k.label)).toEqual(['Protokolle', 'Themen']);
  });

  it('drops a group without visible children and hidden plain links', () => {
    expect(navSichtbar([gruppe(false, false)])).toEqual([]);
    expect(navSichtbar([{ to: '/x', label: 'X', icon: 'x', show: false }])).toEqual([]);
    expect(navSichtbar([{ to: '/x', label: 'X', icon: 'x', show: true }])).toHaveLength(1);
  });
});

describe('kindAktiv', () => {
  const [g] = navSichtbar([gruppe(true, true)]);
  it('is true below either child', () => {
    expect(kindAktiv(g!, '/protokolle/1')).toBe(true);
    expect(kindAktiv(g!, '/themen')).toBe(true);
  });
  it('is false elsewhere and for plain links', () => {
    expect(kindAktiv(g!, '/todos')).toBe(false);
    expect(kindAktiv({}, '/themen')).toBe(false);
  });
});
