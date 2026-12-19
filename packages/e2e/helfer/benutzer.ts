import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

// Weitere Testkonten auf dev mit demselben Passwort wie `E2E_USER`, nur die, mit denen sich eine Spec anmeldet: jede
// Anmeldung im Setup verschickt eine Code-Mail und zählt zu Cognitos Drosselung. Testuser3: feedback.spec,
// Testuser4: passwort.spec (ändert dessen Passwort). Testuser5 bleibt für manuelle Browser-Checks.
export const WEITERE_BENUTZER = ['Testuser3', 'Testuser4'] as const;
export type WeitererBenutzer = (typeof WEITERE_BENUTZER)[number];

export const BENUTZER_VERZEICHNIS = '.auth/benutzer';

export function passwort(): string {
  const wert = process.env.E2E_PASSWORD;
  if (!wert) {
    throw new Error(
      'packages/e2e/.env.e2e fehlt oder E2E_PASSWORD ist leer, siehe .env.e2e.example.',
    );
  }
  return wert;
}

/** Meldet `page` über den Cognito Managed Login mit Passwort an und wartet, bis die App gerendert ist. */
export async function anmelden(page: Page, benutzer: string, baseURL: string): Promise<void> {
  // `Protected` leitet ohne Anmeldung selbst zum Managed Login weiter (kein Login-Button in der App).
  await page.goto(baseURL);
  await page.waitForURL(/amazoncognito\.com/);
  await page.locator('input[name="username"]').fill(benutzer);
  await page.getByRole('button', { name: 'Weiter' }).click();
  // Cognito bietet zuerst den E-Mail-Code an (und verschickt ihn); das Passwort gibt es über die Methodenauswahl.
  await page.getByRole('button', { name: 'Versuchen Sie es auf eine andere Art' }).click();
  await page.getByText('Passwort', { exact: true }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.locator('input[name="password"]').fill(passwort());
  await page.getByRole('button', { name: 'Weiter' }).click();

  // Zurück in der App und erste Seite gerendert (Rückweg über `/auth/callback`).
  await page.waitForURL(
    (url) => url.href.startsWith(baseURL) && !url.pathname.endsWith('/auth/callback'),
  );
  await expect(page.getByText('Weiterleitung zur Anmeldung')).toHaveCount(0);
  await expect(page.locator('main, [role="main"], nav').first()).toBeVisible();
  // Push- und Passkey-Abfrage blendet das Setup danach in der gespeicherten Datei aus (`abfragenUnterdruecken`).
}

/** Gespeicherter Anmeldestatus eines weiteren Testusers, geschrieben vom Setup-Projekt. */
export function zustandsDatei(benutzer: WeitererBenutzer): string {
  return `${BENUTZER_VERZEICHNIS}/${benutzer}.json`;
}

/**
 * Eigener Browser-Kontext, angemeldet als weiterer Testuser (Anmeldung im Setup-Projekt, dort ohne Trace, damit das
 * Passwort nicht mitgeschrieben wird). Den Kontext am Ende des Tests mit `context.close()` schließen.
 */
export async function alsBenutzer(
  browser: Browser,
  benutzer: WeitererBenutzer,
  baseURL: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL, storageState: zustandsDatei(benutzer) });
  return { context, page: await context.newPage() };
}

const ABFRAGE_SCHLUESSEL = ['c4.push.nein', 'c4.passkey.nein'];

/**
 * Stellt in einer gespeicherten Anmeldung (storageState) sicher, dass die Erst-Abfragen nach der Anmeldung
 * (Push, Passkey) als abgelehnt gelten. Nötig auch bei wiederverwendeten Dateien aus älteren Läufen.
 */
export function abfragenUnterdruecken(datei: string, baseURL: string): void {
  if (!existsSync(datei)) return;
  try {
    const state = JSON.parse(readFileSync(datei, 'utf8')) as StorageState;
    const origin = new URL(baseURL).origin;
    let eintrag = state.origins?.find((o) => o.origin === origin);
    if (!eintrag) {
      eintrag = { origin, localStorage: [] };
      (state.origins ??= []).push(eintrag);
    }
    let geaendert = false;
    for (const name of ABFRAGE_SCHLUESSEL) {
      const vorhanden = eintrag.localStorage.find((e) => e.name === name);
      if (vorhanden?.value === '1') continue;
      if (vorhanden) vorhanden.value = '1';
      else eintrag.localStorage.push({ name, value: '1' });
      geaendert = true;
    }
    if (geaendert) writeFileSync(datei, JSON.stringify(state, null, 2));
  } catch {
    // Kaputte Datei: wie "keine Anmeldung" behandeln.
  }
}

type StorageState = {
  origins?: { origin: string; localStorage: { name: string; value: string }[] }[];
};

function oidcUser(
  datei: string,
  baseURL?: string,
): { access_token?: string; expires_at?: number } | null {
  if (!existsSync(datei)) return null;
  try {
    const state = JSON.parse(readFileSync(datei, 'utf8')) as StorageState;
    const origin = baseURL ? new URL(baseURL).origin : null;
    for (const o of state.origins ?? []) {
      if (origin && o.origin !== origin) continue;
      const eintrag = o.localStorage.find((e) => e.name.startsWith('oidc.user:'));
      if (eintrag)
        return JSON.parse(eintrag.value) as { access_token?: string; expires_at?: number };
    }
  } catch {
    // Kaputte Datei: wie "keine Anmeldung" behandeln.
  }
  return null;
}

/** Access-Token aus einer gespeicherten Anmeldung (Playwright-storageState), sonst `null`. */
export function tokenAusZustand(datei: string, baseURL?: string): string | null {
  return oidcUser(datei, baseURL)?.access_token ?? null;
}

/**
 * Ob eine gespeicherte Anmeldung wiederverwendet werden kann. Die Specs laufen auf dem gespeicherten Token, ohne den
 * rotierten Refresh-Token zurückzuschreiben; deshalb nur, solange das Access-Token (60 Minuten) noch mehr als
 * 20 Minuten gilt, also für einen ganzen Lauf reicht. Der Origin muss zur aktuellen `baseURL` passen (Wechsel lokal ↔ dev
 * meldet neu an). Grund: Jede Managed-Login-Anmeldung verschickt eine Code-Mail, Cognito drosselt dabei.
 * `E2E_NEU_ANMELDEN=1` schaltet die Wiederverwendung ab.
 */
export function gespeicherteAnmeldungGueltig(datei: string, baseURL: string): boolean {
  if (process.env.E2E_NEU_ANMELDEN === '1') return false;
  const user = oidcUser(datei, baseURL);
  if (!user?.access_token || typeof user.expires_at !== 'number') return false;
  return user.expires_at * 1000 - Date.now() > 20 * 60 * 1000;
}
