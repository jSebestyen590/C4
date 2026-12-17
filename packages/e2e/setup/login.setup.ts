import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test as setup } from '@playwright/test';
import {
  abfragenUnterdruecken,
  anmelden,
  BENUTZER_VERZEICHNIS,
  gespeicherteAnmeldungGueltig,
  tokenAusZustand,
  WEITERE_BENUTZER,
  zustandsDatei,
} from '../helfer/benutzer';
import { idQuellen, type IdQuelle } from './idQuellen';

const STATE = '.auth/state.json';
const IDS = '.auth/ids.json';

type Eintrag = Record<string, unknown>;

setup('Anmeldung und IDs auflösen', async ({ page, request, baseURL }) => {
  const benutzer = process.env.E2E_USER || 'Testuser2';
  mkdirSync('.auth', { recursive: true });

  if (gespeicherteAnmeldungGueltig(STATE, baseURL!)) {
    console.log(`Anmeldung ${benutzer}: gespeicherte Anmeldung wiederverwendet`);
  } else {
    console.log(`Anmeldung ${benutzer}: neu angemeldet`);
    await anmelden(page, benutzer, baseURL!);
    await page.context().storageState({ path: STATE });
  }
  abfragenUnterdruecken(STATE, baseURL!);
  const token = tokenAusZustand(STATE, baseURL!);
  expect(token, 'Kein Access-Token im gespeicherten Zustand gefunden').toBeTruthy();

  async function ersterWert(quelle: IdQuelle): Promise<Record<string, string> | null> {
    for (const abfrage of quelle.abfragen) {
      const antwort = await request.get(abfrage.api, {
        params: abfrage.query,
        headers: { authorization: `Bearer ${token}` },
      });
      if (!antwort.ok()) continue;
      if (!antwort.headers()['content-type']?.includes('application/json')) {
        throw new Error(`${abfrage.api} liefert kein JSON (falscher Pfad?)`);
      }
      const body: unknown = await antwort.json();
      const liste = abfrage.liste ? (body as Eintrag)[abfrage.liste] : body;
      if (!Array.isArray(liste)) continue;
      const element = (liste as Eintrag[]).find((e) => !quelle.filter || quelle.filter(e));
      if (!element) continue;
      const wert = typeof quelle.feld === 'function' ? quelle.feld(element) : element[quelle.feld];
      if (typeof wert !== 'string' || !wert) continue;
      const werte: Record<string, string> = { [quelle.param]: wert };
      for (const [param, feld] of Object.entries(quelle.zusatz ?? {})) {
        const extra = element[feld];
        if (typeof extra !== 'string' || !extra) return null;
        werte[param] = extra;
      }
      return werte;
    }
    return null;
  }

  // `{ "<Router-Pfad>": { "<param>": "<wert>" } | null }`
  const ids: Record<string, Record<string, string> | null> = {};
  for (const quelle of idQuellen()) {
    const wert = await ersterWert(quelle);
    for (const route of quelle.routen) {
      ids[route] = wert;
    }
  }
  writeFileSync(IDS, `${JSON.stringify(ids, null, 2)}\n`);
});

// Weitere Testuser für Specs mit mehreren Beteiligten (`alsBenutzer`), parallel zur Hauptanmeldung.
for (const benutzer of WEITERE_BENUTZER) {
  setup(`Anmeldung ${benutzer}`, async ({ page, baseURL }) => {
    mkdirSync(BENUTZER_VERZEICHNIS, { recursive: true });
    if (gespeicherteAnmeldungGueltig(zustandsDatei(benutzer), baseURL!)) {
      console.log(`Anmeldung ${benutzer}: gespeicherte Anmeldung wiederverwendet`);
      abfragenUnterdruecken(zustandsDatei(benutzer), baseURL!);
      return;
    }
    console.log(`Anmeldung ${benutzer}: neu angemeldet`);
    await anmelden(page, benutzer, baseURL!);
    await page.context().storageState({ path: zustandsDatei(benutzer) });
    abfragenUnterdruecken(zustandsDatei(benutzer), baseURL!);
  });
}
