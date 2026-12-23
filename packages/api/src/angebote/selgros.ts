import { createHash } from 'node:crypto';
import { z } from 'zod';
import { marktVon } from '@c4/shared';
import type { AngebotEingabe } from '../angebote';
import {
  appFelder,
  datumBerlin,
  euroZuCent,
  marktAnfrage,
  nachArtikelId,
  textOderNull,
  type MarktClient,
  type MarktClientDeps,
} from './gemeinsam';

const URL_SUCHE =
  'https://www.selgros.de/proxy/schaufenster/docs/search.post.search?api-version=2024-07-01';
const SEITE = 1000;
/** Safety limit against endless paging. */
const MAX_SEITEN = 20;
const WOCHENTAGE = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The website derives the api key daily: SHA-256 hex of "DD.MM.YYYY-Weekday" (UTC, English weekday). */
export function selgrosApiKey(jetzt: Date): string {
  const tag = String(jetzt.getUTCDate()).padStart(2, '0');
  const monat = String(jetzt.getUTCMonth() + 1).padStart(2, '0');
  const text = `${tag}.${monat}.${jetzt.getUTCFullYear()}-${WOCHENTAGE[jetzt.getUTCDay()]}`;
  return createHash('sha256').update(text).digest('hex');
}

const preisSchema = z.object({
  unit: z.string(),
  offerPrice: z
    .object({
      grossPrice: z.number().nullable(),
      offerFrom: z.string().nullish(),
      offerUntil: z.string().nullish(),
    })
    .nullish(),
  price: z.object({ grossPrice: z.number().nullable() }).nullish(),
  /** Always null so far; a number or `{ grossPrice }` is taken as app price, anything else is ignored. */
  appPrice: z.unknown().optional(),
});

const produktSchema = z.object({
  key: z.string().optional(),
  productId: z.string().optional(),
  title: z.string(),
  productBrand: z.string().nullish(),
  productDetails: z.unknown().optional(),
  images: z.array(z.object({ url: z.string() })).nullish(),
  units: z
    .array(z.object({ eans: z.array(z.string()).nullish(), unit: z.object({ code: z.string() }) }))
    .nullish(),
  prices: z.array(preisSchema).nullish(),
});

const antwortSchema = z.object({
  '@odata.count': z.number().optional(),
  value: z.array(produktSchema),
});

const EINHEIT_NAMEN: Record<string, string> = { CO: 'Karton', ST: 'Stück' };

type Produkt = z.infer<typeof produktSchema>;

/** `productDetails` is a list of groups; the entry "Z102" holds the content ("150g", "1ST"). */
function mengeText(p: Produkt): string | null {
  const gruppen = Array.isArray(p.productDetails) ? (p.productDetails as unknown[]) : [];
  for (const g of gruppen) {
    const werte = (g as { values?: unknown }).values;
    if (!Array.isArray(werte)) continue;
    for (const w of werte as { id?: unknown; value?: unknown }[]) {
      if (w.id === 'Z102' && typeof w.value === 'string') return textOderNull(w.value);
    }
  }
  return null;
}

/** The app price (cents) of a price entry: a number or an object with `grossPrice`; anything else is none. */
function selgrosAppPreisCent(wert: unknown): number | undefined {
  const euro =
    typeof wert === 'number'
      ? wert
      : wert && typeof wert === 'object' && 'grossPrice' in wert
        ? (wert as { grossPrice: unknown }).grossPrice
        : undefined;
  return typeof euro === 'number' && Number.isFinite(euro) ? euroZuCent(euro) : undefined;
}

export function selgrosAngebot(p: Produkt): AngebotEingabe | undefined {
  const id = p.productId ?? p.key;
  if (!id) return undefined;
  const mitAngebot = (p.prices ?? []).filter((x) => typeof x.offerPrice?.grossPrice === 'number');
  const haupt = mitAngebot.find((x) => x.unit === 'ST') ?? mitAngebot[0];
  if (!haupt?.offerPrice || haupt.offerPrice.grossPrice === null) return undefined;
  const preisCent = euroZuCent(haupt.offerPrice.grossPrice);
  const statt = haupt.price?.grossPrice;
  const stattPreisCent =
    typeof statt === 'number' && euroZuCent(statt) > preisCent ? euroZuCent(statt) : null;
  const gebindePreise = mitAngebot
    .filter((x) => x !== haupt)
    .map((x) => ({
      bezeichnung: EINHEIT_NAMEN[x.unit] ?? x.unit,
      inhalt: null,
      preisCent: euroZuCent(x.offerPrice!.grossPrice!),
    }));
  const ean =
    p.units?.find((u) => u.unit.code === haupt.unit)?.eans?.[0] ?? p.units?.[0]?.eans?.[0];
  return {
    marktArtikelId: id,
    titel: p.title.trim(),
    marke: textOderNull(p.productBrand),
    mengeText: mengeText(p),
    preisCent,
    stattPreisCent,
    grundpreisCent: null,
    grundpreisEinheit: null,
    ...appFelder(preisCent, selgrosAppPreisCent(haupt.appPrice), undefined, null),
    gebindePreise,
    gueltigVon: datumBerlin(haupt.offerPrice.offerFrom),
    gueltigBis: datumBerlin(haupt.offerPrice.offerUntil),
    ean: ean ?? null,
  };
}

/** Selgros: the Schaufenster search of the website (all current offers of the branch, paged). */
export function createSelgros(deps: MarktClientDeps = {}): MarktClient {
  const markt = marktVon('selgros');
  return async () => {
    const jetzt = (deps.jetzt ?? (() => new Date()))();
    const alle: AngebotEingabe[] = [];
    let gesamt = Infinity;
    for (let seite = 0; seite < MAX_SEITEN && seite * SEITE < gesamt; seite++) {
      const res = await marktAnfrage(deps, 'Selgros', URL_SUCHE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': selgrosApiKey(jetzt) },
        body: JSON.stringify({
          search: '*',
          filter: `markets/any(m: m eq ${markt.marktId}) and visible eq true and offer eq true`,
          top: SEITE,
          skip: seite * SEITE,
          count: true,
        }),
      });
      const antwort = antwortSchema.parse(await res.json());
      gesamt = antwort['@odata.count'] ?? 0;
      if (antwort.value.length === 0) break;
      for (const p of antwort.value) {
        const a = selgrosAngebot(p);
        if (a) alle.push(a);
      }
    }
    return nachArtikelId(alle);
  };
}
