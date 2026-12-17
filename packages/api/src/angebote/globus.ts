import { z } from 'zod';
import {
  angebotPackungen,
  marktVon,
  ohneGrundpreise,
  parseGrundpreise,
  parsePreisCent,
} from '@c4/shared';
import type { AngebotEingabe } from '../angebote';
import {
  appFelder,
  entitiesDekodieren,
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
  mgprice: z.string().nullish(),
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
  const titel = entitiesDekodieren(a.title).trim();
  const subtitle = a.subtitle ? entitiesDekodieren(a.subtitle) : null;
  const menge = textOderNull(a.menge ? entitiesDekodieren(a.menge) : null);
  const statt = a.dsp && /statt/i.test(a.dsp) ? parsePreisCent(a.dsp) : undefined;
  // `mgprice` is the app price ("Mein Globus"); the subtitle then holds two Grundpreise: normal, then app.
  const appPreis = a.mgprice ? parsePreisCent(a.mgprice) : undefined;
  const grundpreise = subtitle ? parseGrundpreise(subtitle) : [];
  const grund = grundpreise[0];
  const app = appFelder(preisCent, appPreis, grundpreise[1], grund?.einheit ?? null);
  // A subtitle that is no Grundpreis is more description of the article: append it to the title.
  const zusatz = subtitle && !grund ? textOderNull(subtitle) : null;
  // Without a quantity in `menge` ("je Kiste") the pack stands in the subtitle ("je 12 x 1 l-PET-Flasche").
  let mengeText = menge;
  const rest = subtitle && grund ? textOderNull(ohneGrundpreise(subtitle)) : null;
  if (
    rest &&
    angebotPackungen({ titel: '', mengeText: menge }).length === 0 &&
    angebotPackungen({ titel: '', mengeText: rest }).length > 0
  ) {
    mengeText = [menge, rest].filter(Boolean).join(' · ');
  }
  return {
    marktArtikelId: String(a.article_id),
    titel: [titel, zusatz].filter(Boolean).join(' '),
    marke: null,
    mengeText,
    preisCent,
    stattPreisCent: statt !== undefined && statt > preisCent ? statt : null,
    grundpreisCent: grund?.cent ?? null,
    grundpreisEinheit: grund?.einheit ?? null,
    ...app,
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
