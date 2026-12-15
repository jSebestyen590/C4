import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { meldungenSchliessen } from './helfer/bedienung';
import { alsBenutzer, passwort } from './helfer/benutzer';

/** Label „Neues Passwort“ (Pflichtfeld, mit Stern), ohne „… wiederholen“. */
const NEU = /^Neues Passwort\s*\*?$/;

// Kein Trace: `fill` würde die Passwörter mitschreiben.
test.use({ trace: 'off', screenshot: 'off' });

/** Füllt den Abschnitt „Anmeldung“ aus und schickt ihn ab. */
async function passwortSetzen(page: Page, aktuell: string, neu: string, wiederholung: string) {
  await page.getByLabel('Aktuelles Passwort').fill(aktuell);
  await page.getByLabel(NEU).fill(neu);
  await page.getByLabel('Neues Passwort wiederholen').fill(wiederholung);
  await page.getByRole('button', { name: 'Passwort speichern' }).click();
}

/** Drosselt Cognito kurz („Zu viele Versuche“, z. B. nach manuellen Fehlversuchen), nach einer Pause erneut abschicken. */
async function mitDrosselung(page: Page, abschicken: () => Promise<void>) {
  const gedrosselt = page.getByText('Zu viele Versuche', { exact: false });
  for (let versuch = 0; ; versuch++) {
    await abschicken();
    const ergebnis = await Promise.race([
      gedrosselt.waitFor().then(() => 'gedrosselt' as const),
      page
        .getByText('Passwort gespeichert.', { exact: false })
        .waitFor()
        .then(() => 'ok' as const),
    ]);
    if (ergebnis === 'ok' || versuch === 3) return;
    await page.waitForTimeout(5_000 * (versuch + 1));
  }
}

test('Passwort festlegen oder ändern', async ({ browser, baseURL }) => {
  const original = passwort();
  // Zufällig, nur im Speicher; erfüllt die Regeln (12+ Zeichen, Groß-/Kleinbuchstaben, Ziffer).
  const neu = `Aa1${randomBytes(12).toString('hex')}`;
  const { context, page } = await alsBenutzer(browser, 'Testuser4', baseURL!);
  let geaendert = false;
  try {
    await page.goto('profil');
    await expect(
      page.getByRole('heading', { name: 'Passwort festlegen oder ändern' }),
    ).toBeVisible();
    const speichern = page.getByRole('button', { name: 'Passwort speichern' });

    // Fehlerfälle. „Falsches aktuelles Passwort“ fehlt absichtlich: Jeder Fehlversuch erhöht Cognitos Sperrzähler, bei
    // regelmäßigen Läufen wird Testuser4 dann gedrosselt. Der Fall bleibt manuell (Prüfablauf).
    await passwortSetzen(page, original, neu, `${neu}x`);
    await expect(page.getByText('Die Passwörter stimmen nicht überein')).toBeVisible();

    await passwortSetzen(page, original, 'zuschwach', 'zuschwach');
    await expect(
      page.getByText('Das neue Passwort erfüllt die Regeln nicht', { exact: false }),
    ).toBeVisible();

    // Erfolg
    // Vorher setzen: Eine gedrosselte Wiederholung kann schon gespeichert haben.
    geaendert = true;
    await mitDrosselung(page, () => passwortSetzen(page, original, neu, neu));
    await expect(page.getByText('Passwort gespeichert.', { exact: false })).toBeVisible();
    await expect(page.getByLabel('Aktuelles Passwort')).toHaveValue('');
    await expect(page.getByLabel(NEU)).toHaveValue('');
    await expect(page.getByLabel('Neues Passwort wiederholen')).toHaveValue('');
    await expect(speichern).toBeEnabled();

    // Zurück auf E2E_PASSWORD. Klappt nur, wenn Cognito das neue Passwort als aktuelles akzeptiert, und ersetzt
    // damit eine Anmeldung mit dem neuen Passwort (jede Managed-Login-Anmeldung verschickt eine Code-Mail).
    await meldungenSchliessen(page).catch(() => undefined);
    await mitDrosselung(page, () => passwortSetzen(page, neu, original, original));
    await expect(page.getByText('Passwort gespeichert.', { exact: false })).toBeVisible();
    geaendert = false;
  } finally {
    // Notfall-Aufräumen, falls der Test nach dem Ändern abgebrochen ist.
    if (geaendert && !page.isClosed()) {
      await page.goto('profil');
      await passwortSetzen(page, neu, original, original);
    }
    await context.close();
  }
});
