import { z } from 'zod';
import { mengeAnzeigen } from './waren';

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
  gebindePreise: z.array(gebindePreisSchema),
  gueltigVon: z.string().nullable(),
  gueltigBis: z.string().nullable(),
  bildUrl: z.string().nullable(),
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

export const merklisteEintragDtoSchema = z.object({
  ware: z.object({
    id: z.string(),
    name: z.string(),
    aliase: z.array(z.string()),
    archiviert: z.boolean(),
    /** Filling quantities of the Ware's Gebinde (l/kg); empty means no content filter. */
    inhalte: z.array(inhaltSchema),
  }),
  suchbegriffe: z.array(z.string()),
  zuordnungen: z.array(zuordnungDtoSchema),
});
export type MerklisteEintragDto = z.infer<typeof merklisteEintragDtoSchema>;

export const vergleichTrefferSchema = z.object({
  markt: marktSchema,
  /** The cheapest matching offer of this market. */
  angebot: angebotDtoSchema,
  /** Number of matching offers of this market. */
  anzahl: z.number().int(),
  /** The Ware has a content filter but the offer shows no recognisable content. */
  inhaltUnbekannt: z.boolean(),
});
export type VergleichTreffer = z.infer<typeof vergleichTrefferSchema>;

export const vergleichDtoSchema = z.object({
  wareId: z.string(),
  name: z.string(),
  /** One per market with a match, cheapest first. */
  treffer: z.array(vergleichTrefferSchema),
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
});
export type MerklisteSetzenEingabe = z.infer<typeof merklisteSetzenSchema>;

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
  const woerter = titelNorm(suchbegriff).split(' ').filter(Boolean);
  if (woerter.length === 0) return false;
  const heu = `${angebot.titelNorm} ${titelNorm(angebot.marke ?? '')}`;
  return woerter.every((w) => heu.includes(w));
}

/** An offer as the logic sees it: the DTO plus its normalised title. */
export type AngebotMitNorm = AngebotDto & { titelNorm: string };
export const mitTitelNorm = (a: AngebotDto): AngebotMitNorm => ({
  ...a,
  titelNorm: titelNorm(a.titel),
});

export interface TrefferWare {
  id: string;
  name: string;
  aliase: readonly string[];
  /** Filling quantities of the Ware's Gebinde; empty means no content filter. */
  inhalte: readonly Inhalt[];
}

const INHALT_ZAHL = String.raw`(\d+(?:[.,]\d+)?)`;
const INHALT_RE = new RegExp(
  String.raw`${INHALT_ZAHL}(?:\s*[/-]\s*${INHALT_ZAHL})?\s*-?\s*(ml|cl|liter|ltr|kg|g|l)(?![a-zäöüß])`,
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

function inhalteAus(text: string): Inhalt[] {
  const gefunden: Inhalt[] = [];
  for (const m of text.matchAll(INHALT_RE)) {
    const [einheit, teiler] = INHALT_FAKTOR[m[3]!.toLowerCase()]!;
    for (const zahl of [m[1], m[2]]) {
      if (zahl === undefined) continue;
      const menge = Math.round((Number(zahl.replace(',', '.')) / teiler) * 1e6) / 1e6;
      if (menge > 0 && !gefunden.some((i) => i.einheit === einheit && i.menge === menge)) {
        gefunden.push({ menge, einheit });
      }
    }
  }
  return gefunden;
}

/**
 * The single filling quantities of an offer: from `mengeText`, only if none is found there from the title.
 * `12 x 1 l` gives 1 l (the count has no unit); `0,7/0,5 l` gives both.
 */
export function angebotInhalte(a: Pick<AngebotDto, 'titel' | 'mengeText'>): Inhalt[] {
  const ausMenge = a.mengeText ? inhalteAus(a.mengeText) : [];
  return ausMenge.length > 0 ? ausMenge : inhalteAus(a.titel);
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
  return inhalte.some((a) =>
    ware.inhalte.some((w) => w.einheit === a.einheit && Math.abs(w.menge - a.menge) < 0.0005),
  );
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
  const begriffe = suchbegriffe.length > 0 ? suchbegriffe : [ware.name, ...ware.aliase];
  return angebote.filter((a) => {
    const k = schluessel(a.markt, a.marktArtikelId);
    if (fest.has(k)) return true;
    if (aus.has(k)) return false;
    return begriffe.some((b) => trifft(b, a)) && inhaltPasst(ware, a);
  });
}

type Vergleichbar = Pick<AngebotDto, 'preisCent' | 'grundpreisCent' | 'grundpreisEinheit'>;

/** Negative when `a` is cheaper: by Grundpreis when both have one in the same unit, otherwise by price. */
export function vergleichePreis(a: Vergleichbar, b: Vergleichbar): number {
  if (
    a.grundpreisCent !== null &&
    b.grundpreisCent !== null &&
    a.grundpreisEinheit !== null &&
    a.grundpreisEinheit === b.grundpreisEinheit
  ) {
    return a.grundpreisCent - b.grundpreisCent;
  }
  return a.preisCent - b.preisCent;
}

/**
 * Comparison of the Merkliste: per Ware (archived ones are skipped) the cheapest match of each market,
 * cheapest market first. Markets are ranked by Grundpreis only when every best offer has one in the same
 * unit (a consistent order), otherwise by price.
 */
export function vergleich(
  eintraege: readonly MerklisteEintragDto[],
  angebote: readonly AngebotDto[],
): VergleichDto[] {
  const mitNorm = angebote.map(mitTitelNorm);
  const ergebnis: VergleichDto[] = [];
  for (const e of eintraege) {
    if (e.ware.archiviert) continue;
    const gefunden = treffer(e.ware, e.suchbegriffe, e.zuordnungen, mitNorm);
    const jeMarkt = new Map<MarktId, AngebotMitNorm[]>();
    for (const a of gefunden) jeMarkt.set(a.markt, [...(jeMarkt.get(a.markt) ?? []), a]);
    const beste: VergleichTreffer[] = [];
    for (const [markt, liste] of jeMarkt) {
      const guenstigster = liste.reduce((x, y) => (vergleichePreis(y, x) < 0 ? y : x));
      const angebot: AngebotDto = { ...guenstigster };
      delete (angebot as Partial<AngebotMitNorm>).titelNorm;
      beste.push({
        markt,
        angebot,
        anzahl: liste.length,
        inhaltUnbekannt: inhaltUnbekannt(e.ware, angebot),
      });
    }
    const gleicheEinheit =
      beste.length > 0 &&
      beste.every(
        (t) =>
          t.angebot.grundpreisCent !== null &&
          t.angebot.grundpreisEinheit === beste[0]!.angebot.grundpreisEinheit,
      );
    beste.sort((a, b) =>
      gleicheEinheit
        ? a.angebot.grundpreisCent! - b.angebot.grundpreisCent!
        : a.angebot.preisCent - b.angebot.preisCent,
    );
    ergebnis.push({ wareId: e.ware.id, name: e.ware.name, treffer: beste });
  }
  return ergebnis;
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
