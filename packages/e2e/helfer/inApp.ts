import { expect, type Page } from '@playwright/test';

/**
 * Öffnet `pfad` (relativ zur App, z. B. `schulungen/neu`) als In-App-Navigation, ohne die Seite neu zu laden.
 * Der Eintrag liegt danach im selben History-Stack wie die Ausgangsseite, `page.goBack()` bleibt also in der
 * App und löst den Router-Blocker („Eingabe verwerfen?“) aus statt eines Seitenwechsels.
 */
export async function inAppOeffnen(page: Page, pfad: string): Promise<void> {
  const ziel = new URL(pfad, page.url().replace(/\/app\/.*$/, '/app/'));
  await page.evaluate((url) => {
    const alt = (history.state ?? {}) as { idx?: number };
    const zustand = {
      usr: null,
      key: Math.random().toString(36).slice(2, 10),
      idx: (alt.idx ?? 0) + 1,
    };
    history.pushState(zustand, '', url);
    dispatchEvent(new PopStateEvent('popstate', { state: zustand }));
  }, ziel.pathname + ziel.search);
  await expect(page).toHaveURL(ziel.href);
}

/** Die Startseite der App, von der aus In-App-Navigation und `goBack()` geprüft werden. */
export async function startseiteOeffnen(page: Page): Promise<string> {
  await page.goto('todos');
  await expect(page.getByRole('button', { name: 'Menü', exact: true })).toBeVisible();
  return page.url();
}
