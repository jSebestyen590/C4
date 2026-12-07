import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { type Api } from './api';
import { testbild } from './testbild';

/** Id des Monitor-Typs mit dem Namen (Seed-Typen wie „Eventwerbung“, „Vereinsinfo“). */
export async function monitorTypId(a: Api, name: string): Promise<string> {
  const typen = await a.get<{ id: string; name: string }[]>('/api/monitor/typen');
  const typ = typen.find((t) => t.name === name);
  if (!typ) throw new Error(`Monitor-Typ „${name}“ fehlt`);
  return typ.id;
}

/** Lädt ein Testbild (PNG) über die Upload-URL der API hoch und gibt den Bildschlüssel zurück. */
export async function ladeBildHoch(
  a: Api,
  request: APIRequestContext,
  breite = 800,
  hoehe = 600,
): Promise<string> {
  const buffer = testbild(breite, hoehe);
  const { uploadUrl, key } = await a.post<{ uploadUrl: string; key: string }>(
    '/api/monitor/bilder/upload',
    { contentType: 'image/png', groesse: buffer.length },
  );
  const antwort = await request.put(uploadUrl, {
    data: buffer,
    headers: { 'content-type': 'image/png' },
  });
  expect(antwort.ok(), `Bild-Upload: ${antwort.status()}`).toBe(true);
  return key;
}

export async function legeBildRessourceAn(
  a: Api,
  request: APIRequestContext,
  titel: string,
  typId: string,
): Promise<string> {
  const bildKey = await ladeBildHoch(a, request);
  const r = await a.post<{ id: string }>('/api/monitor/ressourcen', {
    art: 'bild',
    titel,
    typId,
    bildKey,
  });
  return r.id;
}

export async function legeQrRessourceAn(
  a: Api,
  titel: string,
  typId: string,
  inhalt = 'https://c4-leipzig.de/mitmachen',
): Promise<string> {
  const r = await a.post<{ id: string }>('/api/monitor/ressourcen', {
    art: 'qr',
    titel,
    typId,
    qrInhalt: inhalt,
    qrLogo: 'keins',
    qrStil: { punkte: 'square', eckenQuadrat: 'square', eckenPunkt: 'square' },
  });
  return r.id;
}

export async function legePlanAn(
  a: Api,
  name: string,
  eintraege: { typId?: string; ressourceId?: string; dauerS?: number }[],
  standardDauerS = 5,
): Promise<string> {
  const p = await a.post<{ id: string }>('/api/monitor/plaene', {
    name,
    modus: 'reihenfolge',
    standardDauerS,
    eintraege,
  });
  return p.id;
}

export async function legeMonitorAn(
  a: Api,
  name: string,
  breite: number,
  hoehe: number,
  planId: string | null = null,
): Promise<{ id: string; token: string }> {
  return a.post('/api/monitor/monitore', {
    name,
    seitenverhaeltnisBreite: breite,
    seitenverhaeltnisHoehe: hoehe,
    planId,
  });
}

/** Räumt Testdaten auf: Monitore, Pläne, Ressourcen löschen (in dieser Reihenfolge), Typen archivieren. */
export async function raeumeMonitorAuf(
  a: Api,
  daten: { monitore?: string[]; plaene?: string[]; ressourcen?: string[]; typen?: string[] },
): Promise<void> {
  for (const id of daten.monitore ?? []) await a.loesche(`/api/monitor/monitore/${id}`);
  for (const id of daten.plaene ?? []) await a.loesche(`/api/monitor/plaene/${id}`);
  for (const id of daten.ressourcen ?? []) await a.loesche(`/api/monitor/ressourcen/${id}`);
  for (const id of daten.typen ?? []) {
    await a.patch(`/api/monitor/typen/${id}`, { archiviert: true }).catch(() => undefined);
  }
}

/** Löscht alles, dessen Name/Titel mit dem Suffix endet (Aufräumen nach abgebrochenen Läufen und Abläufen über die Oberfläche). */
export async function raeumeMonitorNachSuffix(a: Api, suffix: string): Promise<void> {
  const monitore = await a.get<{ id: string; name: string }[]>('/api/monitor/monitore');
  const plaene = await a.get<{ id: string; name: string }[]>('/api/monitor/plaene');
  const ressourcen = await a.get<{ id: string; titel: string }[]>('/api/monitor/ressourcen');
  const typen =
    await a.get<{ id: string; name: string; archiviert: boolean }[]>('/api/monitor/typen');
  await raeumeMonitorAuf(a, {
    monitore: monitore.filter((m) => m.name.includes(suffix)).map((m) => m.id),
    plaene: plaene.filter((p) => p.name.includes(suffix)).map((p) => p.id),
    ressourcen: ressourcen.filter((r) => r.titel.includes(suffix)).map((r) => r.id),
    typen: typen.filter((t) => t.name.includes(suffix) && !t.archiviert).map((t) => t.id),
  });
}

/** Id aus `…/<bereich>/<id>` der aktuellen URL. */
export function idAusPfad(page: Page, bereich: string): string {
  const m = new RegExp(`/${bereich}/([^/?]+)`).exec(new URL(page.url()).pathname);
  if (!m || m[1] === 'neu') throw new Error(`Keine ${bereich}-ID in ${page.url()}`);
  return m[1]!;
}
