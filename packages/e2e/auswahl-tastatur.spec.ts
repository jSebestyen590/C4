import { expect, test } from '@playwright/test';
import { dialog } from './helfer/bedienung';
import { warteBisGeladen } from './pruefungen';

/**
 * Auswahlliste neben der Handytastatur (`Combobox` in `theme.ts`). Die iOS-Tastatur verkleinert nur den
 * visuellen Viewport; das wird hier nachgestellt, weil Playwright keine echte Tastatur öffnet. Nur lesend.
 */
test('Mitgliederliste bleibt neben der Tastatur sichtbar', async ({ page }) => {
  const SICHTBAR = 330;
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

  await expect
    .poll(async () => {
      const box = await page.getByRole('listbox').boundingBox();
      return !!box && box.y >= 0 && box.y + box.height <= SICHTBAR;
    })
    .toBe(true);
  await option.tap();
  await expect(feld).not.toHaveValue('');
});
