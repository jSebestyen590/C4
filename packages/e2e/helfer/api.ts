import { readFileSync } from 'node:fs';
import type { APIRequestContext } from '@playwright/test';

/** Access-Token aus dem vom Setup geschriebenen Anmeldezustand (`.auth/state.json`). */
function token(): string {
  const state = JSON.parse(readFileSync('.auth/state.json', 'utf8')) as {
    origins: { localStorage: { name: string; value: string }[] }[];
  };
  for (const origin of state.origins) {
    const eintrag = origin.localStorage.find((e) => e.name.startsWith('oidc.user:'));
    if (eintrag) return (JSON.parse(eintrag.value) as { access_token: string }).access_token;
  }
  throw new Error('Kein Access-Token in .auth/state.json gefunden');
}

/** Ruft die API als der angemeldete Testuser auf (Pfad mit führendem Slash, z. B. `/api/posten`). */
export async function api<T = unknown>(
  request: APIRequestContext,
  methode: 'GET' | 'POST' | 'PUT' | 'DELETE',
  pfad: string,
  daten?: unknown,
): Promise<T> {
  const antwort = await request.fetch(pfad, {
    method: methode,
    headers: { authorization: `Bearer ${token()}` },
    data: daten,
  });
  if (!antwort.ok()) {
    throw new Error(`${methode} ${pfad}: ${antwort.status()} ${await antwort.text()}`);
  }
  return (await antwort.json()) as T;
}

/** Heute plus `tage` als `YYYY-MM-DD` und als `TT.MM.JJJJ` (Berliner Zeit, wie die App). */
export function datum(tage = 0): { iso: string; anzeige: string } {
  const jetzt = new Date();
  jetzt.setUTCDate(jetzt.getUTCDate() + tage);
  const iso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(jetzt);
  const [j, m, t] = iso.split('-');
  return { iso, anzeige: `${t}.${m}.${j}` };
}
