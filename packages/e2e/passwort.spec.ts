import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { meldungenSchliessen } from './helfer/bedienung';
import { alsBenutzer, passwort } from './helfer/benutzer';

/** Label „Neues Passwort“ (Pflichtfeld, mit Stern), ohne „… wiederholen“. */
const NEU = /^Neues Passwort\s*\*?$/;

// Kein Trace: `fill` würde die Passwörter mitschreiben.
test.use({ trace: 'off', screenshot: 'off' });
// Gedrosseltes Speichern wartet bis ~2 Minuten; das Zurücksetzen im `finally` muss noch in die Laufzeit passen.
test.setTimeout(240_000);

/** Füllt den Abschnitt „Anmeldung“ aus und schickt ihn ab. */
async function passwortSetzen(page: Page, aktuell: string, neu: string, wiederholung: string) {
  await page.getByLabel('Aktuelles Passwort').fill(aktuell);
  await page.getByLabel(NEU).fill(neu);
  await page.getByLabel('Neues Passwort wiederholen').fill(wiederholung);
  await page.getByRole('button', { name: 'Passwort speichern' }).click();
}

/**
 * Schickt ab und wartet auf „Passwort gespeichert.“. Drosselt Cognito („Zu viele Versuche“), nach einer Pause erneut.
 * Alte Meldungen werden vorher geschlossen, sonst zählt die Meldung des vorigen Speicherns als Erfolg.
 */
async function speichernBisOk(page: Page, abschicken: () => Promise<void>) {
  const gespeichert = page.getByText('Passwort gespeichert.', { exact: false });
  const gedrosselt = page.getByText('Zu viele Versuche', { exact: false });
  for (let versuch = 0; ; versuch++) {
    await meldungenSchliessen(page).catch(() => undefined);
    await expect(gespeichert).toHaveCount(0);
    await expect(gedrosselt).toHaveCount(0);
    await abschicken();
    const ergebnis = await Promise.race([
      gedrosselt.waitFor({ timeout: 20_000 }).then(() => 'gedrosselt' as const),
      gespeichert.waitFor({ timeout: 20_000 }).then(() => 'ok' as const),
    ]);
    if (ergebnis === 'ok') return;
    if (versuch === 3) throw new Error('Cognito drosselt weiterhin („Zu viele Versuche“)');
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
    await speichernBisOk(page, () => passwortSetzen(page, original, neu, neu));
    await expect(page.getByLabel('Aktuelles Passwort')).toHaveValue('');
    await expect(page.getByLabel(NEU)).toHaveValue('');
    await expect(page.getByLabel('Neues Passwort wiederholen')).toHaveValue('');
    await expect(speichern).toBeEnabled();

    // Zurück auf E2E_PASSWORD. Klappt nur, wenn Cognito das neue Passwort als aktuelles akzeptiert, und ersetzt
    // damit eine Anmeldung mit dem neuen Passwort (jede Managed-Login-Anmeldung verschickt eine Code-Mail).
    await speichernBisOk(page, () => passwortSetzen(page, neu, original, original));
    geaendert = false;
  } finally {
    // Notfall-Aufräumen, falls der Test nach dem Ändern abgebrochen ist. Wartet auf die Bestätigung: Schlösse der
    // Kontext direkt nach dem Klick, bliebe Testuser4 auf dem nur hier bekannten Zufallspasswort (Wiederherstellung:
    // docs/e2e.md, „Testdaten“).
    try {
      if (geaendert && !page.isClosed()) {
        await page.goto('profil');
        await speichernBisOk(page, () => passwortSetzen(page, neu, original, original));
      }
    } finally {
      await context.close();
    }
  }
});
