import type { Grundpreis } from '@c4/shared';
import type { AngebotEingabe } from '../angebote';

/** Browser-like User-Agent: the market sites answer unknown clients with errors. */
export const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Timeout per request. */
export const ANFRAGE_TIMEOUT_MS = 20_000;

export interface MarktClientDeps {
  fetch?: typeof fetch;
  jetzt?: () => Date;
}

/** Fetches the offers of one market (already deduplicated by `marktArtikelId`). */
export type MarktClient = () => Promise<AngebotEingabe[]>;

/** Request with timeout and browser-like headers; throws on a non-2xx answer. */
export async function marktAnfrage(
  deps: MarktClientDeps,
  name: string,
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Response> {
  const res = await (deps.fetch ?? fetch)(url, {
    ...init,
    headers: { 'User-Agent': USER_AGENT, ...init.headers },
    signal: AbortSignal.timeout(ANFRAGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${name} answered ${res.status}`);
  return res;
}

/** Keeps the first offer per `marktArtikelId`. */
export function nachArtikelId(liste: readonly AngebotEingabe[]): AngebotEingabe[] {
  const gesehen = new Map<string, AngebotEingabe>();
  for (const a of liste) if (!gesehen.has(a.marktArtikelId)) gesehen.set(a.marktArtikelId, a);
  return [...gesehen.values()];
}

/** Euro amount (number) to cents. */
export const euroZuCent = (euro: number): number => Math.round(euro * 100);

/** Calendar day (`YYYY-MM-DD`) in Europe/Berlin of an ISO timestamp; undefined if unparsable. */
export function datumBerlin(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(t);
}

/** Empty or whitespace-only text becomes null. */
export const textOderNull = (s: string | null | undefined): string | null => s?.trim() || null;

/**
 * The app price fields of an offer: the price only when it is lower than the normal one, the Grundpreis only
 * when it comes in the same unit as the normal Grundpreis (the unit is stored once per offer).
 */
export function appFelder(
  preisCent: number,
  appPreisCent: number | undefined | null,
  appGrund: Grundpreis | undefined,
  grundEinheit: string | null,
): Pick<AngebotEingabe, 'appPreisCent' | 'appGrundpreisCent'> {
  if (typeof appPreisCent !== 'number' || !(appPreisCent > 0) || appPreisCent >= preisCent) {
    return { appPreisCent: null, appGrundpreisCent: null };
  }
  return {
    appPreisCent,
    appGrundpreisCent: appGrund && appGrund.einheit === grundEinheit ? appGrund.cent : null,
  };
}

const ENTITIES: Record<string, string> = {
  quot: '"',
  amp: '&',
  lt: '<',
  gt: '>',
  apos: "'",
  nbsp: ' ',
};

/** Decodes the few HTML entities of an attribute value (named, `&#x7B;`, `&#123;`). */
export function entitiesDekodieren(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (voll, hex, dez, name) => {
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    if (dez) return String.fromCodePoint(parseInt(dez, 10));
    return ENTITIES[String(name).toLowerCase()] ?? voll;
  });
}
