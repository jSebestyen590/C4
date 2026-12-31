import { expect, test, type Page } from '@playwright/test';
import { api, suffix, type Api } from './helfer/api';
import { dialog, meldungenSchliessen, schliessenKreuz } from './helfer/bedienung';

interface PersonKurz {
  id: string;
  name: string;
}

/** Löscht die Person(en) mit genau diesem Namen samt ihren Privatpartys. */
async function raeumePersonAuf(a: Api, name: string): Promise<void> {
  const liste = await a.get<PersonKurz[]>('/api/privatpartys/personen');
  for (const p of liste.filter((x) => x.name === name)) {
    const person = await a.get<{ privatpartys: { id: string }[] }>(
      `/api/privatpartys/personen/${p.id}`,
    );
    for (const party of person.privatpartys) await a.loesche(`/api/privatpartys/${party.id}`);
    await a.loesche(`/api/privatpartys/personen/${p.id}`);
  }
}

/** Die vier Wege, den Personendialog zu schließen. */
function schliessWege(page: Page, titel: string): [string, () => Promise<void>][] {
  const modal = dialog(page, titel);
  return [
    ['X', () => schliessenKreuz(modal).click()],
    ['Escape', () => page.keyboard.press('Escape')],
    ['Klick außerhalb', () => page.mouse.click(2, 2)],
    ['Abbrechen', () => modal.getByRole('button', { name: 'Abbrechen' }).click()],
  ];
}

test('Privatparty: Person im Dialog anlegen, Verlustschutz, bearbeiten, löschen', async ({
  page,
  request,
}) => {
  const a = api(request);
  const name = `E2E Dialog ${suffix()}`;
  const anlegen = dialog(page, 'Person anlegen');
  const bearbeiten = dialog(page, 'Person bearbeiten');
  const warnung = dialog(page, 'Eingabe verwerfen?');
  const nameFeld = anlegen.getByLabel('Name');
  const oeffnen = page.getByRole('button', { name: 'Person anlegen', exact: true });
  const posts: string[] = [];
  page.on('request', (r) => {
    const pfad = new URL(r.url()).pathname;
    if (r.method() === 'POST' && pfad.startsWith('/api/privatpartys')) posts.push(pfad);
  });

  try {
    await page.goto('privatpartys');
    await expect(page.getByRole('heading', { name: 'Privatpartys', exact: true })).toBeVisible();
    await meldungenSchliessen(page);
    await page.getByRole('link', { name: 'Privatparty anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Privatparty anlegen' })).toBeVisible();

    // Unverändert: jeder Weg schließt ohne Rückfrage.
    for (const [weg, schliessen] of schliessWege(page, 'Person anlegen')) {
      await test.step(`unverändert schließen: ${weg}`, async () => {
        await oeffnen.click();
        await expect(nameFeld).toBeVisible();
        await schliessen();
        await expect(page.getByRole('dialog')).toHaveCount(0);
      });
    }

    // Geändert: jeder Weg fragt nach, „Abbrechen“ behält die Eingabe.
    await oeffnen.click();
    await nameFeld.fill(name);
    for (const [weg, schliessen] of schliessWege(page, 'Person anlegen')) {
      await test.step(`geändert schließen: ${weg}`, async () => {
        await schliessen();
        await expect(warnung).toBeVisible();
        await warnung.getByRole('button', { name: 'Abbrechen' }).click();
        await expect(warnung).toHaveCount(0);
        await expect(anlegen).toBeVisible();
        await expect(nameFeld).toHaveValue(name);
      });
    }

    await page.keyboard.press('Escape');
    await expect(warnung).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(warnung).toHaveCount(0);
    await expect(anlegen).toBeVisible();
    await expect(nameFeld).toHaveValue(name);

    // Browser-Zurück: Warnung der Seite liegt bedienbar über dem Personendialog.
    await page.goBack();
    await expect(warnung).toBeVisible();
    for (const knopf of ['Weiter bearbeiten', 'Verwerfen']) {
      await warnung.getByRole('button', { name: knopf }).click({ trial: true });
    }
    await page.keyboard.press('Escape');
    await expect(warnung).toHaveCount(0);
    await expect(anlegen).toBeVisible();

    await page.goBack();
    await warnung.getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(warnung).toHaveCount(0);
    await expect(page).toHaveURL(/\/privatpartys\/neu$/);
    await expect(nameFeld).toHaveValue(name);

    await nameFeld.press('Enter');
    await expect(page.getByText('Die Person wurde angelegt.')).toBeVisible();
    const personFeld = page.getByRole('combobox', { name: 'Person' });
    await expect(personFeld).toHaveValue(name);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(posts).toEqual(['/api/privatpartys/personen']);
    await meldungenSchliessen(page);

    await personFeld.click();
    await page.getByRole('option', { name }).click();
    await expect(personFeld).toHaveValue('');
    await page.goBack();
    await expect(page).toHaveURL(/\/privatpartys$/);
    await expect(page.getByRole('heading', { name: 'Privatpartys', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('link', { name: 'Personen', exact: true }).click();
    await page.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();

    await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    const notizen = bearbeiten.getByLabel('Notizen');
    await notizen.fill('E2E Notiz');
    await bearbeiten.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(warnung).toBeVisible();
    await warnung.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(warnung).toHaveCount(0);
    await expect(notizen).toHaveValue('E2E Notiz');
    await schliessenKreuz(bearbeiten).click();
    await warnung.getByRole('button', { name: 'Verwerfen' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'Personen-Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
    await dialog(page, 'Person löschen?').getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByText('Die Person wurde gelöscht.')).toBeVisible();
    await expect(page).toHaveURL(/\/privatpartys\/personen$/);
    await expect(page.getByRole('heading', { name: 'Personen', exact: true })).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page.getByText(name)).toHaveCount(0);
  } finally {
    await raeumePersonAuf(a, name);
  }
});
