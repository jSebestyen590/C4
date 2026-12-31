import { expect, test, type Page } from '@playwright/test';
import { api, suffix, type Api } from './helfer/api';
import { bestaetigen, dialog, erwarteMeldung, meldungenSchliessen } from './helfer/bedienung';

/**
 * Abläufe aus `docs/plans/buch-anfangssaldo-pruefablaeufe.md` (Desktop): Anfangssaldo beim Anlegen und
 * Nachtragen. Die Testseiten sind extern (`E2E …`); Einträge lassen sich nicht löschen, deshalb werden sie
 * storniert (Saldo 0) und die Seiten archiviert.
 */
test.use({
  viewport: { width: 1440, height: 900 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
});

interface Seite {
  id: string;
  externName: string | null;
}

interface Eintrag {
  id: string;
  storniert: boolean;
  stornoVon: unknown;
}

/** Aufräumen per API, auch nach einem Fehlschlag: nur die noch aktive eigene Seite mit diesem Namen. */
async function raeumeSeiteAuf(a: Api, name: string): Promise<void> {
  const seiten = await a.get<Seite[]>('/api/buch/seiten');
  for (const { id } of seiten.filter((s) => s.externName === name)) {
    const { verlauf } = await a.get<{ verlauf: Eintrag[] }>(`/api/buch/seiten/${id}`);
    for (const e of verlauf.filter((x) => !x.storniert && !x.stornoVon)) {
      await a.post(`/api/buch/eintraege/${e.id}/storno`, {
        idempotenzSchluessel: crypto.randomUUID(),
        text: 'E2E Aufräumen',
      });
    }
    await a.post(`/api/buch/seiten/${id}/archivieren`);
  }
}

/** Der große Saldo oben auf der Seite (derselbe Betrag steht auch im Verlauf). */
const saldo = (page: Page) => page.getByText('Saldo', { exact: true }).locator('../..');

const erwarteSaldo = (page: Page, betrag: string) =>
  expect(saldo(page).getByText(betrag, { exact: true })).toBeVisible();

const nachtragenKnopf = (page: Page) =>
  page.getByRole('button', { name: 'Anfangssaldo nachtragen', exact: true });

/** Öffnet „Seite anlegen“ für eine externe Seite und gibt den Dialog zurück. */
async function oeffneAnlegen(page: Page, name: string) {
  await page.goto('finanzen/buch');
  await page.getByRole('button', { name: 'Seite anlegen', exact: true }).click();
  const anlegen = dialog(page, 'Seite anlegen');
  await anlegen.getByText('Extern', { exact: true }).click();
  await anlegen.getByRole('textbox', { name: 'Externer Name' }).fill(name);
  return anlegen;
}

async function storniereEintrag(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Stornieren', exact: true }).click();
  const storno = dialog(page, 'Eintrag stornieren');
  await storno.getByRole('textbox', { name: 'Begründung' }).fill('E2E Testkorrektur');
  await storno.getByRole('button', { name: 'Jetzt stornieren', exact: true }).click();
  await expect(storno).toBeHidden();
  await erwarteMeldung(page, 'Der Eintrag wurde storniert.');
  await erwarteSaldo(page, '0,00 €');
  await meldungenSchliessen(page);
}

async function archiviere(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Seite archivieren', exact: true }).click();
  await bestaetigen(page, 'Seite archivieren', 'Archivieren');
  await expect(page.getByText('Archiviert', { exact: true })).toBeVisible();
  await erwarteSaldo(page, '0,00 €');
}

test('Anfangssaldo beim Anlegen', async ({ page, request }) => {
  const name = `E2E Anfangssaldo A ${suffix()}`;
  try {
    const anlegen = await oeffneAnlegen(page, name);
    const betrag = anlegen.getByRole('textbox', { name: 'Anfangssaldo aus dem Buch (optional)' });
    const knopf = anlegen.getByRole('button', { name: 'Anlegen', exact: true });
    await betrag.fill('abc');
    await betrag.blur();
    await expect(
      anlegen.getByText('Bitte gib einen Betrag wie 1,10 oder 1.234,56 ein.'),
    ).toBeVisible();
    await expect(knopf).toBeDisabled();
    // „Schulden“ ist vorgewählt.
    await expect(anlegen.getByRole('radio', { name: 'Schulden' })).toBeChecked();
    await betrag.fill('12,50');
    await knopf.click();

    await expect(page).toHaveURL(/\/finanzen\/buch\/seiten\/[^/]+$/);
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await erwarteSaldo(page, '−12,50 €');
    await expect(page.getByText('Anfangssaldo', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stornieren', exact: true })).toBeVisible();
    await expect(nachtragenKnopf(page)).toBeHidden();

    await meldungenSchliessen(page);
    await storniereEintrag(page);
    await archiviere(page);
  } finally {
    await raeumeSeiteAuf(api(request), name);
  }
});

test('Anfangssaldo nachtragen, stornieren, neu nachtragen', async ({ page, request }) => {
  const name = `E2E Anfangssaldo B ${suffix()}`;
  try {
    const anlegen = await oeffneAnlegen(page, name);
    await anlegen.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page).toHaveURL(/\/finanzen\/buch\/seiten\/[^/]+$/);
    const seitenUrl = page.url();
    await erwarteSaldo(page, '0,00 €');
    await expect(page.getByText('Noch keine Einträge.')).toBeVisible();
    await meldungenSchliessen(page);

    await nachtragenKnopf(page).click();
    const nachtragen = dialog(page, 'Anfangssaldo nachtragen');
    const betrag = nachtragen.getByRole('textbox', { name: 'Betrag aus dem Buch' });
    const knopf = nachtragen.getByRole('button', { name: 'Nachtragen', exact: true });
    await expect(knopf).toBeDisabled();
    await betrag.fill('abc');
    await expect(knopf).toBeDisabled();
    await betrag.fill('0');
    await expect(knopf).toBeDisabled();
    await nachtragen.getByText('Guthaben', { exact: true }).click();
    await betrag.fill('20,00');
    await expect(nachtragen.getByText('Saldo: 0,00 € → 20,00 €')).toBeVisible();
    await knopf.click();
    await expect(nachtragen).toBeHidden();
    await erwarteSaldo(page, '20,00 €');
    await expect(page.getByText('+20,00 €', { exact: true })).toBeVisible();
    await expect(nachtragenKnopf(page)).toBeHidden();
    await meldungenSchliessen(page);

    await storniereEintrag(page);
    await expect(page.getByText('Storno', { exact: true })).toBeVisible();
    await expect(page.getByText('Storniert', { exact: true })).toBeVisible();

    await nachtragenKnopf(page).click();
    // „Schulden“ ist wieder vorgewählt.
    await expect(nachtragen.getByRole('radio', { name: 'Schulden' })).toBeChecked();
    await betrag.fill('5,00');
    await expect(nachtragen.getByText('Saldo: 0,00 € → −5,00 €')).toBeVisible();
    await knopf.click();
    await expect(nachtragen).toBeHidden();
    await erwarteSaldo(page, '−5,00 €');
    await meldungenSchliessen(page);

    // Externe Seiten mit Anfangssaldo stehen nicht in der Rangliste.
    await page.goto('buch');
    await expect(page.getByRole('heading', { name: 'Rangliste' })).toBeVisible();
    await expect(
      page.getByRole('table').or(page.getByText('Dafür gibt es noch keine Einträge.')).first(),
    ).toBeVisible();
    await expect(page.getByText('E2E Anfangssaldo')).toHaveCount(0);

    await page.goto(seitenUrl);
    await storniereEintrag(page);
    await archiviere(page);
  } finally {
    await raeumeSeiteAuf(api(request), name);
  }
});
