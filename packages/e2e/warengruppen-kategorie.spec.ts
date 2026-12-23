import { expect, test, type Page } from '@playwright/test';
import { api, suffix } from './helfer/api';
import { legeWareAn, raeumeWareAuf, type E2eWare } from './helfer/angebote';
import { dialog, waehle } from './helfer/bedienung';

/**
 * Kategorie der Warengruppe (`docs/plans/e-rechnung.md`, Prüfabläufe): aus dem Ware-Formular und dem Beleg ändern
 * und im Warengruppen-Formular setzen. Ware, Warengruppen und Namen tragen Präfix `E2E` und Suffix; die Kategorie
 * der Test-Warengruppe wird am Ende der Abläufe zurückgesetzt, aufgeräumt wird per API (`afterAll`). Die Entwürfe verwirft jeder Ablauf selbst (Eigenbelege lassen sich keinem Lauf zuordnen, ein Aufräumen
 * über alle Entwürfe würde parallele Specs stören).
 */
test.describe.configure({ mode: 'serial' });

const suf = suffix();
let ware: E2eWare | undefined;
const gruppeName = `E2E Gruppe Kat ${suf}`;
const untergruppeName = `E2E Untergruppe Kat ${suf}`;

test.beforeAll(async ({ request }) => {
  ware = await legeWareAn(api(request), `E2E Cola ${suf}`, []);
});

test.afterAll(async ({ request }) => {
  const a = api(request);
  await raeumeWareAuf(a, ware);
  // Kinder zuerst löschen.
  const gruppen =
    await a.get<{ id: string; name: string; parentId: string | null }[]>('/api/warengruppen');
  for (const name of [untergruppeName, gruppeName])
    for (const g of gruppen.filter((x) => x.name === name)) {
      const r = await a.loesche(`/api/warengruppen/${g.id}`);
      if (!r.ok())
        await a
          .put(`/api/warengruppen/${g.id}/archiv`, { archiviert: true })
          .catch(() => undefined);
    }
});

async function verwirfEntwurf(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Entwurf verwerfen' }).click();
  const d = dialog(page, 'Entwurf verwerfen?');
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege$/);
}

/** Eigenbeleg ohne Datei starten und die Test-Ware im ersten Posten wählen (der Entwurf wird angelegt). */
async function eigenbelegMitWare(page: Page, tabelle: boolean): Promise<void> {
  await page.goto('finanzen/belege/neu');
  await page
    .getByRole('switch', { name: 'Eigenbeleg (ohne Datei)' })
    .setChecked(true, { force: true });
  if (tabelle) {
    await page.getByRole('combobox', { name: 'Ware, Waren, neue Zeile' }).click();
  } else {
    await page.getByRole('radio', { name: 'Ware (Lager)' }).first().check({ force: true });
    await page.getByPlaceholder('Ware suchen').first().click();
  }
  await page.getByRole('option', { name: ware!.name }).first().click();
  await page.waitForURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);
}

const kategorieDialog = (page: Page) => dialog(page, 'Kategorie der Warengruppe');

/** Leert das Select „Kategorie“ im offenen Dialog über das Löschen-Kreuz (Button im Feld: das Kreuz hat keinen Namen). */
async function leereKategorie(page: Page): Promise<void> {
  const d = kategorieDialog(page);
  await d.getByRole('combobox', { name: 'Kategorie' }).locator('..').locator('button').click();
  await expect(d.getByRole('combobox', { name: 'Kategorie' })).toHaveValue('');
}

/** Kategorie der Test-Warengruppe über den Stift im offenen Ware-Dialog leeren. */
async function setzeKategorieZurueck(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Kategorie der Warengruppe bearbeiten' }).click();
  const k = kategorieDialog(page);
  await expect(k).toBeVisible();
  await leereKategorie(page);
  await k.getByRole('button', { name: 'Speichern' }).click();
  await expect(k).toBeHidden();
}

test.describe('Beleg Desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Kategorie der Warengruppe im Ware-Formular ändern', async ({ page }) => {
    // 1-3: Eigenbeleg, Ware wählen.
    await eigenbelegMitWare(page, true);

    // 4-5: Ware bearbeiten, Warengruppe ohne Klammer.
    await page
      .getByRole('button', { name: /^Ware bearbeiten \(Gebinde\)/ })
      .first()
      .click();
    const wd = dialog(page, 'Ware bearbeiten');
    await expect(wd).toBeVisible();
    const gruppe = `${ware!.name} Gruppe`;
    await expect(wd.getByRole('combobox', { name: 'Warengruppe' })).toHaveValue(gruppe);

    // 6-8: Kategorie „Einkauf“ setzen.
    await wd.getByRole('button', { name: 'Kategorie der Warengruppe bearbeiten' }).click();
    const k = kategorieDialog(page);
    await expect(k).toBeVisible();
    await expect(k.getByText(gruppe)).toBeVisible();
    await waehle(page, 'Kategorie', 'Einkauf');
    await k.getByRole('button', { name: 'Speichern' }).click();
    await expect(k).toBeHidden();
    await expect(wd).toBeVisible();
    await expect(wd.getByRole('combobox', { name: 'Warengruppe' })).toHaveValue(
      `${gruppe} (Einkauf)`,
    );

    // 9: Zurücksetzen.
    await setzeKategorieZurueck(page);
    await expect(wd.getByRole('combobox', { name: 'Warengruppe' })).toHaveValue(gruppe);

    // Aufräumen.
    await page.keyboard.press('Escape');
    await expect(wd).toBeHidden();
    await verwirfEntwurf(page);
  });
});

test.describe('Telefon', () => {
  test('Standardkategorie der Warengruppe aus dem Beleg speichern', async ({ page }) => {
    const gruppe = `${ware!.name} Gruppe`;
    // 1-2: Eigenbeleg, Ware ohne Kategorie der Warengruppe.
    await eigenbelegMitWare(page, false);
    await expect(page.getByText('Der Warengruppe ist keine Kategorie zugeordnet.')).toBeVisible();
    const speichernKnopf = page.getByRole('button', {
      name: 'Als Standardkategorie der Warengruppe speichern',
    });
    await expect(speichernKnopf).toHaveCount(0);

    // 3: Kategorie im Posten wählen, Knopf erscheint (42 x 42, im Viewport).
    await page.getByPlaceholder('Kategorie suchen').first().click();
    await page.getByRole('option', { name: 'Getränke' }).first().click();
    await expect(speichernKnopf).toBeVisible();
    const box = (await speichernKnopf.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(42);
    expect(box.height).toBeGreaterThanOrEqual(42);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);

    // 4: Rückfrage.
    await speichernKnopf.click();
    const frage = dialog(page, 'Standardkategorie speichern');
    await expect(frage).toBeVisible();
    await expect(
      frage.getByText(
        `Soll Getränke als Standardkategorie der Warengruppe ${gruppe} hinterlegt werden?`,
      ),
    ).toBeVisible();
    await expect(frage.getByRole('button', { name: 'Abbrechen' })).toBeVisible();

    // 5: Speichern, Knopf verschwindet, Warengruppe zeigt die Kategorie.
    await frage.getByRole('button', { name: 'Speichern' }).click();
    await expect(frage).toBeHidden();
    await expect(speichernKnopf).toHaveCount(0);
    await page
      .getByRole('button', { name: /^Ware bearbeiten \(Gebinde\)/ })
      .first()
      .click();
    const wd = dialog(page, 'Ware bearbeiten');
    await expect(wd.getByRole('combobox', { name: 'Warengruppe' })).toHaveValue(
      `${gruppe} (Getränke)`,
    );

    // 6: Zurücksetzen, aufräumen.
    await setzeKategorieZurueck(page);
    await expect(wd.getByRole('combobox', { name: 'Warengruppe' })).toHaveValue(gruppe);
    await page.keyboard.press('Escape');
    await expect(wd).toBeHidden();
    await verwirfEntwurf(page);
  });

  test('Kategorie im Warengruppen-Formular setzen (anlegen und bearbeiten)', async ({
    page,
    request,
  }) => {
    const aktionen = (name: string) => page.getByRole('button', { name: `Aktionen für ${name}` });

    // 1: Warengruppe mit Kategorie anlegen.
    await page.goto('waren?tab=warengruppen');
    await page.getByRole('button', { name: 'Warengruppe anlegen' }).click();
    const d = dialog(page, 'Warengruppe anlegen');
    await expect(d).toBeVisible();
    await d.getByLabel('Name', { exact: true }).fill(gruppeName);
    await waehle(page, 'Kategorie', 'Getränke');
    await d.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(d).toBeHidden();
    await expect(page.getByText(gruppeName, { exact: true })).toBeVisible();

    // 2: Bearbeiten zeigt die Kategorie.
    await aktionen(gruppeName).click();
    await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
    const bearbeiten = dialog(page, 'Warengruppe bearbeiten');
    await expect(bearbeiten).toBeVisible();
    await expect(bearbeiten.getByRole('combobox', { name: 'Kategorie' })).toHaveValue('Getränke');
    await page.keyboard.press('Escape');
    await expect(bearbeiten).toBeHidden();

    // 3: Untergruppe ohne Kategorie erbt.
    await aktionen(gruppeName).click();
    await page.getByRole('menuitem', { name: 'Untergruppe anlegen' }).click();
    const unter = dialog(page, 'Untergruppe anlegen');
    await expect(unter).toBeVisible();
    await unter.getByLabel('Name', { exact: true }).fill(untergruppeName);
    await expect(unter.getByText(`Geerbt von ${gruppeName}`)).toBeVisible();
    await unter.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(unter).toBeHidden();
    await expect(page.getByText(untergruppeName, { exact: true })).toBeVisible();

    // 4: Kategorie der Gruppe leeren und speichern.
    await aktionen(gruppeName).click();
    await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
    const wieder = dialog(page, 'Warengruppe bearbeiten');
    await expect(wieder).toBeVisible();
    await wieder
      .getByRole('combobox', { name: 'Kategorie' })
      .locator('..')
      .locator('button')
      .click();
    await expect(wieder.getByRole('combobox', { name: 'Kategorie' })).toHaveValue('');
    await wieder.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(wieder).toBeHidden();
    const gruppen = await api(request).get<{ name: string; kategorieId: string | null }[]>(
      '/api/finanzen/warengruppen-kategorien',
    );
    expect(gruppen.find((g) => g.name === gruppeName)?.kategorieId).toBeNull();
  });
});
