import { expect, type Locator, type Page } from '@playwright/test';

/** Wählt in einem durchsuchbaren Mitglied-Feld (`MitgliedSelect`) die Option mit dem sichtbaren Namen. */
export async function mitgliedWaehlen(
  dialog: Locator,
  suche: string,
  option: string,
): Promise<void> {
  const feld = dialog.getByLabel('Mitglied');
  await feld.click();
  await feld.fill(suche);
  await dialog.page().getByRole('option', { name: option }).click();
}

/** Bestätigt einen `BestaetigenDialog` mit dem Titel über den Button `knopf`. */
export async function bestaetigen(page: Page, titel: string, knopf: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: titel });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: knopf }).click();
}

/** Prüft, dass die Seite nicht breiter ist als der Bildschirm. */
export async function keinHorizontalScroll(page: Page): Promise<void> {
  const breiter = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(breiter, 'horizontaler Scroll').toBe(false);
}

/** Schließt alle Meldungen (Toasts); im Testbrowser verschwinden sie nicht von selbst und verdecken Buttons. */
export async function meldungenSchliessen(page: Page): Promise<void> {
  const meldungen = page.getByRole('alert');
  while ((await meldungen.count()) > 0) {
    // Eine Meldung kann zwischen Zählen und Klicken von selbst verschwinden.
    await meldungen
      .first()
      .getByRole('button')
      .dispatchEvent('click', undefined, { timeout: 1_000 })
      .catch(() => undefined);
  }
}
