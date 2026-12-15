import { expect, test, type Page } from '@playwright/test';

const PASSKEY = 'Passkey einrichten?';
const PUSH = 'Benachrichtigungen aktivieren?';

/** Öffnet die Startseite und wartet, bis sie fertig geladen ist (Navigation da, Passkey-Anzahl beantwortet). */
async function startseiteLaden(page: Page, neuLaden = false) {
  const antwort = page.waitForResponse((r) => r.url().includes('/api/me/passkeys'));
  if (neuLaden) await page.reload();
  else await page.goto('');
  await antwort;
  await expect(page.locator('nav').first()).toBeAttached();
}

/**
 * Die Push-Abfrage folgt auf die Passkey-Abfrage, erscheint aber nur, wenn das Gerät Push unterstützt und noch kein
 * Abo hat. Falls sie kommt, mit „Nein danke“ schließen (nur im eigenen Kontext).
 */
async function pushAbfrageSchliessen(page: Page) {
  const dialog = page.getByRole('dialog', { name: PUSH });
  const sichtbar = await dialog
    .waitFor({ timeout: 4_000 })
    .then(() => true)
    .catch(() => false);
  test.info().annotations.push({
    type: 'Push-Abfrage',
    description: sichtbar ? 'erschienen' : 'nicht erschienen',
  });
  if (!sichtbar) return;
  await dialog.getByRole('button', { name: 'Nein danke' }).click();
  await expect(dialog).toBeHidden();
}

test('Passkey-Abfrage ablehnen', async ({ browser, baseURL }) => {
  // Eigener Kontext mit Kopie des Anmeldestatus, damit `.auth/state.json` unverändert bleibt.
  const context = await browser.newContext({ storageState: '.auth/state.json', baseURL });
  try {
    const page = await context.newPage();
    const passkeyDialog = (p: Page) => p.getByRole('dialog', { name: PASSKEY });

    // Die E2E-Anmeldung hat beide Abfragen als abgelehnt markiert: für diesen Test zurücknehmen.
    await page.goto('');
    await page.evaluate(() => {
      localStorage.removeItem('c4.passkey.nein');
      localStorage.removeItem('c4.push.nein');
    });
    await startseiteLaden(page, true);

    // 1. Passkey-Abfrage erscheint; der Link führt zur Cognito-Seite (nicht öffnen).
    await expect(passkeyDialog(page)).toBeVisible();
    await expect(page.getByRole('dialog', { name: PUSH })).toHaveCount(0);
    await expect(
      passkeyDialog(page).getByRole('link', { name: 'Passkey einrichten' }),
    ).toHaveAttribute('href', /\/passkeys\/add/);

    // 2. „Später“: Dialog weg, danach ggf. die Push-Abfrage.
    await passkeyDialog(page).getByRole('button', { name: 'Später' }).click();
    await expect(passkeyDialog(page)).toBeHidden();
    await pushAbfrageSchliessen(page);

    // 3. Neuladen im selben Tab (sessionStorage bleibt): keine Passkey-Abfrage.
    await startseiteLaden(page, true);
    await expect(passkeyDialog(page)).toHaveCount(0);
    await page.close();

    // 4. Neuer Tab (leerer sessionStorage): Abfrage kommt wieder; „Nein danke“ gilt dauerhaft.
    const zweite = await context.newPage();
    await startseiteLaden(zweite);
    await expect(passkeyDialog(zweite)).toBeVisible();
    await passkeyDialog(zweite).getByRole('button', { name: 'Nein danke' }).click();
    await expect(passkeyDialog(zweite)).toBeHidden();
    await pushAbfrageSchliessen(zweite);
    await zweite.close();

    const dritte = await context.newPage();
    await startseiteLaden(dritte);
    await expect(passkeyDialog(dritte)).toHaveCount(0);
  } finally {
    await context.close();
  }
});
