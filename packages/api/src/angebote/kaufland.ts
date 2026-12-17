import { z } from 'zod';
import { marktVon, parseGrundpreis, parsePreisCent } from '@c4/shared';
import type { AngebotEingabe } from '../angebote';
import {
  appFelder,
  euroZuCent,
  marktAnfrage,
  nachArtikelId,
  textOderNull,
  type MarktClient,
  type MarktClientDeps,
} from './gemeinsam';

const angebotSchema = z.object({
  offerId: z.string(),
  title: z.string().nullish(),
  subtitle: z.string().nullish(),
  price: z.number(),
  formattedOldPrice: z.string().nullish(),
  basePrice: z.string().nullish(),
  loyaltyFormattedPrice: z.string().nullish(),
  loyaltyBasePrice: z.string().nullish(),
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

/** The page embeds its data as `window.SSR['<uuid>'] = {...}</script>` (with or without a trailing `;`). */
export function kauflandSsr(html: string): z.infer<typeof ssrSchema> {
  const m = /window\.SSR\['[^']{1,100}'\] = /.exec(html);
  const ende = m ? html.indexOf('</script>', m.index) : -1;
  if (!m || ende < 0) throw new Error('Kaufland: data block not found');
  const json = html
    .slice(m.index + m[0].length, ende)
    .trim()
    .replace(/;$/, '');
  return ssrSchema.parse(JSON.parse(json));
}

type Angebot = z.infer<typeof angebotSchema>;

export function kauflandAngebot(o: Angebot): AngebotEingabe | undefined {
  const titel = [o.title, o.subtitle]
    .map((t) => t?.trim())
    .filter(Boolean)
    .join(' ');
  if (!titel) return undefined;
  const statt = o.formattedOldPrice ? parsePreisCent(o.formattedOldPrice) : undefined;
  const preisCent = euroZuCent(o.price);
  const grund = o.basePrice ? parseGrundpreis(o.basePrice) : undefined;
  return {
    marktArtikelId: o.offerId,
    titel,
    marke: textOderNull(o.title),
    mengeText: textOderNull(o.unit),
    preisCent,
    stattPreisCent: statt !== undefined && statt > preisCent ? statt : null,
    grundpreisCent: grund?.cent ?? null,
    grundpreisEinheit: grund?.einheit ?? null,
    ...appFelder(
      preisCent,
      o.loyaltyFormattedPrice ? parsePreisCent(o.loyaltyFormattedPrice) : undefined,
      o.loyaltyBasePrice ? parseGrundpreis(o.loyaltyBasePrice) : undefined,
      grund?.einheit ?? null,
    ),
    gebindePreise: [],
    gueltigVon: o.salesFrom || o.dateFrom || null,
    gueltigBis: o.salesTo || o.dateTo || null,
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
    const liste = daten.props.offerData.cycles
      .flatMap((c) => c.categories.flatMap((k) => k.offers.map(kauflandAngebot)))
      .filter((a): a is AngebotEingabe => a !== undefined);
    return nachArtikelId(liste);
  };
}
