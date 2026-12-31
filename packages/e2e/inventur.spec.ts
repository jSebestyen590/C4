import { expect, test } from '@playwright/test';
import { api, suffix } from './helfer/api';
import { dialog, meldungenSchliessen } from './helfer/bedienung';

test('Inventur starten und verwerfen', async ({ page, request }) => {
  const a = api(request);
  // Eigener Lagerort auf oberster Ebene: überschneidet sich nie mit einer fremden offenen Inventur.
  const ort = `E2E Inventur ${suffix()}`;
  let ortId: string | undefined;
  let inventurId: string | undefined;
  try {
    ortId = (await a.post<{ id: string }>('/api/lagerorte', { name: ort, parentId: null })).id;

    await page.goto('lager');
    await expect(page.getByRole('heading', { name: 'Lager', exact: true })).toBeVisible();
    await meldungenSchliessen(page);
    // Stocks of the Lagerorte above load late and push the button away; Mantine then hides the open
    // menu because its target left the viewport.
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: `Aktionen für ${ort}` }).click();
    // Promise.all: a failing click must not leave an unhandled rejection that skips the cleanup.
    const [gestartet] = await Promise.all([
      page.waitForResponse(
        (r) => r.request().method() === 'POST' && /\/api\/inventuren$/.test(r.url()),
      ),
      page.getByRole('menuitem', { name: 'Inventur starten' }).click(),
    ]);
    inventurId = ((await gestartet.json()) as { id: string }).id;
    await expect(page).toHaveURL(new RegExp(`/lager/inventur/${inventurId}$`));
    await expect(page.getByText(`Inventur: ${ort}`)).toBeVisible();

    // Ab hier: jeden kurz aufblitzenden Alert mitschreiben und GETs der verworfenen Inventur beobachten.
    await page.evaluate(() => {
      const gesehen: string[] = [];
      (window as unknown as { e2eAlerts: string[] }).e2eAlerts = gesehen;
      new MutationObserver(() => {
        for (const el of document.querySelectorAll('[role="alert"]')) {
          gesehen.push(el.textContent ?? '');
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    let verworfen = false;
    const nichtGefunden: string[] = [];
    page.on('response', (r) => {
      if (!r.url().includes(`/api/inventuren/${inventurId}`)) return;
      if (r.request().method() === 'DELETE' && r.ok()) verworfen = true;
      else if (verworfen && r.request().method() === 'GET' && r.status() === 404) {
        nichtGefunden.push(r.url());
      }
    });

    await page.getByRole('button', { name: 'Inventur verwerfen' }).click();
    await dialog(page, 'Inventur verwerfen?').getByRole('button', { name: 'Verwerfen' }).click();

    await expect(page).toHaveURL(/\/lager$/);
    await expect(page.getByRole('button', { name: `Aktionen für ${ort}` })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(verworfen).toBe(true);
    expect(nichtGefunden).toEqual([]);
    expect(
      await page.evaluate(() => (window as unknown as { e2eAlerts: string[] }).e2eAlerts),
    ).toEqual([]);
  } finally {
    if (inventurId) await a.loesche(`/api/inventuren/${inventurId}`);
    if (ortId) await a.loesche(`/api/lagerorte/${ortId}`);
  }
});
