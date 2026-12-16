import { z } from 'zod';
import { marktVon, parseGrundpreis, parsePreisCent } from '@c4/shared';
import type { AngebotEingabe } from '../angebote';
import {
  euroZuCent,
  marktAnfrage,
  nachArtikelId,
  textOderNull,
  type MarktClient,
  type MarktClientDeps,
} from './gemeinsam';

const angebotSchema = z.object({
  offerId: z.string(),
  title: z.string(),
  subtitle: z.string().nullish(),
  price: z.number(),
  formattedOldPrice: z.string().nullish(),
  basePrice: z.string().nullish(),
  unit: z.string().nullish(),
  listImage: z.string().nullish(),
  dateFrom: z.string().nullish(),
  dateTo: z.string().nullish(),
  salesFrom: z.string().nullish(),
  salesTo: z.string().nullish(),
});

const ssrSchema = z.object({
  props: z.object({
    offerData: z.object({
      cycles: z.array(
        z.object({
          categories: z.array(z.object({ offers: z.array(angebotSchema) })),
        }),
      ),
    }),
  }),
});

/** The page embeds its data as `window.SSR['<uuid>'] = {...};</script>`. */
export function kauflandSsr(html: string): z.infer<typeof ssrSchema> {
  const m = html.match(/window\.SSR\['[^']+'\]\s*=\s*([\s\S]*?);<\/script>/);
  if (!m) throw new Error('Kaufland: data block not found');
  return ssrSchema.parse(JSON.parse(m[1]!));
}

type Angebot = z.infer<typeof angebotSchema>;

export function kauflandAngebot(o: Angebot): AngebotEingabe {
  const statt = o.formattedOldPrice ? parsePreisCent(o.formattedOldPrice) : undefined;
  const preisCent = euroZuCent(o.price);
  const grund = o.basePrice ? parseGrundpreis(o.basePrice) : undefined;
  return {
    marktArtikelId: o.offerId,
    titel: [o.title, o.subtitle]
      .map((t) => t?.trim())
      .filter(Boolean)
      .join(' '),
    marke: textOderNull(o.title),
    mengeText: textOderNull(o.unit),
    preisCent,
    stattPreisCent: statt !== undefined && statt > preisCent ? statt : null,
    grundpreisCent: grund?.cent ?? null,
    grundpreisEinheit: grund?.einheit ?? null,
    gebindePreise: [],
    gueltigVon: o.salesFrom || o.dateFrom || null,
    gueltigBis: o.salesTo || o.dateTo || null,
    bildUrl: o.listImage || null,
    ean: null,
  };
}

/** Kaufland: the offer overview of the branch; the page embeds the data as JSON (no HTML parsing). */
export function createKaufland(deps: MarktClientDeps = {}): MarktClient {
  const filialId = marktVon('kaufland').filialId;
  return async () => {
    const res = await marktAnfrage(
      deps,
      'Kaufland',
      'https://filiale.kaufland.de/angebote/uebersicht.html?kloffer-week=current',
      { headers: { Cookie: `x-aem-variant=${filialId}` } },
    );
    const daten = kauflandSsr(await res.text());
    const liste = daten.props.offerData.cycles.flatMap((c) =>
      c.categories.flatMap((k) => k.offers.map(kauflandAngebot)),
    );
    return nachArtikelId(liste);
  };
}
