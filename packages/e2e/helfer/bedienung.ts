import {
  expect,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';

/** `ZahlFeld`: Eingabe plus die Knöpfe „Verringern“/„Erhöhen“ im selben Feld. */
export function zahlFeld(page: Page, label: string) {
  const eingabe = page.getByLabel(label, { exact: true });
  const feld = eingabe.locator('..');
  return {
    eingabe,
    erhoehen: () => feld.getByRole('button', { name: 'Erhöhen' }).click(),
    verringern: () => feld.getByRole('button', { name: 'Verringern' }).click(),
    erwarteWert: (wert: number | string) => expect(eingabe).toHaveValue(String(wert)),
  };
}

/** Mantine-`Select`: Liste öffnen und die Option wählen. */
export async function waehle(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option }).first().click();
}

/** Klick im modalen Dialog (Name des Dialogs optional). */
export function dialog(page: Page, name?: string | RegExp): Locator {
  return page.getByRole('dialog', name ? { name } : undefined);
}

/**
 * Das X im Kopf eines Mantine-Modals. Es hat keinen zugänglichen Namen; im Dialog ist es der erste Button.
 */
export function schliessenKreuz(modal: Locator): Locator {
  return modal.getByRole('button').first();
}

/** Setzt ein `<input type=date|time>` über sein Label. */
export async function setzeFeld(page: Page, label: string, wert: string): Promise<void> {
  await page.getByLabel(label, { exact: true }).fill(wert);
}

/** Meldung (Mantine-Notification) mit dem Text ist sichtbar. */
export async function erwarteMeldung(page: Page, text: string | RegExp): Promise<void> {
  await expect(page.getByText(text).first()).toBeVisible();
}

/**
 * Leert eine Mehrfachauswahl (`MitgliederMultiSelect`, `feld` ist ihr Combobox-Eingabefeld) mit der Rücktaste: Die
 * Entfernen-Knöpfe der Pillen sind für die Barrierefreiheit versteckt. Leer ist sie, wenn der Platzhalter da ist.
 */
export async function leereMehrfachauswahl(feld: Locator, platzhalter: string): Promise<void> {
  await feld.click();
  for (let i = 0; i < 300; i++) {
    if ((await feld.getAttribute('placeholder')) === platzhalter) return;
    await feld.press('Backspace');
  }
  throw new Error('Die Mehrfachauswahl ließ sich nicht leeren');
}

/** Wählt ein Mitglied in einer Mehrfachauswahl: Suchtext tippen, passende Option anklicken. */
export async function waehleMitglied(
  page: Page,
  feld: Locator,
  option: RegExp,
  suche: string,
): Promise<void> {
  // In einem gerade geöffneten Modal kann der Fokus-Trap nach dem Tippen auf den Schließen-Knopf springen und die
  // Liste schließen: dann erneut tippen.
  await expect(async () => {
    await feld.fill(suche);
    await page.getByRole('option', { name: option }).first().click({ timeout: 2_000 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Escape');
}

/** Zeitpunkt `YYYY-MM-DD` + `HH:MM` in Berlin als ISO-String mit Versatz (für API-Aufrufe). */
export function berlinZeit(tag: string, uhrzeit: string): string {
  const [j = 0, m = 1, t = 1] = tag.split('-').map(Number);
  const [h = 0, min = 0] = uhrzeit.split(':').map(Number);
  const wunsch = Date.UTC(j, m - 1, t, h, min);
  const teile = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Berlin',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(new Date(wunsch))
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute', number>;
  const versatzMin =
    (Date.UTC(teile.year, teile.month - 1, teile.day, teile.hour, teile.minute) - wunsch) / 60_000;
  return new Date(wunsch - versatzMin * 60_000).toISOString();
}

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

/** Eigener Desktop-Kontext (1440x900, Maus) mit dem Login von Testuser2; für Abläufe, die auf dem Desktop laufen. */
export async function alsDesktop(
  browser: Browser,
  baseURL: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    baseURL,
    storageState: '.auth/state.json',
    viewport: { width: 1440, height: 900 },
  });
  return { context, page: await context.newPage() };
}

/**
 * Tippt in die Notizen eines Protokoll-Bausteins: Die Zeile unter dem Label „Notizen“ anklicken (nicht das Label), dann
 * schreiben. `baustein` ist die Karte des Bausteins.
 */
export async function schreibeNotiz(page: Page, baustein: Locator, text: string): Promise<void> {
  const label = baustein.getByText('Notizen', { exact: true });
  await label.scrollIntoViewIfNeeded();
  const box = await label.boundingBox();
  if (!box) throw new Error('Label „Notizen“ nicht sichtbar');
  await page.mouse.click(box.x + 20, box.y + box.height + 16);
  await page.keyboard.type(text);
}
