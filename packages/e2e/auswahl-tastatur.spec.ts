import { expect, test } from '@playwright/test';
import { dialog } from './helfer/bedienung';
import { warteBisGeladen } from './pruefungen';

/**
 * Auswahlliste neben der Handytastatur (`Combobox` in `theme.ts`). Die iOS-Tastatur verkleinert nur den
 * visuellen Viewport; das wird hier nachgestellt, weil Playwright keine echte Tastatur öffnet. Nur lesend.
 */
// 330: Feld gerade noch sichtbar. 250: Feld gilt als ganz verdeckt, und iOS meldet danach nichts mehr.
for (const SICHTBAR of [330, 250]) {
  test(`Mitgliederliste bleibt neben der Tastatur sichtbar (${SICHTBAR} px)`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto('finanzen/buch');
    await warteBisGeladen(page);
    await page.getByRole('button', { name: 'Seite anlegen' }).first().click();
    const feld = dialog(page, 'Seite anlegen').getByPlaceholder('Mitglied suchen');
    await feld.tap();
    const option = page.getByRole('option').first();
    await expect(option).toBeVisible();

    await page.evaluate((hoehe) => {
      const v = window.visualViewport!;
      Object.defineProperty(v, 'height', { configurable: true, get: () => hoehe });
      v.dispatchEvent(new Event('resize'));
    }, SICHTBAR);

    // Die Liste liegt über dem Feld, nicht darunter hinter der Tastatur.
    await expect
      .poll(async () => {
        const liste = await page.getByRole('listbox').boundingBox();
        const eingabe = await feld.boundingBox();
        return !!liste && !!eingabe && liste.y >= 0 && liste.y + liste.height <= eingabe.y;
      })
      .toBe(true);
    await option.tap();
    await expect(feld).not.toHaveValue('');
  });
}
