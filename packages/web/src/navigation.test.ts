import { describe, expect, it } from 'vitest';
import { FINANZ_GRUPPEN, sichtbareGruppen } from './finanzenGruppen';
import {
  aktivesKind,
  aktivesZiel,
  kindAktiv,
  navSichtbar,
  pfadAktiv,
  type NavDefinition,
} from './navigation';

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

describe('navSichtbar with a page of its own', () => {
  const lager = (seite: boolean, kind: boolean): NavDefinition<string> => ({
    to: '/lager',
    label: 'Lager',
    icon: 'l',
    show: seite,
    kinder: [{ to: '/inventar', label: 'Inventar', icon: 'i', show: kind }],
  });

  it('links to its own page and keeps the children', () => {
    const [g] = navSichtbar([lager(true, true)]);
    expect(g?.to).toBe('/lager');
    expect(g?.kinder?.map((k) => k.label)).toEqual(['Inventar']);
  });

  it('is a plain link without visible children', () => {
    expect(navSichtbar([lager(true, false)])).toEqual([
      { to: '/lager', label: 'Lager', icon: 'l' },
    ]);
  });

  it('links to the first child when its own page is hidden, and disappears with nothing visible', () => {
    expect(navSichtbar([lager(false, true)])[0]?.to).toBe('/inventar');
    expect(navSichtbar([lager(false, false)])).toEqual([]);
  });
});

describe('kindAktiv', () => {
  const [g] = navSichtbar([gruppe(true, true)]);
  it('is true below either child', () => {
    expect(kindAktiv(g!, '/protokolle/1', '')).toBe(true);
    expect(kindAktiv(g!, '/themen', '')).toBe(true);
  });
  it('is false elsewhere and for plain links', () => {
    expect(kindAktiv(g!, '/todos', '')).toBe(false);
    expect(kindAktiv({}, '/themen', '')).toBe(false);
  });
});

describe('aktivesKind', () => {
  const kinder = [{ to: '/inventar' }, { to: '/inventar?ansicht=verliehen' }];
  it('prefers a query match over a path match', () => {
    expect(aktivesKind(kinder, '/inventar', '')).toBe('/inventar');
    expect(aktivesKind(kinder, '/inventar', '?ansicht=verliehen')).toBe(
      '/inventar?ansicht=verliehen',
    );
    expect(aktivesKind(kinder, '/inventar', '?ansicht=ifcos')).toBe('/inventar');
    expect(aktivesKind(kinder, '/inventar/gegenstaende/1', '')).toBe('/inventar');
    expect(aktivesKind(kinder, '/waren', '')).toBeUndefined();
  });
});

describe('aktivesZiel with the Finanzen groups', () => {
  const ziele = FINANZ_GRUPPEN.flatMap((g) => g.eintraege);
  const aktiv = (pfad: string, search = '') => aktivesZiel(ziele, pfad, search);

  it('lets the longest path win', () => {
    expect(aktiv('/finanzen/bargeld/zaehlungen/1')).toBe('/finanzen/bargeld/zaehlungen');
    expect(aktiv('/finanzen/bargeld/umbuchen')).toBe('/finanzen/bargeld');
  });

  it('tells Belege and Posteingang apart', () => {
    expect(aktiv('/finanzen/belege')).toBe('/finanzen/belege');
    expect(aktiv('/finanzen/belege/1')).toBe('/finanzen/belege');
    expect(aktiv('/finanzen/belege', '?reiter=posteingang')).toBe(
      '/finanzen/belege?reiter=posteingang',
    );
    expect(aktiv('/finanzen/posteingang/1')).toBe('/finanzen/belege?reiter=posteingang');
  });

  it('marks nothing on the entry page and outside', () => {
    expect(aktiv('/finanzen')).toBeUndefined();
    expect(aktiv('/buch')).toBeUndefined();
  });
});

describe('sichtbareGruppen', () => {
  it('drops entries without the right', () => {
    const titel = sichtbareGruppen((r) => r === 'finanzen:lesen').flatMap((g) =>
      g.eintraege.map((e) => e.titel),
    );
    expect(titel).toContain('Journal');
    expect(titel).not.toContain('Buchen');
    expect(titel).not.toContain('Kette prüfen');
    expect(titel).not.toContain('Datenexport');
    expect(sichtbareGruppen(() => false)).toEqual([]);
  });

  it('keeps the target of a group, which is one of its entries', () => {
    const mitZiel = sichtbareGruppen(() => true).filter((g) => g.ziel);
    expect(mitZiel.map((g) => [g.label, g.ziel])).toEqual([
      ['Bargeld und Kassen', '/finanzen/kassen'],
      ['Buch und Kontingente', '/finanzen/buch'],
      ['Rechnungen', '/finanzen/rechnungen'],
    ]);
    for (const g of mitZiel) expect(g.eintraege.map((e) => e.to)).toContain(g.ziel);
  });
});
