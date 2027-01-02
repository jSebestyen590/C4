import { describe, expect, it } from 'vitest';
import { createFakeAngebotStore } from './angebote.fake';
import { inBatches, standVon, wareInhalte, type AngebotEingabe } from './angebote';

const eingabe = (n: number, titel = `Artikel ${n}`): AngebotEingabe => ({
  marktArtikelId: String(n),
  titel,
  marke: null,
  mengeText: null,
  preisCent: 100 + n,
  stattPreisCent: null,
  grundpreisCent: null,
  grundpreisEinheit: null,
  appPreisCent: null,
  appGrundpreisCent: null,
  gebindePreise: [],
  gueltigVon: null,
  gueltigBis: null,
  ean: null,
});

const viele = (n: number) => Array.from({ length: n }, (_, i) => eingabe(i));

describe('inBatches', () => {
  it('splits into chunks of at most 500', () => {
    expect(inBatches(viele(1201)).map((c) => c.length)).toEqual([500, 500, 201]);
    expect(inBatches([])).toEqual([]);
  });
});

describe('Abruf', () => {
  it('writes in batches, replaces the old fetch without a gap and deletes the old rows afterwards', async () => {
    const s = createFakeAngebotStore();
    const a1 = await s.abrufStarten('selgros');
    await s.abrufErfolg(a1, viele(3));
    expect((await s.aktuelleAngebote()).map((a) => a.titel)).toHaveLength(3);

    const a2 = await s.abrufStarten('selgros');
    // The new fetch is not visible while it runs.
    expect(await s.aktuelleAngebote()).toHaveLength(3);
    s.batchGroessen.length = 0;
    await s.abrufErfolg(a2, viele(1100));
    expect(s.batchGroessen).toEqual([500, 500, 100, -3]);
    expect(s.anzahlZeilen(a1)).toBe(0);
    expect(await s.aktuelleAngebote()).toHaveLength(1100);
  });

  it('a failed fetch keeps the old data and removes its own rows', async () => {
    const s = createFakeAngebotStore();
    const a1 = await s.abrufStarten('hit');
    await s.abrufErfolg(a1, viele(2));
    const a2 = await s.abrufStarten('hit');
    await s.abrufFehler(a2, 'HTTP 500');
    expect(await s.aktuelleAngebote()).toHaveLength(2);
    const stand = (await s.stand()).find((x) => x.markt === 'hit')!;
    expect(stand.letzter).toMatchObject({ status: 'fehler', fehler: 'HTTP 500' });
    expect(stand.letzterErfolgAm).not.toBeNull();
  });

  it('only touches the rows of its own market', async () => {
    const s = createFakeAngebotStore();
    await s.abrufErfolg(await s.abrufStarten('hit'), viele(2));
    await s.abrufErfolg(await s.abrufStarten('globus'), viele(4));
    await s.abrufErfolg(await s.abrufStarten('hit'), viele(1));
    expect(await s.aktuelleAngebote()).toHaveLength(5);
  });

  it('laufenderAbruf ignores finished and stale fetches', async () => {
    let jetzt = new Date('2026-12-16T06:00:00Z');
    const s = createFakeAngebotStore(() => jetzt);
    expect(await s.laufenderAbruf()).toBeUndefined();
    const id = await s.abrufStarten('kaufland');
    expect((await s.laufenderAbruf())?.id).toBe(id);
    jetzt = new Date('2026-12-16T06:16:00Z');
    expect(await s.laufenderAbruf()).toBeUndefined();
    await s.abrufErfolg(id, []);
    expect(await s.laufenderAbruf()).toBeUndefined();
  });

  it('stand lists every active market, also without a fetch', async () => {
    const s = createFakeAngebotStore();
    const stand = await s.stand();
    expect(stand.map((x) => x.markt)).toEqual(['selgros', 'globus', 'kaufland', 'hit']);
    expect(stand.every((x) => x.letzter === null && x.letzterErfolgAm === null)).toBe(true);
    expect(standVon([])).toHaveLength(4);
  });
});

describe('suche', () => {
  it('matches every word in the normalised title, only in the current fetch and the chosen markets', async () => {
    const s = createFakeAngebotStore();
    const alt = await s.abrufStarten('selgros');
    await s.abrufErfolg(alt, [eingabe(1, 'Bio Vollmilch 3,5 %')]);
    await s.abrufErfolg(await s.abrufStarten('selgros'), [
      eingabe(2, 'Bio Vollmilch'),
      eingabe(3, 'Butter'),
    ]);
    await s.abrufErfolg(await s.abrufStarten('hit'), [eingabe(4, 'Müller Vollmilch')]);
    expect(
      (await s.suche('vollmilch bio', ['selgros', 'hit'], '2000-01-01')).map(
        (a) => a.marktArtikelId,
      ),
    ).toEqual(['2']);
    expect(await s.suche('vollmilch', ['hit'], '2000-01-01')).toHaveLength(1);
    expect(await s.suche('mueller', ['hit'], '2000-01-01')).toHaveLength(1);
    expect(await s.suche('  ', ['hit'], '2000-01-01')).toEqual([]);
  });

  it('returns at most 100 hits, cheapest first', async () => {
    const s = createFakeAngebotStore();
    await s.abrufErfolg(await s.abrufStarten('selgros'), viele(150));
    const r = await s.suche('artikel', ['selgros'], '2000-01-01');
    expect(r).toHaveLength(100);
    expect(r[0]!.preisCent).toBe(100);
  });
});

describe('wareInhalte', () => {
  const g = (id: string, menge: number | null, einheit: 'l' | 'kg' | 'stk' | null, extra = {}) => ({
    id,
    menge,
    einheit,
    unterGebindeId: null as string | null,
    archiviert: false,
    ...extra,
  });
  it('takes Basisgebinde and Obergebinde via Untergebinde, skips Stk and archived, dedups, sorts', () => {
    const alle = [
      g('a', 1, 'l'),
      g('b', null, null, { unterGebindeId: 'a' }),
      g('c', 0.5, 'l'),
      g('d', 6, 'stk'),
      g('e', 2, 'l', { archiviert: true }),
      g('f', 0.5, 'kg'),
    ];
    expect(wareInhalte(['a', 'b', 'c', 'd', 'e', 'f', 'x'], alle)).toEqual([
      { menge: 0.5, einheit: 'kg' },
      { menge: 0.5, einheit: 'l' },
      { menge: 1, einheit: 'l' },
    ]);
  });
});

describe('Merkliste', () => {
  it('lists every active Ware with override and assignments', async () => {
    const s = createFakeAngebotStore();
    s.wareSetzen('w1', { name: 'Milch', aliase: ['Vollmilch'] });
    s.wareSetzen('w0', { name: 'Apfel', archiviert: true });
    s.wareSetzen('w2', { name: 'Birne' });
    expect(await s.merklisteSetzen('unbekannt', [], true, 'u')).toBe(false);
    expect(await s.merklisteSetzen('w1', ['milch bio'], true, 'u')).toBe(true);
    expect(await s.merklisteSetzen('w1', ['milch'], true, 'u')).toBe(true);
    const z = await s.zuordnungAnlegen(
      { wareId: 'w1', markt: 'hit', marktArtikelId: '7', art: 'fest', titel: 'H-Milch' },
      'u',
    );
    expect(z).toMatchObject({ art: 'fest' });
    const liste = await s.merkliste();
    expect(liste.map((e) => e.ware.name)).toEqual(['Birne', 'Milch']);
    expect(liste[1]).toMatchObject({
      suchbegriffe: ['milch'],
      vergleichen: true,
      ware: { aliase: ['Vollmilch'] },
    });
    expect(liste[1]!.zuordnungen).toHaveLength(1);
    expect(liste[1]!.ware.inhalte).toEqual([]);
    expect(liste[0]).toMatchObject({ suchbegriffe: [], vergleichen: true });

    await s.merklisteSetzen('w2', [], false, 'u');
    expect((await s.merkliste()).find((e) => e.ware.id === 'w2')?.vergleichen).toBe(false);
  });

  it('an assignment is unique per Ware and article; a second one changes its art', async () => {
    const s = createFakeAngebotStore();
    s.wareSetzen('w1', { name: 'Milch' });
    const basis = { wareId: 'w1', markt: 'hit' as const, marktArtikelId: '7', titel: 'H-Milch' };
    const a = await s.zuordnungAnlegen({ ...basis, art: 'fest' }, 'u');
    const b = await s.zuordnungAnlegen({ ...basis, art: 'ausgeschlossen' }, 'u');
    expect(b?.id).toBe(a?.id);
    expect(b?.art).toBe('ausgeschlossen');
    expect(await s.zuordnungAnlegen({ ...basis, wareId: 'x', art: 'fest' }, 'u')).toBeUndefined();
    expect(await s.zuordnungLoeschen(a!.id)).toBe(true);
    expect(await s.zuordnungLoeschen(a!.id)).toBe(false);
  });
});
