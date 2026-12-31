import { expect, test } from '@playwright/test';
import { api, ich, suffix, type Api } from './helfer/api';
import { dialog, meldungenSchliessen, waehleMitglied } from './helfer/bedienung';

interface UmfrageKurz {
  id: string;
  titel: string;
}

interface Kreis {
  status: string[];
  posten: string[];
  personen: string[];
}

/** Löscht übrig gebliebene Umfragen mit genau diesem Titel. */
async function raeumeUmfragenAuf(a: Api, titel: string): Promise<void> {
  const liste = await a.get<UmfrageKurz[]>('/api/umfragen');
  for (const u of liste.filter((x) => x.titel === titel)) await a.loesche(`/api/umfragen/${u.id}`);
}

test('Umfrage anlegen und löschen', async ({ page, request }) => {
  const a = api(request);
  const { sub } = await ich(a);
  const titel = `E2E Löschen ${suffix()}`;

  // Sicherung: eine Umfrage mit anderem Kreis als nur dem Testkonto darf nie angelegt werden (Pushs).
  await page.route(/\/api\/umfragen$/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const body = route.request().postDataJSON() as { pflicht: Kreis; optional: Kreis };
    const leer = (k: Kreis) => k.status.length === 0 && k.posten.length === 0;
    const nurIch =
      leer(body.pflicht) &&
      leer(body.optional) &&
      body.optional.personen.length === 0 &&
      body.pflicht.personen.length === 1 &&
      body.pflicht.personen[0] === sub;
    return nurIch ? route.continue() : route.abort();
  });

  try {
    await page.goto('umfragen');
    await expect(page.getByRole('heading', { name: 'Umfragen', exact: true })).toBeVisible();
    await meldungenSchliessen(page);
    await page.getByRole('link', { name: 'Umfrage anlegen' }).click();
    await page.getByRole('button', { name: /^Frage oder Fragen/ }).click();

    await page.getByLabel('Titel').fill(titel);
    await page.getByLabel('Antwort 1', { exact: true }).fill('Ja');
    await page.getByLabel('Antwort 2', { exact: true }).fill('Nein');

    // „Müssen abstimmen“ steht vor „Dürfen abstimmen“: jeweils das erste Feld.
    const mitglied = page.getByRole('checkbox', { name: 'Mitglied', exact: true }).first();
    await expect(mitglied).toBeChecked();
    await mitglied.uncheck();
    const personen = page.getByRole('combobox', { name: 'Einzelne Personen' }).first();
    await waehleMitglied(page, personen, /^Testuser2( \(|$)/, 'Testuser2');
    await page.keyboard.press('Escape');

    // Vor dem Absenden: kein Status, kein Posten, als Person nur Testuser2 (der Kreis steht in der Seite).
    await expect(
      page.getByRole('checkbox', {
        checked: true,
        name: /Mitglied|Anwärter|Alt|Ehren|Gast|Förder/,
      }),
    ).toHaveCount(0);
    await expect(page.getByText(/^Testuser2( \(.*\))?$/).filter({ visible: true })).toHaveCount(1);

    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page.getByRole('heading', { name: titel })).toBeVisible();
    await expect(page.getByText(/0 von 1 abgestimmt/)).toBeVisible();

    await page.getByRole('button', { name: 'Aktionen zur Umfrage' }).click();
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
    await dialog(page).getByRole('button', { name: 'Löschen', exact: true }).click();
    await expect(page.getByText('Die Umfrage wurde gelöscht.')).toBeVisible();
    await expect(page).toHaveURL(/\/umfragen$/);
    await expect(page.getByRole('heading', { name: 'Umfragen', exact: true })).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page.getByText(titel)).toHaveCount(0);
  } finally {
    await raeumeUmfragenAuf(a, titel);
  }
});

test('Umfrage anlegen: Typwechsel mit und ohne Eingaben', async ({ page }) => {
  const frage = page.getByRole('button', { name: /^Frage oder Fragen/ });
  const wechseln = page.getByRole('button', { name: 'Anderen Typ wählen' });
  const auswahl = page.getByText('Was möchtest du anlegen?');
  const titel = page.getByLabel('Titel');
  const warnung = dialog(page, 'Eingabe verwerfen?');

  await page.goto('umfragen');
  await expect(page.getByRole('heading', { name: 'Umfragen', exact: true })).toBeVisible();
  await meldungenSchliessen(page);
  await page.getByRole('link', { name: 'Umfrage anlegen' }).click();
  await frage.click();
  await expect(titel).toBeVisible();

  await wechseln.click();
  await expect(auswahl).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await frage.click();
  await titel.fill('E2E Umfrage');
  await wechseln.click();
  await expect(
    warnung.getByText('Beim Wechsel des Typs gehen deine Eingaben verloren.'),
  ).toBeVisible();
  await warnung.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(warnung).toHaveCount(0);
  await expect(titel).toHaveValue('E2E Umfrage');

  await wechseln.click();
  await warnung.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(auswahl).toBeVisible();

  await page.getByRole('link', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/\/umfragen$/);
  await expect(page.getByRole('heading', { name: 'Umfragen', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
