import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGlobus, globusAngebot } from './globus';
import { createHit, entitiesDekodieren, hitAngebote } from './hit';
import { createKaufland, kauflandAngebot } from './kaufland';
import { hitAngebot } from './hit';
import { createSelgros, selgrosAngebot, selgrosApiKey } from './selgros';
import { USER_AGENT } from './gemeinsam';

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

interface Aufruf {
  url: string;
  init: RequestInit;
}
const fakeFetch = (antworten: (aufruf: Aufruf, nr: number) => Response) => {
  const aufrufe: Aufruf[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const aufruf = { url: String(url), init: init ?? {} };
    aufrufe.push(aufruf);
    return antworten(aufruf, aufrufe.length - 1);
  }) as typeof fetch;
  return { fetch: f, aufrufe };
};
const header = (a: Aufruf, name: string) => (a.init.headers as Record<string, string>)[name];
const json = (daten: unknown, status = 200) =>
  new Response(JSON.stringify(daten), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

describe('Selgros', () => {
  const JETZT = new Date('2026-12-16T05:00:00Z');

  it('computes the daily api key from the UTC date and the English weekday', () => {
    expect(selgrosApiKey(JETZT)).toBe(
      'de43ca2fd2d619b6d3ec4ae90c9171f79e6fcabac7740e68694c29b176aaa74c',
    );
    expect(selgrosApiKey(JETZT)).toMatch(/^[0-9a-f]{64}$/);
    // 16.12.2026 is a Wednesday, 17.12. another day: different key.
    expect(selgrosApiKey(new Date('2026-12-17T00:00:00Z'))).not.toBe(selgrosApiKey(JETZT));
  });

  it('sends the query with the key and parses the offers (deduplicated)', async () => {
    const f = fakeFetch(() => json(JSON.parse(fixture('selgros.json'))));
    const liste = await createSelgros({ fetch: f.fetch, jetzt: () => JETZT })();
    expect(f.aufrufe).toHaveLength(1);
    const a = f.aufrufe[0]!;
    expect(a.url).toBe(
      'https://www.selgros.de/proxy/schaufenster/docs/search.post.search?api-version=2024-07-01',
    );
    expect(a.init.method).toBe('POST');
    expect(header(a, 'api-key')).toBe(selgrosApiKey(JETZT));
    expect(header(a, 'Content-Type')).toBe('application/json');
    expect(header(a, 'User-Agent')).toBe(USER_AGENT);
    expect(a.init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(a.init.body as string)).toEqual({
      search: '*',
      filter: 'markets/any(m: m eq 130) and visible eq true and offer eq true',
      top: 1000,
      skip: 0,
      count: true,
    });
    const hummus = liste.find((x) => x.marktArtikelId === '165273')!;
    expect(hummus).toMatchObject({
      titel: 'Hummus Natur frisch 150g',
      marke: 'Arte di Viva',
      mengeText: '150g',
      preisCent: 170,
      stattPreisCent: 213,
      gueltigVon: '2026-12-10',
      gueltigBis: '2026-12-16',
      ean: '4045319275301',
      gebindePreise: [{ bezeichnung: 'Karton', inhalt: null, preisCent: 1021 }],
    });
    expect(new Set(liste.map((x) => x.marktArtikelId)).size).toBe(liste.length);
  });

  it('pages until @odata.count is reached', async () => {
    const produkt = (id: number) => ({
      productId: String(id),
      title: `P${id}`,
      prices: [{ unit: 'ST', offerPrice: { grossPrice: 1 }, price: { grossPrice: 2 } }],
    });
    const f = fakeFetch((_a, nr) =>
      json({
        '@odata.count': 1001,
        value: nr === 0 ? Array.from({ length: 1000 }, (_, i) => produkt(i)) : [produkt(5000)],
      }),
    );
    const liste = await createSelgros({ fetch: f.fetch, jetzt: () => JETZT })();
    expect(f.aufrufe.map((a) => JSON.parse(a.init.body as string).skip)).toEqual([0, 1000]);
    expect(liste).toHaveLength(1001);
  });

  it('skips products without an offer price and throws on errors', async () => {
    const f = fakeFetch(() =>
      json({
        '@odata.count': 1,
        value: [{ productId: '1', title: 'x', prices: [{ unit: 'ST', offerPrice: null }] }],
      }),
    );
    expect(await createSelgros({ fetch: f.fetch })()).toEqual([]);
    const kaputt = fakeFetch(() => json({ nope: true }));
    await expect(createSelgros({ fetch: kaputt.fetch })()).rejects.toThrow();
    const fehler = fakeFetch(() => new Response('x', { status: 403 }));
    await expect(createSelgros({ fetch: fehler.fetch })()).rejects.toThrow('Selgros answered 403');
  });
});

describe('Globus', () => {
  it('fetches the leaflet JSON and parses an article (deduplicated)', async () => {
    const f = fakeFetch(() => json(JSON.parse(fixture('globus.json'))));
    const liste = await createGlobus({ fetch: f.fetch })();
    expect(f.aufrufe[0]!.url).toBe(
      'https://www.globus.de/faltblatt_online/aktuelle_woche/wac/pageitems.json',
    );
    expect(header(f.aufrufe[0]!, 'User-Agent')).toBe(USER_AGENT);
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({
      marktArtikelId: '77900000037283',
      titel: 'Ferrero Mon Chéri',
      mengeText: '157 g',
      preisCent: 222,
      stattPreisCent: 399,
      grundpreisCent: 1414,
      grundpreisEinheit: 'kg',
      gueltigVon: '2026-12-14',
      gueltigBis: '2026-12-19',
    });
  });

  it('appends a subtitle without Grundpreis to the title and skips articles without a price', () => {
    expect(
      globusAngebot({ article_id: 1, title: 'Äpfel', subtitle: 'aus der Region', price: '1,99 €' }),
    ).toMatchObject({ titel: 'Äpfel aus der Region', stattPreisCent: null, grundpreisCent: null });
    expect(globusAngebot({ article_id: 2, title: 'Nix', price: 'ab sofort' })).toBeUndefined();
  });

  it('reads the app price (mgprice) and both Grundpreise of the Coca-Cola crate', () => {
    const cola = globusAngebot({
      article_id: 10,
      title: 'Coca-Cola Limonade ',
      subtitle: 'Verschiedene Sorten, je 12 x 1 l-PET-Flasche, 1 l = 0.92 1 l = 0.83 + Pfand 3.30',
      menge: 'je Kiste',
      dsp: '',
      price: '10,99 €',
      mgprice: '9,99 €',
    });
    expect(cola).toMatchObject({
      titel: 'Coca-Cola Limonade',
      preisCent: 1099,
      appPreisCent: 999,
      grundpreisCent: 92,
      grundpreisEinheit: 'l',
      appGrundpreisCent: 83,
    });
    expect(cola!.mengeText).toContain('12 x 1 l');
    expect(cola!.mengeText).not.toContain('Pfand');
    expect(cola!.mengeText).not.toContain('0.92');
  });

  it('reads a Grundpreis range with colon and decodes entities (Milka)', () => {
    const milka = globusAngebot({
      article_id: 11,
      title: 'Milka Schokolade',
      subtitle: '1 kg: 8.80&#x2013;10.12 1 kg: 7.90&#x2013;9.08',
      menge: 'je 87&#x2013;100 g',
      price: '0,88 €',
      mgprice: '0,79 €',
    });
    expect(milka).toMatchObject({
      preisCent: 88,
      appPreisCent: 79,
      grundpreisCent: 880,
      grundpreisEinheit: 'kg',
      appGrundpreisCent: 790,
      mengeText: 'je 87–100 g',
    });
  });

  it('leaves articles without mgprice without app price', () => {
    expect(
      globusAngebot({
        article_id: 12,
        title: 'Pril',
        subtitle: '1 l: 2.06–3.09',
        menge: 'je 450 ml',
        price: '1,39 €',
      }),
    ).toMatchObject({ appPreisCent: null, appGrundpreisCent: null, grundpreisCent: 206 });
  });

  it('throws on errors and a broken format', async () => {
    const fehler = fakeFetch(() => new Response('x', { status: 500 }));
    await expect(createGlobus({ fetch: fehler.fetch })()).rejects.toThrow('Globus answered 500');
    const kaputt = fakeFetch(() => json({ pages: 'nein' }));
    await expect(createGlobus({ fetch: kaputt.fetch })()).rejects.toThrow();
  });
});

describe('Kaufland', () => {
  it('sends the branch cookie, reads the embedded JSON and deduplicates', async () => {
    const f = fakeFetch(() => new Response(fixture('kaufland.html')));
    const liste = await createKaufland({ fetch: f.fetch })();
    const a = f.aufrufe[0]!;
    expect(a.url).toBe('https://filiale.kaufland.de/angebote/uebersicht.html?kloffer-week=current');
    expect(header(a, 'Cookie')).toBe('x-aem-variant=DE3140');
    expect(liste.map((x) => x.marktArtikelId)).toEqual([
      'ART.498261_KAV.3811888',
      'ART.521218_KAV.3811888',
      'ART.362380_KAV.3811888',
    ]);
    expect(liste[0]).toMatchObject({
      titel: 'KANZI Ital./dtsch. Tafeläpfel',
      marke: 'KANZI',
      mengeText: 'je 900-g-Packg.',
      preisCent: 199,
      stattPreisCent: 299,
      grundpreisCent: 222,
      grundpreisEinheit: 'kg',
      gueltigVon: '2026-12-14',
      gueltigBis: '2026-12-19',
    });
    expect(liste[2]).toMatchObject({ grundpreisCent: null });
  });

  it('throws without data block, on errors and on a broken format', async () => {
    const leer = fakeFetch(() => new Response('<html></html>'));
    await expect(createKaufland({ fetch: leer.fetch })()).rejects.toThrow('data block');
    const kaputt = fakeFetch(
      () => new Response(`<script>window.SSR['a'] = {"props": {}};</script>`),
    );
    await expect(createKaufland({ fetch: kaputt.fetch })()).rejects.toThrow();
    const fehler = fakeFetch(() => new Response('x', { status: 503 }));
    await expect(createKaufland({ fetch: fehler.fetch })()).rejects.toThrow(
      'Kaufland answered 503',
    );
  });
});

describe('HIT', () => {
  it('decodes entities', () => {
    expect(entitiesDekodieren('&#x7B;&quot;a&quot;&#x3A;&#65;&amp;&lt;&#x7D;')).toBe('{"a":A&<}');
  });

  it('reads the offer cards (deduplicated by id)', async () => {
    const f = fakeFetch(() => new Response(fixture('hit.html')));
    const liste = await createHit({ fetch: f.fetch })();
    expect(f.aufrufe[0]!.url).toBe('https://www.hit.de/maerkte/leipzig/angebote');
    expect(liste.map((x) => x.marktArtikelId)).toEqual(['30000199', '30197033']);
    expect(liste[0]).toMatchObject({
      titel: 'Deutsche frische Oberschalenrouladen',
      mengeText: 'vom Jungbullen 100 g',
      preisCent: 179,
      stattPreisCent: null,
      gueltigVon: '2026-12-14',
      gueltigBis: '2026-12-19',
      ean: '84103',
    });
  });

  it('parses Grundpreis and strikethrough price', () => {
    const daten = {
      id: 7,
      headline: 'Milch',
      text: '1 l\n(1 l = 0.83)',
      price: '0.83',
      stringBeforePrice: '1.99*',
      stringBeforePriceIsStrikethrough: true,
      validFrom: '2026-12-14T00:00:00+01:00',
      validTo: '2026-12-19T23:59:59+01:00',
    };
    const attr = JSON.stringify(daten).replace(/"/g, '&quot;');
    const html = `<article class="component component-card_offer" data-id="7" data-leaflet="${attr}"></article>`;
    expect(hitAngebote(html)).toEqual([
      expect.objectContaining({
        mengeText: '1 l',
        grundpreisCent: 83,
        grundpreisEinheit: 'l',
        stattPreisCent: 199,
        preisCent: 83,
      }),
    ]);
  });

  it('throws on errors and on a broken data attribute', async () => {
    const fehler = fakeFetch(() => new Response('x', { status: 500 }));
    await expect(createHit({ fetch: fehler.fetch })()).rejects.toThrow('HIT answered 500');
    const kaputt = fakeFetch(
      () =>
        new Response(
          '<article class="component component-card_offer" data-leaflet="&#x7B;kaputt"></article>',
        ),
    );
    await expect(createHit({ fetch: kaputt.fetch })()).rejects.toThrow();
  });
});

describe('App-Preise', () => {
  it('Kaufland: Kaufland Card price and Grundpreis (Goldkrone 4,49 / 3,99)', () => {
    const o = {
      offerId: '1',
      title: 'Goldkrone',
      unit: '0,7 l',
      price: 4.49,
      basePrice: '(1 l = 6.41)',
      loyaltyFormattedPrice: '3.99*',
      loyaltyBasePrice: '(1 l = 5.70)',
    };
    expect(kauflandAngebot(o)).toMatchObject({
      preisCent: 449,
      appPreisCent: 399,
      appGrundpreisCent: 570,
    });
    expect(kauflandAngebot({ ...o, loyaltyFormattedPrice: undefined })).toMatchObject({
      appPreisCent: null,
      appGrundpreisCent: null,
    });
    // not cheaper: ignored
    expect(kauflandAngebot({ ...o, loyaltyFormattedPrice: '4.49*' })).toMatchObject({
      appPreisCent: null,
    });
  });

  it('HIT: appPrice with the Grundpreis range of appPriceBelowString (lower value)', () => {
    const a = hitAngebot({
      id: 1,
      headline: 'Käse',
      text: '(1 kg = 11.00)',
      price: '0.99',
      appPrice: '0.88',
      appPriceBelowString: '(1 kg = 7.45-10.64)',
    });
    expect(a).toMatchObject({ preisCent: 99, appPreisCent: 88, appGrundpreisCent: 745 });
    expect(hitAngebot({ id: 2, headline: 'X', price: '0.99', appPrice: '' })).toMatchObject({
      appPreisCent: null,
    });
  });

  it('Selgros: takes a number or { grossPrice } as app price and ignores other shapes', () => {
    const p = (appPrice: unknown) =>
      selgrosAngebot({
        productId: '1',
        title: 'X',
        prices: [{ unit: 'ST', offerPrice: { grossPrice: 2 }, appPrice }],
      });
    expect(p(1.5)).toMatchObject({ appPreisCent: 150 });
    expect(p({ grossPrice: 1.2 })).toMatchObject({ appPreisCent: 120 });
    expect(p(null)).toMatchObject({ appPreisCent: null });
    expect(p('viel')).toMatchObject({ appPreisCent: null });
    expect(p({ foo: 1 })).toMatchObject({ appPreisCent: null });
  });
});
