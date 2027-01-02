import { describe, expect, it } from 'vitest';
import { SUCHE_MAX, type AngebotEingabe } from '../angebote';
import { bearer, makeApp } from '../test/appTestHelfer';

describe('POST /api/angebote/abruf', () => {
  const abruf = (t: ReturnType<typeof makeApp>, token: string) =>
    t.app.request('/api/angebote/abruf', { method: 'POST', headers: bearer(token) });

  it('starts the fetch and answers 202', async () => {
    const t = makeApp();
    const res = await abruf(t, 'admin-token');
    expect(res.status).toBe(202);
    expect(t.angeboteAbrufStarten).toHaveBeenCalledTimes(1);
  });

  it('answers 409 while a fetch is running', async () => {
    const t = makeApp();
    await t.angebote.abrufStarten('hit');
    const res = await abruf(t, 'admin-token');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain('läuft bereits');
    expect(t.angeboteAbrufStarten).not.toHaveBeenCalled();
  });

  it('answers 502 when the start fails', async () => {
    const t = makeApp();
    t.angeboteAbrufStarten.mockRejectedValueOnce(new Error('boom'));
    expect((await abruf(t, 'admin-token')).status).toBe(502);
  });

  it('needs the right angebote:verwalten', async () => {
    const t = makeApp();
    expect((await abruf(t, 'member-token')).status).toBe(403);
    expect(t.angeboteAbrufStarten).not.toHaveBeenCalled();
  });
});

const eingabe = (n: number, titel: string, preisCent: number): AngebotEingabe => ({
  marktArtikelId: String(n),
  titel,
  marke: null,
  mengeText: null,
  preisCent,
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

type T = ReturnType<typeof makeApp>;

const abrufen = async (t: T, markt: 'hit' | 'selgros', liste: AngebotEingabe[]) => {
  const id = await t.angebote.abrufStarten(markt);
  await t.angebote.abrufErfolg(id, liste);
};

const anfrage = (
  t: T,
  token: string,
  pfad: string,
  methode = 'GET',
  body?: unknown,
): Promise<Response> =>
  Promise.resolve(
    t.app.request(`/api/angebote${pfad}`, {
      method: methode,
      headers: { ...bearer(token), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );

describe('Angebote: Rechte', () => {
  it('lets members read (angebote:lesen) but not see the Merkliste', async () => {
    const t = makeApp();
    for (const pfad of ['/vergleich', '/stand', '?q=milch'])
      expect((await anfrage(t, 'member-token', pfad)).status).toBe(200);
    expect((await anfrage(t, 'member-token', '/merkliste')).status).toBe(403);
  });

  it('keeps the Merkliste and assignments to angebote:verwalten', async () => {
    const t = makeApp();
    t.angebote.wareSetzen('w1', { name: 'Milch' });
    const zuordnung = { wareId: 'w1', markt: 'hit', marktArtikelId: '1', art: 'fest', titel: 'X' };
    for (const token of ['member-token', 'reader-token', 'vorstand-token']) {
      const antworten = [
        await anfrage(t, token, '/merkliste'),
        await anfrage(t, token, '/merkliste/w1', 'PUT', { suchbegriffe: [], vergleichen: true }),
        await anfrage(t, token, '/merkliste', 'PATCH', {
          aenderungen: [{ wareId: 'w1', vergleichen: false }],
        }),
        await anfrage(t, token, '/zuordnungen', 'POST', zuordnung),
        await anfrage(t, token, '/zuordnungen/x', 'DELETE'),
      ];
      for (const a of antworten) expect(a.status).toBe(403);
    }
  });
});

describe('Angebote: Merkliste und Zuordnungen', () => {
  it('lists every active Ware and stores search terms and opt-out', async () => {
    const t = makeApp();
    t.angebote.wareSetzen('w1', { name: 'Milch' });
    t.angebote.wareSetzen('w2', { name: 'Apfel', archiviert: true });
    const put = await anfrage(t, 'admin-token', '/merkliste/w1', 'PUT', {
      suchbegriffe: ['vollmilch'],
      vergleichen: false,
    });
    expect(put.status).toBe(200);
    const liste = (await (await anfrage(t, 'admin-token', '/merkliste')).json()) as {
      ware: { id: string };
      suchbegriffe: string[];
      vergleichen: boolean;
    }[];
    expect(liste.map((e) => e.ware.id)).toEqual(['w1']);
    expect(liste[0]!.suchbegriffe).toEqual(['vollmilch']);
    expect(liste[0]!.vergleichen).toBe(false);
  });

  it('sets several opt-outs in one request and keeps the search terms', async () => {
    const t = makeApp();
    t.angebote.wareSetzen('w1', { name: 'Milch' });
    t.angebote.wareSetzen('w2', { name: 'Apfel' });
    await anfrage(t, 'admin-token', '/merkliste/w1', 'PUT', {
      suchbegriffe: ['vollmilch'],
      vergleichen: true,
    });
    const res = await anfrage(t, 'admin-token', '/merkliste', 'PATCH', {
      aenderungen: [
        { wareId: 'w1', vergleichen: false },
        { wareId: 'w2', vergleichen: false },
      ],
    });
    expect(res.status).toBe(200);
    const liste = (await (await anfrage(t, 'admin-token', '/merkliste')).json()) as {
      ware: { id: string };
      suchbegriffe: string[];
      vergleichen: boolean;
    }[];
    expect(liste.map((e) => [e.ware.id, e.vergleichen])).toEqual([
      ['w2', false],
      ['w1', false],
    ]);
    expect(liste.find((e) => e.ware.id === 'w1')!.suchbegriffe).toEqual(['vollmilch']);
  });

  it('writes nothing for an unknown Ware in a bulk change and rejects an empty list', async () => {
    const t = makeApp();
    t.angebote.wareSetzen('w1', { name: 'Milch' });
    const res = await anfrage(t, 'admin-token', '/merkliste', 'PATCH', {
      aenderungen: [
        { wareId: 'w1', vergleichen: false },
        { wareId: 'nix', vergleichen: false },
      ],
    });
    expect(res.status).toBe(404);
    const liste = (await (await anfrage(t, 'admin-token', '/merkliste')).json()) as {
      vergleichen: boolean;
    }[];
    expect(liste[0]!.vergleichen).toBe(true);
    const leer = await anfrage(t, 'admin-token', '/merkliste', 'PATCH', { aenderungen: [] });
    expect(leer.status).toBe(400);
  });

  it('answers 404 for an unknown Ware and 400 for invalid input', async () => {
    const t = makeApp();
    const put = await anfrage(t, 'admin-token', '/merkliste/nix', 'PUT', {
      suchbegriffe: [],
      vergleichen: true,
    });
    expect(put.status).toBe(404);
    expect(((await put.json()) as { error: string }).error).toContain('Ware');
    const leer = await anfrage(t, 'admin-token', '/merkliste/nix', 'PUT', {
      suchbegriffe: [' '],
      vergleichen: true,
    });
    expect(leer.status).toBe(400);
    const zuordnung = { wareId: 'nix', markt: 'hit', marktArtikelId: '1', art: 'fest', titel: 'X' };
    expect((await anfrage(t, 'admin-token', '/zuordnungen', 'POST', zuordnung)).status).toBe(404);
    const schlecht = { ...zuordnung, markt: 'aldi' };
    expect((await anfrage(t, 'admin-token', '/zuordnungen', 'POST', schlecht)).status).toBe(400);
    expect((await anfrage(t, 'admin-token', '/zuordnungen/nix', 'DELETE')).status).toBe(404);
  });
});

describe('Angebote: Suche', () => {
  it('filters by market, accepts repeated and comma separated markets', async () => {
    const t = makeApp();
    await abrufen(t, 'hit', [eingabe(1, 'Vollmilch 1 l', 100)]);
    await abrufen(t, 'selgros', [eingabe(2, 'Milch Bio', 90)]);
    const titel = async (pfad: string) =>
      ((await (await anfrage(t, 'admin-token', pfad)).json()) as { markt: string }[]).map(
        (a) => a.markt,
      );
    expect((await titel('?q=milch')).sort()).toEqual(['hit', 'selgros']);
    expect(await titel('?q=milch&markt=hit')).toEqual(['hit']);
    expect((await titel('?q=milch&markt=hit&markt=selgros')).sort()).toEqual(['hit', 'selgros']);
    expect((await titel('?q=milch&markt=hit,selgros')).sort()).toEqual(['hit', 'selgros']);
    expect(await titel('?q=')).toEqual([]);
    expect((await anfrage(t, 'admin-token', '?q=milch&markt=aldi')).status).toBe(400);
  });

  it('finds a valid offer even when more than SUCHE_MAX cheaper offers have expired', async () => {
    const t = makeApp();
    const abgelaufen = Array.from({ length: SUCHE_MAX + 5 }, (_, i) => ({
      ...eingabe(i + 1, `Milch alt ${i}`, 10 + i),
      gueltigBis: '2020-01-01',
    }));
    await abrufen(t, 'hit', [...abgelaufen, eingabe(9999, 'Milch gueltig', 5000)]);
    const res = await anfrage(t, 'admin-token', '?q=milch');
    const treffer = (await res.json()) as { marktArtikelId: string }[];
    expect(treffer.map((x) => x.marktArtikelId)).toEqual(['9999']);
  });
});

describe('GET /api/angebote/vergleich', () => {
  it('compares the Merkliste with the current offers; assignments take effect', async () => {
    const t = makeApp();
    t.angebote.wareSetzen('w1', { name: 'Milch' });
    await abrufen(t, 'hit', [eingabe(1, 'Vollmilch', 120), eingabe(2, 'Milchreis', 80)]);
    await abrufen(t, 'selgros', [eingabe(3, 'Milch frisch', 100)]);
    await anfrage(t, 'admin-token', '/merkliste/w1', 'PUT', {
      suchbegriffe: ['milch'],
      vergleichen: true,
    });
    type V = {
      vergleich: { wareId: string; treffer: { markt: string; angebot: { preisCent: number } }[] }[];
      stand: unknown[];
    };
    const holen = async () => (await (await anfrage(t, 'admin-token', '/vergleich')).json()) as V;

    let v = await holen();
    expect(v.stand.length).toBeGreaterThan(0);
    expect(v.vergleich[0]!.treffer.map((x) => [x.markt, x.angebot.preisCent])).toEqual([
      ['hit', 80],
      ['selgros', 100],
    ]);

    // Exclude the cheap Milchreis, force-assign Selgros' offer elsewhere is not needed: hit then costs 120.
    const aus = await anfrage(t, 'admin-token', '/zuordnungen', 'POST', {
      wareId: 'w1',
      markt: 'hit',
      marktArtikelId: '2',
      art: 'ausgeschlossen',
      titel: 'Milchreis',
    });
    expect(aus.status).toBe(201);
    const zuordnung = (await aus.json()) as { id: string; art: string };
    expect(zuordnung.art).toBe('ausgeschlossen');
    v = await holen();
    expect(v.vergleich[0]!.treffer.map((x) => [x.markt, x.angebot.preisCent])).toEqual([
      ['selgros', 100],
      ['hit', 120],
    ]);

    expect((await anfrage(t, 'admin-token', `/zuordnungen/${zuordnung.id}`, 'DELETE')).status).toBe(
      204,
    );
    v = await holen();
    expect(v.vergleich[0]!.treffer[0]!.angebot.preisCent).toBe(80);
  });

  it('lists all current matches of a Merkliste Ware, cheapest first', async () => {
    const t = makeApp();
    t.angebote.wareSetzen('w1', { name: 'Milch' });
    await abrufen(t, 'hit', [eingabe(1, 'Vollmilch', 120), eingabe(2, 'Milchreis', 80)]);
    await abrufen(t, 'selgros', [eingabe(3, 'Milch frisch', 100)]);
    await anfrage(t, 'admin-token', '/merkliste/w1', 'PUT', {
      suchbegriffe: ['milch'],
      vergleichen: true,
    });
    const res = await anfrage(t, 'admin-token', '/merkliste/w1/treffer');
    const liste = (await res.json()) as { preisCent: number; titelNorm?: string }[];
    expect(liste.map((a) => a.preisCent)).toEqual([80, 100, 120]);
    expect(liste[0]!.titelNorm).toBeUndefined();
    expect((await anfrage(t, 'admin-token', '/merkliste/nix/treffer')).status).toBe(404);
    expect((await anfrage(t, 'member-token', '/merkliste/w1/treffer')).status).toBe(403);
  });

  it('answers /stand', async () => {
    const t = makeApp();
    const res = await anfrage(t, 'admin-token', '/stand');
    expect(res.status).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });
});
