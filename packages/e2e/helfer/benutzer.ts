import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

// Weitere Testkonten auf dev (Testuser3 … Testuser5), alle mit demselben Passwort wie `E2E_USER`.
export const WEITERE_BENUTZER = ['Testuser3', 'Testuser4', 'Testuser5'] as const;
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

/** Meldet `page` über die Cognito-Hosted-UI an und wartet, bis die App gerendert ist. */
export async function anmelden(page: Page, benutzer: string, baseURL: string): Promise<void> {
  // `Protected` leitet ohne Anmeldung selbst zur Cognito-Hosted-UI weiter (kein Login-Button in der App).
  await page.goto(baseURL);
  await page.waitForURL(/amazoncognito\.com/);
  // Die klassische Hosted UI enthält das Formular doppelt (Desktop und Mobil), nur eines ist sichtbar.
  await page.locator('input[name="username"]:visible').fill(benutzer);
  await page.locator('input[name="password"]:visible').fill(passwort());
  await page.locator('input[name="signInSubmitButton"]:visible').click();

  // Zurück in der App und erste Seite gerendert (Rückweg über `/auth/callback`).
  await page.waitForURL(
    (url) => url.href.startsWith(baseURL) && !url.pathname.endsWith('/auth/callback'),
  );
  await expect(page.getByText('Weiterleitung zur Anmeldung')).toHaveCount(0);
  await expect(page.locator('main, [role="main"], nav').first()).toBeVisible();

  // Push-Dialog würde die Seiten verdecken (Schlüssel wie in `PushAbfrage.tsx`).
  await page.evaluate(() => localStorage.setItem('c4.push.nein', '1'));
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
