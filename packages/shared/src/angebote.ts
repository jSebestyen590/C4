import { z } from 'zod';
import { mengeAnzeigen, VERPACKUNGSEINHEITEN } from './waren';

// Angebote der Märkte (see docs/plans/angebote.md): weekly offers of a few supermarkets, a Merkliste of
// Waren and a price comparison. Prices are always gross, in cents. Dates are `YYYY-MM-DD`.

export const MARKT_IDS = ['selgros', 'globus', 'kaufland', 'hit'] as const;
export type MarktId = (typeof MARKT_IDS)[number];
export const marktSchema = z.enum(MARKT_IDS, 'Bitte wähle einen Markt.');

export interface Markt {
  id: MarktId;
  label: string;
  /** Branch whose offers are fetched. */
  filiale: string;
  kurz: string;
  /** Inactive markets are not fetched and not shown. */
  aktiv: boolean;
  /** Selgros / Hit: numeric market id in the source API. */
  marktId?: number;
  /** Globus: branch code in the leaflet URL. */
  filialKuerzel?: string;
  /** Kaufland: branch id (store selection). */
  filialId?: string;
}

export const MAERKTE: readonly Markt[] = [
  {
    id: 'selgros',
    label: 'Selgros',
    filiale: 'Leipzig',
    kurz: 'Selgros',
    aktiv: true,
    marktId: 130,
  },
  {
    id: 'globus',
    label: 'Globus',
    filiale: 'Markkleeberg-Wachau',
    kurz: 'Globus',
    aktiv: true,
    filialKuerzel: 'wac',
  },
  {
    id: 'kaufland',
    label: 'Kaufland',
    filiale: 'Leipzig-Paunsdorf',
    kurz: 'Kaufland',
    aktiv: true,
    filialId: 'DE3140',
  },
  { id: 'hit', label: 'HIT', filiale: 'Leipzig', kurz: 'HIT', aktiv: true, marktId: 1752 },
];

export const marktVon = (id: MarktId): Markt => {
  const m = MAERKTE.find((x) => x.id === id);
  if (!m) throw new Error(`Unbekannter Markt: ${id}`);
  return m;
};

export const GRUNDPREIS_EINHEITEN = ['l', 'kg', 'stk'] as const;
export type GrundpreisEinheit = (typeof GRUNDPREIS_EINHEITEN)[number];

export const ZUORDNUNG_ARTEN = ['fest', 'ausgeschlossen'] as const;
export type ZuordnungArt = (typeof ZUORDNUNG_ARTEN)[number];

export const ABRUF_STATI = ['laeuft', 'ok', 'fehler'] as const;
export type AbrufStatus = (typeof ABRUF_STATI)[number];

/** Search words per Ware and their number are limited to keep the matching cheap. */
export const SUCHBEGRIFFE_MAX = 20;
export const SUCHBEGRIFF_MAX_LAENGE = 100;

// ----- Schemas

export const gebindePreisSchema = z.object({
  bezeichnung: z.string(),
  inhalt: z.string().nullable(),
  preisCent: z.number().int(),
});
export type GebindePreis = z.infer<typeof gebindePreisSchema>;

export const angebotDtoSchema = z.object({
  id: z.string(),
  markt: marktSchema,
  marktArtikelId: z.string(),
  titel: z.string(),
  marke: z.string().nullable(),
  mengeText: z.string().nullable(),
  preisCent: z.number().int(),
  stattPreisCent: z.number().int().nullable(),
  grundpreisCent: z.number().int().nullable(),
  grundpreisEinheit: z.enum(GRUNDPREIS_EINHEITEN).nullable(),
  /** Price "with app" (Kaufland Card, HIT app), lower than `preisCent`; null when there is none. */
  appPreisCent: z.number().int().nullable(),
  appGrundpreisCent: z.number().int().nullable(),
  gebindePreise: z.array(gebindePreisSchema),
  gueltigVon: z.string().nullable(),
  gueltigBis: z.string().nullable(),
  ean: z.string().nullable(),
});
export type AngebotDto = z.infer<typeof angebotDtoSchema>;

export const zuordnungDtoSchema = z.object({
  id: z.string(),
  wareId: z.string(),
  markt: marktSchema,
  marktArtikelId: z.string(),
  art: z.enum(ZUORDNUNG_ARTEN),
  titel: z.string(),
  angelegtAm: z.string(),
});
export type ZuordnungDto = z.infer<typeof zuordnungDtoSchema>;

export const inhaltSchema = z.object({ menge: z.number(), einheit: z.enum(['l', 'kg']) });
/** A filling quantity in base units (l or kg). */
export type Inhalt = z.infer<typeof inhaltSchema>;

/** The Ware's standard Gebinde in l/kg: `anzahl` single units of `inhalt` per `verpackungseinheit` (12 x 1 l Kasten). */
export const standardGebindeSchema = z.object({
  anzahl: z.number().int().positive(),
  inhalt: inhaltSchema,
  verpackungseinheit: z.enum(VERPACKUNGSEINHEITEN),
});
export type StandardGebinde = z.infer<typeof standardGebindeSchema>;

/** Price of an offer scaled to the standard Gebinde and where it comes from. */
export const angebotGebindePreisSchema = z.object({
  cent: z.number().int(),
  quelle: z.enum(['gebinde', 'hochgerechnet', 'grundpreis']),
  /**
   * How the price was scaled: `hochgerechnet` = number of offers per Gebinde (6 x 3,99 €), `grundpreis` = quantity of
   * the Gebinde in the Grundpreis unit (12 l x 0,83 €/l), `gebinde` = 1.
   */
  faktor: z.number().positive(),
});
export type AngebotGebindePreis = z.infer<typeof angebotGebindePreisSchema>;

export const merklisteEintragDtoSchema = z.object({
  ware: z.object({
    id: z.string(),
    name: z.string(),
    aliase: z.array(z.string()),
    archiviert: z.boolean(),
    /** Filling quantities of the Ware's Gebinde (l/kg); empty means no content filter. */
    inhalte: z.array(inhaltSchema),
    /** The standard Gebinde in l/kg (null: none, Stk, archived); offers are compared per this Gebinde. */
    standardGebinde: standardGebindeSchema.nullable(),
  }),
  suchbegriffe: z.array(z.string()),
  /** False: the Ware is excluded from the comparison (opt-out). */
  vergleichen: z.boolean(),
  zuordnungen: z.array(zuordnungDtoSchema),
});
export type MerklisteEintragDto = z.infer<typeof merklisteEintragDtoSchema>;

export const vergleichTrefferSchema = z.object({
  markt: marktSchema,
  /** The cheapest matching offer of this market: valid today if there is one, else the earliest upcoming. */
  angebot: angebotDtoSchema,
  /** Number of matching offers of this market that are not expired. */
  anzahl: z.number().int(),
  /** The Ware has a content filter but the offer shows no recognisable content. */
  inhaltUnbekannt: z.boolean(),
  /** Price of `angebot` per standard Gebinde of the Ware, null when it cannot be derived. */
  gebindePreis: angebotGebindePreisSchema.nullable(),
});
export type VergleichTreffer = z.infer<typeof vergleichTrefferSchema>;

export const vergleichAngebotSchema = z.object({
  markt: marktSchema,
  angebot: angebotDtoSchema,
  inhaltUnbekannt: z.boolean(),
  gebindePreis: angebotGebindePreisSchema.nullable(),
});
export type VergleichAngebot = z.infer<typeof vergleichAngebotSchema>;

export const vergleichDtoSchema = z.object({
  wareId: z.string(),
  name: z.string(),
  /** The Ware's standard Gebinde (l/kg) the prices are scaled to; null when there is none. */
  standardGebinde: standardGebindeSchema.nullable(),
  /** One per market with a match, cheapest first. */
  treffer: z.array(vergleichTrefferSchema),
  /** All matching offers that are not expired (for the daily overview). */
  angebote: z.array(vergleichAngebotSchema),
});
export type VergleichDto = z.infer<typeof vergleichDtoSchema>;

export const abrufStandDtoSchema = z.object({
  markt: marktSchema,
  /** The latest fetch, whatever its outcome. */
  letzter: z
    .object({
      status: z.enum(ABRUF_STATI),
      zeit: z.string(),
      anzahl: z.number().int().nullable(),
      fehler: z.string().nullable(),
    })
    .nullable(),
  /** Time of the latest successful fetch (the data shown comes from it). */
  letzterErfolgAm: z.string().nullable(),
});
export type AbrufStandDto = z.infer<typeof abrufStandDtoSchema>;

// ----- Input schemas

export const merklisteSetzenSchema = z.object({
  suchbegriffe: z
    .array(
      z
        .string('Bitte gib einen Suchbegriff an.')
        .trim()
        .min(1, 'Der Suchbegriff darf nicht leer sein.')
        .max(SUCHBEGRIFF_MAX_LAENGE, 'Der Suchbegriff ist zu lang.'),
    )
    .max(SUCHBEGRIFFE_MAX, 'Es sind höchstens 20 Suchbegriffe möglich.'),
  vergleichen: z.boolean(),
});
export type MerklisteSetzenEingabe = z.infer<typeof merklisteSetzenSchema>;

/** Several opt-out switches of the Merkliste at once (search terms stay as they are). */
export const merklisteVergleichenSchema = z.object({
  aenderungen: z
    .array(
      z.object({
        wareId: z.string('Bitte gib eine Ware an.').min(1, 'Bitte gib eine Ware an.'),
        vergleichen: z.boolean('Bitte gib an, ob die Ware verglichen wird.'),
      }),
    )
    .min(1, 'Bitte gib mindestens eine Änderung an.')
    .max(1000, 'Es sind höchstens 1000 Änderungen möglich.'),
});
export type MerklisteVergleichenEingabe = z.infer<typeof merklisteVergleichenSchema>;

export const zuordnungEingabeSchema = z.object({
  wareId: z.string('Bitte wähle eine Ware.').min(1, 'Bitte wähle eine Ware.'),
  markt: marktSchema,
  marktArtikelId: z.string('Der Artikel fehlt.').min(1, 'Der Artikel fehlt.'),
  art: z.enum(ZUORDNUNG_ARTEN, 'Bitte wähle fest oder ausgeschlossen.'),
  titel: z.string('Der Titel fehlt.').trim().min(1, 'Der Titel fehlt.').max(300),
});
export type ZuordnungEingabe = z.infer<typeof zuordnungEingabeSchema>;

// ----- Pure logic

/** Lower case, umlauts to ae/oe/ue/ss, punctuation removed, whitespace collapsed. */
export function titelNorm(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type Durchsuchbar = Pick<AngebotDto, 'marke'> & { titelNorm: string };

/** Whether all words of the search term occur in the normalised title plus brand. */
export function trifft(suchbegriff: string, angebot: Durchsuchbar): boolean {
  return trifftWoerter(suchbegriffWoerter(suchbegriff), angebot);
}

const woerterCache = new Map<string, string[]>();
function suchbegriffWoerter(suchbegriff: string): string[] {
  let woerter = woerterCache.get(suchbegriff);
  if (!woerter) {
    woerter = titelNorm(suchbegriff).split(' ').filter(Boolean);
    if (woerterCache.size > 5000) woerterCache.clear();
    woerterCache.set(suchbegriff, woerter);
  }
  return woerter;
}

// Haystack (title plus brand) per offer object, computed once.
const heuCache = new WeakMap<object, string>();
function heuhaufen(angebot: Durchsuchbar): string {
  let heu = heuCache.get(angebot);
  if (heu === undefined) {
    heu = `${angebot.titelNorm} ${titelNorm(angebot.marke ?? '')}`;
    heuCache.set(angebot, heu);
  }
  return heu;
}

function trifftWoerter(woerter: readonly string[], angebot: Durchsuchbar): boolean {
  if (woerter.length === 0) return false;
  const heu = heuhaufen(angebot);
  return woerter.every((w) => heu.includes(w));
}

/** An offer as the logic sees it: the DTO plus its normalised title. */
export type AngebotMitNorm = AngebotDto & { titelNorm: string };
export const mitTitelNorm = (a: AngebotDto): AngebotMitNorm => {
  const mitNorm = { ...a, titelNorm: titelNorm(a.titel) };
  originale.set(mitNorm, a);
  return mitNorm;
};
// The plain DTO behind an `AngebotMitNorm`, so results don't copy the offer again for every Ware.
const originale = new WeakMap<object, AngebotDto>();

export interface TrefferWare {
  id: string;
  name: string;
  aliase: readonly string[];
  /** Filling quantities of the Ware's Gebinde; empty means no content filter. */
  inhalte: readonly Inhalt[];
}

const INHALT_ZAHL = String.raw`(\d+(?:[.,]\d+)?)`;
const INHALT_RE = new RegExp(
  String.raw`(?:(\d+)\s*[x×]\s*)?${INHALT_ZAHL}(?:\s*[/-]\s*${INHALT_ZAHL})?\s*-?\s*(ml|cl|liter|ltr|kg|g|l)(?![a-zäöüß])`,
  'gi',
);
const INHALT_FAKTOR: Record<string, [Inhalt['einheit'], number]> = {
  ml: ['l', 1000],
  cl: ['l', 100],
  l: ['l', 1],
  liter: ['l', 1],
  ltr: ['l', 1],
  g: ['kg', 1000],
  kg: ['kg', 1],
};

/** `anzahl` single units of `inhalt` in one pack of an offer (`12 x 1 l`: 12 x 1 l). */
export interface Packung {
  anzahl: number;
  inhalt: Inhalt;
}

function packungenAus(text: string): Packung[] {
  const gefunden: Packung[] = [];
  for (const m of text.matchAll(INHALT_RE)) {
    const [einheit, teiler] = INHALT_FAKTOR[m[4]!.toLowerCase()]!;
    const anzahl = m[1] === undefined ? 1 : Number(m[1]);
    for (const zahl of [m[2], m[3]]) {
      if (zahl === undefined) continue;
      const menge = Math.round((Number(zahl.replace(',', '.')) / teiler) * 1e6) / 1e6;
      if (
        menge > 0 &&
        anzahl > 0 &&
        !gefunden.some((p) => p.inhalt.einheit === einheit && p.inhalt.menge === menge)
      ) {
        gefunden.push({ anzahl, inhalt: { menge, einheit } });
      }
    }
  }
  return gefunden;
}

/** The packs of an offer (count and single content): from `mengeText`, only if none is found there from the title. */
export function angebotPackungen(a: Pick<AngebotDto, 'titel' | 'mengeText'>): Packung[] {
  const gemerkt = packungenCache.get(a);
  if (gemerkt && gemerkt.titel === a.titel && gemerkt.mengeText === a.mengeText) {
    return gemerkt.packungen;
  }
  const ausMenge = a.mengeText ? packungenAus(a.mengeText) : [];
  const packungen = ausMenge.length > 0 ? ausMenge : packungenAus(a.titel);
  packungenCache.set(a, { titel: a.titel, mengeText: a.mengeText, packungen });
  return packungen;
}

// Packs per offer object (the regex runs once per offer, not once per Ware); callers must not mutate the result.
const packungenCache = new WeakMap<
  object,
  { titel: string; mengeText: string | null; packungen: Packung[] }
>();

/**
 * The single filling quantities of an offer: from `mengeText`, only if none is found there from the title.
 * `12 x 1 l` gives 1 l (the count has no unit); `0,7/0,5 l` gives both.
 */
export function angebotInhalte(a: Pick<AngebotDto, 'titel' | 'mengeText'>): Inhalt[] {
  return angebotPackungen(a).map((p) => p.inhalt);
}

/** Number of single units in the offer's pack (`12 x 1 l`: 12); 1 when none is stated. */
export function angebotAnzahl(a: Pick<AngebotDto, 'titel' | 'mengeText'>): number {
  return angebotPackungen(a)[0]?.anzahl ?? 1;
}

const gleicherInhalt = (a: Inhalt, b: Inhalt) =>
  a.einheit === b.einheit && Math.abs(a.menge - b.menge) < 0.0005;

/** The pack of the offer used for scaling: the only recognised one, or among several the one equal to the standard. */
export function gebindePackung(
  a: Pick<AngebotDto, 'titel' | 'mengeText'>,
  standard: StandardGebinde,
): Packung | undefined {
  const packungen = angebotPackungen(a);
  return packungen.length === 1
    ? packungen[0]
    : packungen.find((p) => gleicherInhalt(p.inhalt, standard.inhalt));
}

type MitPreis = Pick<AngebotDto, 'preisCent' | 'appPreisCent'>;
type MitGrundpreis = MitPreis & Pick<AngebotDto, 'grundpreisCent' | 'appGrundpreisCent'>;

/** The decisive price: the app price when there is one, else the normal offer price. */
export const wirksamerPreis = (a: MitPreis): number => a.appPreisCent ?? a.preisCent;

/**
 * The decisive Grundpreis: the app Grundpreis, else the normal one scaled by app price / price, else the normal one.
 */
export function wirksamerGrundpreis(a: MitGrundpreis): number | null {
  if (a.appGrundpreisCent !== null) return a.appGrundpreisCent;
  if (a.appPreisCent !== null && a.grundpreisCent !== null && a.preisCent > 0) {
    return Math.round((a.grundpreisCent * a.appPreisCent) / a.preisCent);
  }
  return a.grundpreisCent;
}

/**
 * The price of an offer per standard Gebinde of the Ware (from the decisive price and Grundpreis). From the recognised pack when its unit matches
 * (`gebinde` if it already is that Gebinde, else `hochgerechnet`), otherwise from the Grundpreis in the same
 * unit (`grundpreis`); null when neither works or there is no standard Gebinde.
 */
export function gebindePreis(
  a: Pick<AngebotDto, 'titel' | 'mengeText' | 'grundpreisEinheit'> & MitGrundpreis,
  standard: StandardGebinde | null,
): AngebotGebindePreis | null {
  if (!standard) return null;
  const gesamt = standard.anzahl * standard.inhalt.menge;
  const packung = gebindePackung(a, standard);
  if (packung && packung.inhalt.einheit === standard.inhalt.einheit) {
    const quelle =
      packung.anzahl === standard.anzahl && gleicherInhalt(packung.inhalt, standard.inhalt)
        ? 'gebinde'
        : 'hochgerechnet';
    const faktor = gesamt / (packung.anzahl * packung.inhalt.menge);
    return { cent: Math.round(wirksamerPreis(a) * faktor), quelle, faktor };
  }
  const grund = wirksamerGrundpreis(a);
  if (grund !== null && grund > 0 && a.grundpreisEinheit === standard.inhalt.einheit) {
    // No pack recognised: the quantity the price covers, from price / Grundpreis. The Grundpreis is rounded, so
    // within 5 % it is the Gebinde (or the single unit) after all; only otherwise scale by the Grundpreis.
    const menge = wirksamerPreis(a) / grund;
    const nah = (soll: number) => Math.abs(menge - soll) <= soll * 0.05;
    if (nah(gesamt)) return { cent: wirksamerPreis(a), quelle: 'gebinde', faktor: 1 };
    if (standard.anzahl > 1 && nah(standard.inhalt.menge)) {
      return {
        cent: wirksamerPreis(a) * standard.anzahl,
        quelle: 'hochgerechnet',
        faktor: standard.anzahl,
      };
    }
    return { cent: Math.round(grund * gesamt), quelle: 'grundpreis', faktor: gesamt };
  }
  return null;
}

/** `{1, 'l'}` -> `1 l`, `{0.33, 'l'}` -> `0,33 l` */
export function formatInhalt(i: Inhalt): string {
  return `${mengeAnzeigen(i.menge)} ${i.einheit}`;
}

/** The Ware filters by content but the offer shows none we can read. */
export function inhaltUnbekannt(
  ware: Pick<TrefferWare, 'inhalte'>,
  angebot: Pick<AngebotDto, 'titel' | 'mengeText'>,
): boolean {
  return ware.inhalte.length > 0 && angebotInhalte(angebot).length === 0;
}

function inhaltPasst(
  ware: Pick<TrefferWare, 'inhalte'>,
  angebot: Pick<AngebotDto, 'titel' | 'mengeText'>,
) {
  if (ware.inhalte.length === 0) return true;
  const inhalte = angebotInhalte(angebot);
  if (inhalte.length === 0) return true;
  return inhalte.some((a) => ware.inhalte.some((w) => gleicherInhalt(w, a)));
}

/**
 * The offers matching a Ware: `fest` assignments always match, `ausgeschlossen` never, the rest is decided
 * by the search terms (the Ware's name and aliases when there are none) and, if the Ware has Gebinde in
 * l/kg, by the content (offers without a recognisable content stay).
 */
export function treffer<A extends AngebotMitNorm>(
  ware: TrefferWare,
  suchbegriffe: readonly string[],
  zuordnungen: readonly Pick<ZuordnungDto, 'wareId' | 'markt' | 'marktArtikelId' | 'art'>[],
  angebote: readonly A[],
): A[] {
  const eigene = zuordnungen.filter((z) => z.wareId === ware.id);
  const schluessel = (markt: string, artikel: string) => `${markt}:${artikel}`;
  const fest = new Set(
    eigene.filter((z) => z.art === 'fest').map((z) => schluessel(z.markt, z.marktArtikelId)),
  );
  const aus = new Set(
    eigene
      .filter((z) => z.art === 'ausgeschlossen')
      .map((z) => schluessel(z.markt, z.marktArtikelId)),
  );
  const begriffe = (suchbegriffe.length > 0 ? suchbegriffe : [ware.name, ...ware.aliase]).map(
    suchbegriffWoerter,
  );
  return angebote.filter((a) => {
    if (fest.size > 0 || aus.size > 0) {
      const k = schluessel(a.markt, a.marktArtikelId);
      if (fest.has(k)) return true;
      if (aus.has(k)) return false;
    }
    return begriffe.some((b) => trifftWoerter(b, a)) && inhaltPasst(ware, a);
  });
}

type Vergleichbar = Pick<AngebotDto, 'grundpreisEinheit'> & MitGrundpreis;

/** Negative when `a` is cheaper: by Grundpreis when both have one in the same unit, otherwise by price. */
export function vergleichePreis(a: Vergleichbar, b: Vergleichbar): number {
  const ga = wirksamerGrundpreis(a);
  const gb = wirksamerGrundpreis(b);
  if (
    ga !== null &&
    gb !== null &&
    a.grundpreisEinheit !== null &&
    a.grundpreisEinheit === b.grundpreisEinheit
  ) {
    return ga - gb;
  }
  return wirksamerPreis(a) - wirksamerPreis(b);
}

/** The offer is valid on `tag` (`YYYY-MM-DD`); a missing start or end is open. */
export function angebotGiltAm(
  a: Pick<AngebotDto, 'gueltigVon' | 'gueltigBis'>,
  tag: string,
): boolean {
  return (
    (a.gueltigVon === null || a.gueltigVon <= tag) && (a.gueltigBis === null || a.gueltigBis >= tag)
  );
}

/** The offer's end lies before `heute`. */
export const angebotAbgelaufen = (a: Pick<AngebotDto, 'gueltigBis'>, heute: string): boolean =>
  a.gueltigBis !== null && a.gueltigBis < heute;

const ohneNorm = (a: AngebotMitNorm): AngebotDto => {
  const original = originale.get(a);
  if (original) return original;
  const angebot: AngebotDto = { ...a };
  delete (angebot as Partial<AngebotMitNorm>).titelNorm;
  return angebot;
};

interface MitGebindePreis {
  angebot: Vergleichbar;
  gebindePreis: AngebotGebindePreis | null;
}

/**
 * The cheapest of several offers: by price per standard Gebinde when all have one (a consistent order),
 * otherwise as `vergleichePreis`.
 */
function guenstigsterGebinde<T extends MitGebindePreis>(liste: readonly T[]): T {
  if (liste.every((t) => t.gebindePreis !== null)) {
    return liste.reduce((x, y) => (y.gebindePreis!.cent < x.gebindePreis!.cent ? y : x));
  }
  return liste.reduce((x, y) => (vergleichePreis(y.angebot, x.angebot) < 0 ? y : x));
}

/** Markets ordered by price per standard Gebinde when all have one, otherwise by Grundpreis/price. */
function sortiereMaerkte<T extends MitGebindePreis>(liste: T[]): T[] {
  if (liste.length > 0 && liste.every((t) => t.gebindePreis !== null)) {
    return liste.sort((a, b) => a.gebindePreis!.cent - b.gebindePreis!.cent);
  }
  const gleicheEinheit =
    liste.length > 0 &&
    liste.every(
      (t) =>
        wirksamerGrundpreis(t.angebot) !== null &&
        t.angebot.grundpreisEinheit === liste[0]!.angebot.grundpreisEinheit,
    );
  return liste.sort((a, b) =>
    gleicheEinheit
      ? wirksamerGrundpreis(a.angebot)! - wirksamerGrundpreis(b.angebot)!
      : wirksamerPreis(a.angebot) - wirksamerPreis(b.angebot),
  );
}

/**
 * Comparison of the Merkliste: per Ware (archived and opted-out ones are skipped, Waren without a match are
 * left out) the cheapest match of each market,
 * cheapest market first. Expired offers are dropped. Per market the offers valid on `heute` come first; if
 * there are none, the cheapest of those starting earliest. Markets are ranked by price per standard Gebinde
 * when every best offer has one, else by Grundpreis when every one has it in the same unit, else by price.
 */
export function vergleich(
  eintraege: readonly MerklisteEintragDto[],
  angebote: readonly AngebotDto[],
  heute: string,
): VergleichDto[] {
  const mitNorm = angebote.filter((a) => !angebotAbgelaufen(a, heute)).map(mitTitelNorm);
  const ergebnis: VergleichDto[] = [];
  for (const e of eintraege) {
    if (e.ware.archiviert || !e.vergleichen) continue;
    const gefunden = treffer(e.ware, e.suchbegriffe, e.zuordnungen, mitNorm);
    if (gefunden.length === 0) continue;
    const jeMarkt = new Map<MarktId, AngebotMitNorm[]>();
    for (const a of gefunden) jeMarkt.set(a.markt, [...(jeMarkt.get(a.markt) ?? []), a]);
    const beste: VergleichTreffer[] = [];
    for (const [markt, liste] of jeMarkt) {
      let kandidaten = liste.filter((a) => angebotGiltAm(a, heute));
      if (kandidaten.length === 0) {
        const fruehest = liste.reduce(
          (m, a) => (a.gueltigVon! < m ? a.gueltigVon! : m),
          liste[0]!.gueltigVon!,
        );
        kandidaten = liste.filter((a) => a.gueltigVon === fruehest);
      }
      const bester = guenstigsterGebinde(
        kandidaten.map((a) => ({
          angebot: a,
          gebindePreis: gebindePreis(a, e.ware.standardGebinde),
        })),
      );
      const angebot = ohneNorm(bester.angebot);
      beste.push({
        markt,
        angebot,
        anzahl: liste.length,
        inhaltUnbekannt: inhaltUnbekannt(e.ware, angebot),
        gebindePreis: bester.gebindePreis,
      });
    }
    sortiereMaerkte(beste);
    const alle: VergleichAngebot[] = gefunden.map((a) => ({
      markt: a.markt,
      angebot: ohneNorm(a),
      inhaltUnbekannt: inhaltUnbekannt(e.ware, a),
      gebindePreis: gebindePreis(a, e.ware.standardGebinde),
    }));
    ergebnis.push({
      wareId: e.ware.id,
      name: e.ware.name,
      standardGebinde: e.ware.standardGebinde,
      treffer: beste,
      angebote: alle,
    });
  }
  return ergebnis;
}

export interface TagesWare {
  wareId: string;
  name: string;
  standardGebinde: StandardGebinde | null;
  /** Per market the cheapest offer of the day, cheapest first. */
  maerkte: VergleichAngebot[];
}

export interface Tag {
  /** `YYYY-MM-DD` */
  tag: string;
  waren: TagesWare[];
}

/** `YYYY-MM-DD` plus `n` days (calendar arithmetic, no time zone involved). */
function tagPlus(tag: string, n: number): string {
  const d = new Date(`${tag}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Daily overview: the days from `heute` on (Sundays skipped, the markets are closed), per day the Waren with
 * their offers valid that day, per Ware the cheapest offer of each market. Days without offers are left out.
 * An offer without any date counts for `heute` only.
 */
export function tagesUebersicht(
  vergleiche: readonly VergleichDto[],
  heute: string,
  anzahlTage = 14,
): Tag[] {
  const tage: Tag[] = [];
  for (let i = 0; i < anzahlTage; i++) {
    const tag = tagPlus(heute, i);
    if (new Date(`${tag}T00:00:00Z`).getUTCDay() === 0) continue;
    const waren: TagesWare[] = [];
    for (const v of [...vergleiche].sort((a, b) => a.name.localeCompare(b.name, 'de'))) {
      const jeMarkt = new Map<MarktId, VergleichAngebot[]>();
      for (const t of v.angebote) {
        const ohneDatum = t.angebot.gueltigVon === null && t.angebot.gueltigBis === null;
        if (ohneDatum ? tag !== heute : !angebotGiltAm(t.angebot, tag)) continue;
        jeMarkt.set(t.markt, [...(jeMarkt.get(t.markt) ?? []), t]);
      }
      const maerkte = sortiereMaerkte([...jeMarkt.values()].map(guenstigsterGebinde));
      if (maerkte.length > 0)
        waren.push({ wareId: v.wareId, name: v.name, standardGebinde: v.standardGebinde, maerkte });
    }
    if (waren.length > 0) tage.push({ tag, waren });
  }
  return tage;
}

// ----- Price parsers

/** One number in a price text: "0,45", "1.79", "1.234,50" (dot as thousands separator) to cents. */
function zahlZuCent(zahl: string): number | undefined {
  let z = zahl;
  if (z.includes(',')) z = z.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(z)) z = z.replace(/\./g, '');
  const n = Number(z);
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
}

const ZAHL = /\d{1,7}(?:[.,]\d{1,3}){0,2}/g;

/** The first amount of a price text ("0,45 €", "1.79", "1.99*") in cents. */
export function parsePreisCent(text: string): number | undefined {
  const m = text.match(/\d{1,7}(?:[.,]\d{1,3}){0,2}/);
  return m ? zahlZuCent(m[0]) : undefined;
}

export interface Grundpreis {
  cent: number;
  einheit: GrundpreisEinheit;
}

const EINHEIT_FAKTOR: Record<string, { einheit: GrundpreisEinheit; faktor: number }> = {
  kg: { einheit: 'kg', faktor: 1 },
  g: { einheit: 'kg', faktor: 0.001 },
  l: { einheit: 'l', faktor: 1 },
  ml: { einheit: 'l', faktor: 0.001 },
  st: { einheit: 'stk', faktor: 1 },
  stk: { einheit: 'stk', faktor: 1 },
  stück: { einheit: 'stk', faktor: 1 },
};

/**
 * A Grundpreis text ("1 kg = 3.00", "(1 l = 0.83)", "100 g = 1.20 €", "(1 kg = 7.90 - 9.30)") as cents per
 * kg, l or Stück. Ranges take the lower value.
 */
export function parseGrundpreis(text: string): Grundpreis | undefined {
  const m = text.match(
    /(\d{1,5}(?:[.,]\d{1,3})?)\s{0,3}(kg|ml|g|l|stück|stk|st)(?![a-zäöüß])\.?\s{0,3}=\s{0,3}([^)]{0,40})/i,
  );
  if (!m) return undefined;
  const menge = Number(m[1]!.replace(',', '.'));
  const einheit = EINHEIT_FAKTOR[m[2]!.toLowerCase()];
  if (!einheit || !(menge > 0)) return undefined;
  const preise = (m[3]!.match(ZAHL) ?? [])
    .map(zahlZuCent)
    .filter((c): c is number => c !== undefined);
  if (preise.length === 0) return undefined;
  const cent = Math.min(...preise);
  return { cent: Math.round(cent / (menge * einheit.faktor)), einheit: einheit.einheit };
}

const GRUNDPREIS_AUSDRUCK =
  /(\d{1,5}(?:[.,]\d{1,3})?)\s{0,3}(kg|ml|g|l|stück|stk|st)(?![a-zäöüß])\.?\s{0,3}[=:]\s{0,3}(\d{1,7}(?:[.,]\d{1,3}){0,2}(?:\s{0,3}[-\u2013\u2014]\s{0,3}\d{1,7}(?:[.,]\d{1,3}){0,2})?)/gi;

/** Matches of the Grundpreis expressions in `text` (see `parseGrundpreise`), with their position. */
function grundpreisTreffer(text: string): { grund: Grundpreis; start: number; ende: number }[] {
  const treffer: { grund: Grundpreis; start: number; ende: number }[] = [];
  for (const m of text.matchAll(GRUNDPREIS_AUSDRUCK)) {
    const menge = Number(m[1]!.replace(',', '.'));
    const einheit = EINHEIT_FAKTOR[m[2]!.toLowerCase()];
    if (!einheit || !(menge > 0)) continue;
    const preise = (m[3]!.match(ZAHL) ?? [])
      .map(zahlZuCent)
      .filter((c): c is number => c !== undefined);
    if (preise.length === 0) continue;
    treffer.push({
      grund: {
        cent: Math.round(Math.min(...preise) / (menge * einheit.faktor)),
        einheit: einheit.einheit,
      },
      start: m.index,
      ende: m.index + m[0].length,
    });
  }
  return treffer;
}

/**
 * All Grundpreis expressions of a text in order ("1 l = 0.92 1 l = 0.83", "1 kg: 8.80-10.12"), `=` or `:`, a range
 * takes the lower value.
 */
export const parseGrundpreise = (text: string): Grundpreis[] =>
  grundpreisTreffer(text).map((t) => t.grund);

/** The text without its Grundpreis expressions and a "+ Pfand 3.30" part; trimmed, no dangling commas. */
export function ohneGrundpreise(text: string): string {
  let rest = '';
  let pos = 0;
  for (const t of grundpreisTreffer(text)) {
    rest += text.slice(pos, t.start);
    pos = t.ende;
  }
  rest += text.slice(pos);
  return rest
    .replace(/\+\s*Pfand\s*\d[\d.,]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;]+|[\s,;]+$/g, '');
}
