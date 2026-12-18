import { z } from 'zod';
import { marktVon, parseGrundpreis, parsePreisCent } from '@c4/shared';
import type { AngebotEingabe } from '../angebote';
import {
  entitiesDekodieren,
  appFelder,
  datumBerlin,
  marktAnfrage,
  nachArtikelId,
  textOderNull,
  type MarktClient,
  type MarktClientDeps,
} from './gemeinsam';

export { entitiesDekodieren };

const angebotSchema = z.object({
  id: z.union([z.string(), z.number()]),
  headline: z.string(),
  text: z.string().nullish(),
  price: z.string().nullish(),
  appPrice: z.string().nullish(),
  appPriceBelowString: z.string().nullish(),
  stringBeforePrice: z.string().nullish(),
  stringBeforePriceIsStrikethrough: z.boolean().nullish(),
  validFrom: z.string().nullish(),
  validTo: z.string().nullish(),
  ean: z.string().nullish(),
  image: z.object({ mobile: z.string().nullish() }).nullish(),
});

type Angebot = z.infer<typeof angebotSchema>;

export function hitAngebot(a: Angebot): AngebotEingabe | undefined {
  const preisCent = a.price ? parsePreisCent(a.price) : undefined;
  if (preisCent === undefined) return undefined;
  const statt =
    a.stringBeforePriceIsStrikethrough && a.stringBeforePrice
      ? parsePreisCent(a.stringBeforePrice)
      : undefined;
  const zeilen = (a.text ?? '')
    .split('\n')
    .map((z) => z.trim())
    .filter(Boolean);
  const grundZeile = zeilen.find((z) => parseGrundpreis(z));
  const grund = grundZeile ? parseGrundpreis(grundZeile) : undefined;
  const menge = zeilen.filter((z) => z !== grundZeile).join(' ');
  return {
    marktArtikelId: String(a.id),
    titel: a.headline.trim(),
    marke: null,
    mengeText: textOderNull(menge),
    preisCent,
    stattPreisCent: statt !== undefined && statt > preisCent ? statt : null,
    grundpreisCent: grund?.cent ?? null,
    grundpreisEinheit: grund?.einheit ?? null,
    ...appFelder(
      preisCent,
      a.appPrice ? parsePreisCent(a.appPrice) : undefined,
      a.appPriceBelowString ? parseGrundpreis(a.appPriceBelowString) : undefined,
      grund?.einheit ?? null,
    ),
    gebindePreise: [],
    gueltigVon: datumBerlin(a.validFrom),
    gueltigBis: datumBerlin(a.validTo),
    ean: textOderNull(a.ean),
  };
}

/** HIT: every offer card of the page carries its data as HTML-escaped JSON in `data-leaflet`. */
export function hitAngebote(html: string): AngebotEingabe[] {
  const liste: AngebotEingabe[] = [];
  for (const m of html.matchAll(/<article\b[^>]*component-card_offer[^>]*>[\s\S]*?<\/article>/g)) {
    const attr = m[0].match(/\sdata-leaflet="([^"]*)"/);
    if (!attr) continue;
    const angebot = hitAngebot(angebotSchema.parse(JSON.parse(entitiesDekodieren(attr[1]!))));
    if (angebot) liste.push(angebot);
  }
  return nachArtikelId(liste);
}

/** HIT: the offer page of the market. */
export function createHit(deps: MarktClientDeps = {}): MarktClient {
  marktVon('hit');
  return async () => {
    const res = await marktAnfrage(deps, 'HIT', 'https://www.hit.de/maerkte/leipzig/angebote');
    return hitAngebote(await res.text());
  };
}
