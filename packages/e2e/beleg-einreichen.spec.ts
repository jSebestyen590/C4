import { expect, test, type Page } from '@playwright/test';
import { api, suffix, zugangstoken, type Api } from './helfer/api';
import { dialog } from './helfer/bedienung';
import { ladeBelegbildHoch } from './helfer/finanzen';

/**
 * Beleg einreichen, Beleg-Entwurf und Verwerfen eines eingereichten Belegs
 * (`docs/plans/finanzen-korrektheit-pruefablaeufe.md`), Telefonbreite. Die Testdaten tragen Präfix `E2E` und Suffix;
 * jeder Test zieht seine Einreichungen zurück bzw. löscht seinen Entwurf. Ein verworfener Beleg bleibt (Status
 * „verworfen“).
 */
const API = '/api/finanzen/einreichungen';

interface Einreichung {
  id: string;
  notiz: string | null;
  status: string;
  verworfenGrund: string | null;
}

const liste = (a: Api) => a.get<Einreichung[]>(API);

/** Zieht noch nicht bearbeitete Einreichungen mit dieser Notiz zurück (Aufräumen). */
async function zieheZurueck(a: Api, notiz: string): Promise<void> {
  for (const e of await liste(a))
    if (e.notiz === notiz && e.status === 'eingereicht') await a.loesche(`${API}/${e.id}`);
}

async function fuelleBeleg(page: Page, notiz: string): Promise<void> {
  await page.goto('belege/einreichen');
  await ladeBelegbildHoch(page, 'E2E-beleg.png');
  await page.getByRole('textbox', { name: 'Betrag' }).fill('22,22');
  await page.getByRole('textbox', { name: 'Notiz' }).fill(notiz);
}

const einreichenKnopf = (page: Page) =>
  page.getByRole('button', { name: 'Einreichen', exact: true });

/** Antwort auf den POST der Einreichung. */
const postAntwort = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(API));

const schluesselVon = (daten: unknown) =>
  (daten as { idempotenzSchluessel: string }).idempotenzSchluessel;

test('Beleg einreichen mit verlorener Antwort', async ({ page, request }) => {
  const a = api(request);
  const notiz = `E2E Beleg ${suffix()}`;
  const vorher = new Set((await liste(a)).map((e) => e.id));
  const neue = async () => (await liste(a)).filter((e) => !vorher.has(e.id) && e.notiz === notiz);
  try {
    // Die erste Anfrage kommt beim Server an, ihre Antwort geht verloren.
    let ersterSchluessel = '';
    let ersterStatus = 0;
    await page.route(
      `**${API}`,
      async (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        ersterSchluessel = schluesselVon(route.request().postDataJSON());
        ersterStatus = (await route.fetch()).status();
        await route.abort();
        await page.unroute(`**${API}`);
      },
      { times: 1 },
    );

    await fuelleBeleg(page, notiz);
    await einreichenKnopf(page).click();
    await expect(page.getByText('Der Beleg konnte nicht eingereicht werden.')).toBeVisible();
    expect(ersterStatus).toBe(201);

    const zweite = postAntwort(page);
    await einreichenKnopf(page).click();
    const antwort = await zweite;
    expect(antwort.status()).toBe(200);
    expect(schluesselVon(antwort.request().postDataJSON())).toBe(ersterSchluessel);
    await expect(page.getByText('Dein Beleg wurde eingereicht.')).toBeVisible();

    const nachWiederholung = await neue();
    expect(nachWiederholung).toHaveLength(1);
    await expect(page).toHaveURL(/\/belege$/);
    await expect(page.locator(`a[href$="/belege/${nachWiederholung[0]!.id}"]`)).toBeVisible();

    // Derselbe Beleg frisch eingereicht: neuer Schlüssel, zweite Einreichung.
    await fuelleBeleg(page, notiz);
    const frisch = postAntwort(page);
    await einreichenKnopf(page).click();
    const dritte = await frisch;
    expect(dritte.status()).toBe(201);
    expect(schluesselVon(dritte.request().postDataJSON())).not.toBe(ersterSchluessel);
    await expect(page).toHaveURL(/\/belege$/);
    expect(await neue()).toHaveLength(2);
    for (const e of await neue())
      await expect(page.locator(`a[href$="/belege/${e.id}"]`)).toBeVisible();
  } finally {
    await zieheZurueck(a, notiz);
  }
});

test('Beleg-Entwurf anlegen, ändern, verwerfen', async ({ page, request }) => {
  const a = api(request);
  let entwurfId = '';
  try {
    await page.goto('finanzen/belege/neu');
    const nummer = page.getByRole('textbox', { name: 'Rechnungsnummer' });
    await nummer.fill(`E2E Entwurf ${suffix()}`);
    await nummer.blur();
    await expect(page).toHaveURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);
    entwurfId = page.url().split('/').pop()!;
    await expect(page.getByText('Entwurf gespeichert')).toBeVisible();

    const summe = page.getByRole('textbox', { name: 'Belegsumme (brutto)' });
    const gespeichert = page.waitForResponse(
      (r) =>
        r.request().method() === 'PUT' &&
        r.url().endsWith(`/api/finanzen/beleg-entwuerfe/${entwurfId}`),
    );
    await summe.fill('3,33');
    await summe.blur();
    expect((await gespeichert).ok()).toBe(true);
    await expect(page.getByText('Entwurf gespeichert')).toBeVisible();

    await page.getByRole('button', { name: 'Entwurf verwerfen' }).click();
    const d = dialog(page, 'Entwurf verwerfen?');
    await d.getByRole('button', { name: 'Verwerfen', exact: true }).click();
    await expect(page).toHaveURL(/\/finanzen\/belege$/);
    await expect(page.locator(`a[href$="/finanzen/belege/entwurf/${entwurfId}"]`)).toHaveCount(0);
    const antwort = await request.get(`/api/finanzen/beleg-entwuerfe/${entwurfId}`, {
      headers: { authorization: `Bearer ${zugangstoken()}` },
    });
    expect(antwort.status()).toBe(404);
    entwurfId = '';
  } finally {
    if (entwurfId) await a.loesche(`/api/finanzen/beleg-entwuerfe/${entwurfId}`);
  }
});

test('Eingereichten Beleg mit Grund verwerfen', async ({ page, request }) => {
  const a = api(request);
  const notiz = `E2E Verwerfen ${suffix()}`;
  const grund = `E2E Grund ${suffix()}`;
  try {
    await fuelleBeleg(page, notiz);
    await einreichenKnopf(page).click();
    await expect(page).toHaveURL(/\/belege$/);
    const eintrag = (await liste(a)).find((e) => e.notiz === notiz)!;
    expect(eintrag, 'neue Einreichung').toBeTruthy();

    await page.goto('finanzen/belege');
    await page.locator(`a[href$="/finanzen/belege/entwurf/${eintrag.id}"]`).first().click();
    await expect(page.getByText(notiz)).toBeVisible();
    await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
    const d = dialog(page, 'Eingereichten Beleg verwerfen?');
    await d.getByRole('textbox', { name: 'Begründung' }).fill(grund);
    await d.getByRole('button', { name: 'Verwerfen', exact: true }).click();
    await expect(page.getByText('Der Beleg wurde verworfen.')).toBeVisible();
    // Danach folgt die nächste offene Einreichung, sonst die Liste.
    await expect(page).not.toHaveURL(new RegExp(eintrag.id));
    await page.goto('finanzen/belege');
    await expect(page.getByRole('heading', { name: 'Belege', exact: true })).toBeVisible();
    await expect(page.locator(`a[href$="/finanzen/belege/entwurf/${eintrag.id}"]`)).toHaveCount(0);

    const danach = (await liste(a)).find((e) => e.id === eintrag.id)!;
    expect(danach.status).toBe('verworfen');
    expect(danach.verworfenGrund).toBe(grund);
    await page.goto(`belege/${eintrag.id}`);
    await expect(page.getByText(grund)).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: grund })).toContainText('Verworfen');
  } finally {
    await zieheZurueck(a, notiz);
  }
});

const ENTWUERFE = '/api/finanzen/beleg-entwuerfe';

test('Beleg-Entwurf verwerfen', async ({ page, request }) => {
  const a = api(request);
  const lauf = suffix();
  const angelegt = new Set<string>();
  const neue: string[] = [];
  const fehlgeschlagen: string[] = [];
  const istEntwurf = (url: string) => new URL(url).pathname.startsWith(ENTWUERFE);
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === ENTWUERFE) neue.push(r.url());
  });
  page.on('response', (r) => {
    if (r.request().method() === 'PUT' && istEntwurf(r.url()) && !r.ok())
      fehlgeschlagen.push(`${r.status()} ${r.url()}`);
  });
  page.on('requestfailed', (r) => {
    if (r.method() === 'PUT' && istEntwurf(r.url())) fehlgeschlagen.push(r.url());
  });

  const nummer = page.getByRole('textbox', { name: 'Rechnungsnummer' });
  const knopf = page.getByRole('button', { name: 'Entwurf verwerfen' });
  const rueckfrage = dialog(page, 'Entwurf verwerfen?');
  const anlegen = () => page.getByRole('link', { name: 'Beleg anlegen' }).click();
  const erwarteListe = async () => {
    await expect(page).toHaveURL(/\/finanzen\/belege$/);
    await expect(page.getByRole('heading', { name: 'Belege', exact: true })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(/fehlgeschlagen|konnte nicht/)).toHaveCount(0);
  };
  const entwurfId = async () => {
    await expect(page).toHaveURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);
    const id = page.url().split('/').pop()!;
    angelegt.add(id);
    return id;
  };
  const verwerfen = async (id: string) => {
    await knopf.click();
    await rueckfrage.getByRole('button', { name: 'Verwerfen', exact: true }).click();
    await erwarteListe();
    const antwort = await request.get(`${ENTWUERFE}/${id}`, {
      headers: { authorization: `Bearer ${zugangstoken()}` },
    });
    expect(antwort.status()).toBe(404);
    angelegt.delete(id);
  };

  try {
    await page.goto('finanzen/belege');
    // Sofort verwerfen: noch nichts gespeichert, also keine Rückfrage und kein Entwurf.
    await anlegen();
    await nummer.fill(`E2E sofort ${lauf}`);
    await knopf.click();
    await erwarteListe();
    expect(neue).toHaveLength(0);

    await anlegen();
    await nummer.fill(`E2E auto ${lauf}`);
    const erster = await entwurfId();
    await nummer.pressSequentially(' weiter');
    await verwerfen(erster);
    expect(fehlgeschlagen).toEqual([]);

    await anlegen();
    await nummer.fill(`E2E neu ${lauf}`);
    await verwerfen(await entwurfId());
    expect(fehlgeschlagen).toEqual([]);
    // Je ein Entwurf für „auto“ und „neu“, keiner für „sofort“.
    expect(neue).toHaveLength(2);
  } finally {
    for (const id of angelegt) await a.loesche(`${ENTWUERFE}/${id}`);
  }
});
