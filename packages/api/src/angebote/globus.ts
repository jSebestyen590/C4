import { z } from 'zod';
import { marktVon, parseGrundpreis, parsePreisCent } from '@c4/shared';
import type { AngebotEingabe } from '../angebote';
import {
  marktAnfrage,
  nachArtikelId,
  textOderNull,
  type MarktClient,
  type MarktClientDeps,
} from './gemeinsam';

const artikelSchema = z.object({
  article_id: z.union([z.string(), z.number()]),
  title: z.string(),
  subtitle: z.string().nullish(),
  menge: z.string().nullish(),
  dsp: z.string().nullish(),
  price: z.string().nullish(),
  begin: z.string().nullish(),
  end: z.string().nullish(),
});

const antwortSchema = z.object({
  pages: z.array(z.object({ articles: z.array(artikelSchema).nullish() })),
});

type Artikel = z.infer<typeof artikelSchema>;

export function globusAngebot(a: Artikel): AngebotEingabe | undefined {
  const preisCent = a.price ? parsePreisCent(a.price) : undefined;
  if (preisCent === undefined) return undefined;
  const statt = a.dsp && /statt/i.test(a.dsp) ? parsePreisCent(a.dsp) : undefined;
  const grund = a.subtitle ? parseGrundpreis(a.subtitle) : undefined;
  // A subtitle that is no Grundpreis is more description of the article: append it to the title.
  const zusatz = a.subtitle && !grund ? textOderNull(a.subtitle) : null;
  return {
    marktArtikelId: String(a.article_id),
    titel: [a.title.trim(), zusatz].filter(Boolean).join(' '),
    marke: null,
    mengeText: textOderNull(a.menge),
    preisCent,
    stattPreisCent: statt !== undefined && statt > preisCent ? statt : null,
    grundpreisCent: grund?.cent ?? null,
    grundpreisEinheit: grund?.einheit ?? null,
    appPreisCent: null,
    appGrundpreisCent: null,
    gebindePreise: [],
    gueltigVon: a.begin || null,
    gueltigBis: a.end || null,
    ean: null,
  };
}

/** Globus: the JSON of the online leaflet of the current week. */
export function createGlobus(deps: MarktClientDeps = {}): MarktClient {
  const kuerzel = marktVon('globus').filialKuerzel;
  return async () => {
    const res = await marktAnfrage(
      deps,
      'Globus',
      `https://www.globus.de/faltblatt_online/aktuelle_woche/${kuerzel}/pageitems.json`,
    );
    const antwort = antwortSchema.parse(await res.json());
    const liste: AngebotEingabe[] = [];
    for (const seite of antwort.pages)
      for (const a of seite.articles ?? []) {
        const angebot = globusAngebot(a);
        if (angebot) liste.push(angebot);
      }
    return nachArtikelId(liste);
  };
}
