import { readFileSync } from 'node:fs';
import { berlinZeit } from './bedienung';
import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';

/**
 * API-Aufrufe mit dem Login-Token aus `.auth/state.json` (vom Setup-Projekt geschrieben), um Vorbedingungen
 * von Flow-Specs anzulegen und aufzuräumen. Pfade mit führendem Slash (`/api/...`), wie in `setup/idQuellen.ts`.
 */
export function zugangstoken(zustandsDatei = '.auth/state.json'): string {
  const state = JSON.parse(readFileSync(zustandsDatei, 'utf8')) as {
    origins: { localStorage: { name: string; value: string }[] }[];
  };
  for (const origin of state.origins) {
    const eintrag = origin.localStorage.find((e) => e.name.startsWith('oidc.user:'));
    if (eintrag) {
      const token = (JSON.parse(eintrag.value) as { access_token?: string }).access_token;
      if (token) return token;
    }
  }
  throw new Error('Kein Access-Token in .auth/state.json (Setup-Projekt gelaufen?)');
}

export interface Api {
  get<T>(pfad: string, query?: Record<string, string>): Promise<T>;
  post<T = unknown>(pfad: string, json?: unknown): Promise<T>;
  put<T = unknown>(pfad: string, json?: unknown): Promise<T>;
  patch<T = unknown>(pfad: string, json?: unknown): Promise<T>;
  /** Löschen; schlägt nicht fehl, wenn der Server ablehnt (Aufräumen ist best effort). */
  loesche(pfad: string): Promise<APIResponse>;
}

/** `zustandsDatei`: Anmeldestatus eines weiteren Testusers (`zustandsDatei()` aus `benutzer.ts`), Standard Testuser2. */
export function api(request: APIRequestContext, zustandsDatei?: string): Api {
  const headers = () => ({ authorization: `Bearer ${zugangstoken(zustandsDatei)}` });
  const lesen = async <T>(antwort: APIResponse, was: string): Promise<T> => {
    expect(antwort.ok(), `${was}: ${antwort.status()} ${await antwort.text()}`).toBe(true);
    return (antwort.status() === 204 ? undefined : await antwort.json()) as T;
  };
  return {
    get: async (pfad, query) =>
      lesen(await request.get(pfad, { headers: headers(), params: query }), `GET ${pfad}`),
    post: async (pfad, json) =>
      lesen(await request.post(pfad, { headers: headers(), data: json }), `POST ${pfad}`),
    put: async (pfad, json) =>
      lesen(await request.put(pfad, { headers: headers(), data: json }), `PUT ${pfad}`),
    patch: async (pfad, json) =>
      lesen(await request.patch(pfad, { headers: headers(), data: json }), `PATCH ${pfad}`),
    loesche: (pfad) => request.delete(pfad, { headers: headers() }),
  };
}

/** Eindeutiger Suffix je Lauf, damit wiederholte Läufe keine Namen doppeln (Schulungsnamen sind eindeutig). */
export function suffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Heute plus `tage` als `YYYY-MM-DD` (Berlin, wie die App). */
export function datumIso(tage = 0): string {
  const d = new Date(Date.now() + tage * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(d);
}

/** `YYYY-MM-DD` -> `TT.MM.JJJJ`. */
export const datumDe = (iso: string): string => iso.split('-').reverse().join('.');

export interface Ich {
  sub: string;
  username: string;
}

export async function ich(a: Api): Promise<Ich> {
  const me = await a.get<{ sub: string; preferredUsername: string | null }>('/api/me');
  return { sub: me.sub, username: me.preferredUsername ?? '' };
}

export async function kategorieId(a: Api, name: string): Promise<string> {
  const liste = await a.get<{ id: string; name: string; art: string }[]>(
    '/api/kalender/kategorien',
  );
  const treffer = liste.find((k) => k.name === name && k.art === 'teilnahme');
  if (!treffer) throw new Error(`Keine Teilnahme-Kategorie „${name}“`);
  return treffer.id;
}

export async function postenListe(a: Api): Promise<{ id: string; name: string }[]> {
  return a.get('/api/posten');
}

/** Legt eine Schulung an (Name mit Präfix E2E und Suffix). */
export async function legeSchulungAn(
  a: Api,
  name: string,
  gueltigkeitMonate = 13,
): Promise<string> {
  const { id } = await a.post<{ id: string }>('/api/schulungen', {
    name,
    beschreibung: 'E2E-Testschulung',
    gueltigkeitMonate,
  });
  return id;
}

/** Löscht die Schulung; geht das nicht (Abschlüsse in der Kette), wird sie archiviert. */
export async function raeumeSchulungAuf(a: Api, id: string): Promise<void> {
  const antwort = await a.loesche(`/api/schulungen/${id}`);
  if (!antwort.ok()) await a.put(`/api/schulungen/${id}/archiv`, { archiviert: true });
}

/**
 * Legt ein Schulungs-Event an. Ohne `tage` läuft es heute von jetzt -1 h bis +1 h (abschließbar), sonst am Tag
 * `heute + tage` von 19:00 bis 21:00 Uhr. Eingeladen werden nur die übergebenen Personen (nie echte Mitglieder).
 */
export async function legeTerminAn(
  a: Api,
  opts: {
    schulungId: string;
    kategorie: string;
    titel: string;
    eingeladen: string[];
    tage?: number;
  },
): Promise<string> {
  const zukunft = opts.tage !== undefined && opts.tage > 0;
  const tag = datumIso(opts.tage ?? 0);
  const { id } = await a.post<{ id: string }>('/api/kalender/events', {
    titel: opts.titel,
    beschreibung: '',
    kategorieId: opts.kategorie,
    beginn: zukunft ? berlinZeit(tag, '19:00') : new Date(Date.now() - 3_600_000).toISOString(),
    ende: zukunft ? berlinZeit(tag, '21:00') : new Date(Date.now() + 3_600_000).toISOString(),
    schichten: [],
    teilnahmeStatus: [],
    eingeladen: opts.eingeladen,
    bilderOrdner: false,
    schulungId: opts.schulungId,
    schulungEinladenMonate: 4,
  });
  return id;
}

/** ID des Schulungstermins (nicht des Events) zu einem Event. */
export async function terminId(a: Api, schulungId: string, eventId: string): Promise<string> {
  const detail = await a.get<{ termine: { id: string; eventId: string }[] }>(
    `/api/schulungen/${schulungId}`,
  );
  const termin = detail.termine.find((t) => t.eventId === eventId);
  if (!termin) throw new Error('Termin zum Event nicht gefunden');
  return termin.id;
}

/** Sub eines Mitglieds anhand des Usernames (Testkonten wie `Testuser2`, `Testuser`). */
export async function mitgliedSub(a: Api, username: string): Promise<string> {
  const liste = await a.get<{ sub: string; username: string | null }[]>('/api/mitglieder');
  const treffer = liste.find((m) => m.username === username);
  if (!treffer) throw new Error(`Mitglied „${username}“ nicht gefunden`);
  return treffer.sub;
}

/**
 * Beantwortet alle offenen Teilnahme-Bestätigungen des angemeldeten Kontos (Testkonto) mit „teilgenommen“.
 * Räumt Reste früherer Abläufe weg, damit „Bitte bestätigen“ in der Oberfläche nur den eigenen Fall zeigt.
 */
export async function beantworteOffene(a: Api): Promise<void> {
  const meine = await a.get<{ offen: { terminId: string }[] }>('/api/schulungen/meine');
  for (const b of meine.offen) {
    await a
      .put(`/api/schulungen/termine/${b.terminId}/antwort`, { teilgenommen: true })
      .catch(() => {});
  }
}

/** Schließt einen Termin mit genau diesen Teilnehmenden ab (nur Testkonten übergeben). */
export async function schliesseAb(a: Api, termin: string, teilnehmende: string[]): Promise<void> {
  await a.post(`/api/schulungen/termine/${termin}/abschluss`, { teilnehmende });
}

/** Legt ein Thema an und gibt seine ID zurück (Titel mit Präfix E2E und Suffix). */
export async function legeThemaAn(a: Api, titel: string, beschreibung = ''): Promise<string> {
  const { id } = await a.post<{ id: string }>('/api/themen', { titel, beschreibung });
  return id;
}

/** Löscht Themen (best effort; Themen mit Verlauf in einem abgeschlossenen Protokoll lassen sich nicht löschen). */
export async function raeumeThemenAuf(a: Api, ids: (string | undefined)[]): Promise<void> {
  for (const id of ids) {
    if (id) await a.loesche(`/api/themen/${id}`);
  }
}

/**
 * Legt eine Sitzung an, die vor einer Stunde begonnen hat (Protokoll abschließbar), in der ersten Teilnahme-Kategorie
 * mit „Sitzung mit Protokoll“. Eingeladen ist nur das Testkonto (nie echte Mitglieder), der Teilnehmerkreis leer.
 */
export async function legeSitzungAn(a: Api, titel: string): Promise<string> {
  const kategorien = await a.get<
    { id: string; art: string; protokoll: boolean; archiviert: boolean }[]
  >('/api/kalender/kategorien');
  const kategorie = kategorien.find((k) => k.art === 'teilnahme' && k.protokoll && !k.archiviert);
  if (!kategorie) throw new Error('Keine Kategorie mit „Sitzung mit Protokoll“');
  const { id } = await a.post<{ id: string }>('/api/kalender/events', {
    titel,
    beschreibung: '',
    kategorieId: kategorie.id,
    beginn: new Date(Date.now() - 3_600_000).toISOString(),
    ende: new Date(Date.now() + 3_600_000).toISOString(),
    schichten: [],
    teilnahmeStatus: [],
    eingeladen: [(await ich(a)).sub],
    bilderOrdner: false,
  });
  return id;
}

/**
 * Räumt eine Sitzung samt Protokoll auf (best effort): ein abgeschlossenes Protokoll wieder öffnen, den Entwurf und
 * dann das Event löschen. Ein Entwurf, den ein anderer Tab noch gesperrt hält, bleibt samt Event stehen.
 */
export async function raeumeSitzungAuf(a: Api, eventId: string | undefined): Promise<void> {
  if (!eventId) return;
  const { protokolle: liste } = await a.get<{
    protokolle: { id: string; eventId: string; status: string }[];
  }>('/api/protokolle');
  for (const p of liste.filter((x) => x.eventId === eventId)) {
    if (p.status === 'abgeschlossen') {
      await a.put(`/api/protokolle/${p.id}/status`, { status: 'entwurf' }).catch(() => undefined);
    }
    await a.loesche(`/api/protokolle/${p.id}`);
  }
  await a.loesche(`/api/kalender/events/${eventId}`);
}
