import { expect, test, type Page } from '@playwright/test';
import { api, suffix, type Api } from './helfer/api';
import { erwarteGespeichert, legeWareAn, raeumeWareAuf, type E2eWare } from './helfer/angebote';
import { alsDesktop, keinHorizontalScroll, meldungenSchliessen } from './helfer/bedienung';

interface Treffer {
  markt: string;
  titel: string;
}

const treffer = (a: Api, wareId: string) =>
  a.get<Treffer[]>(`/api/angebote/merkliste/${wareId}/treffer`);

/** Schalter einer Karte der Merkliste (Karten und Tabelle stehen im DOM, nur der sichtbare zählt). */
const kartenSchalter = (page: Page, name: string) =>
  page.getByRole('switch', { name: `${name} in Angeboten vergleichen` }).filter({ visible: true });

const speichernKnopf = (page: Page, n: number) =>
  page.getByRole('button', { name: `Speichern (${n})` });

/** Wartet, bis die Merkliste geladen ist, und sucht die E2E-Waren des Laufs heraus. */
async function sucheWare(page: Page, text: string): Promise<void> {
  await page.getByLabel('Ware suchen').fill(text);
  await expect(
    page.getByRole('link', { name: text }).filter({ visible: true }).first(),
  ).toBeVisible();
}

test('Suchbegriff einer Ware pflegen', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Cola ${suffix()}`;
  let ware: E2eWare | undefined;
  try {
    // Vorbedingung: Suchbegriff „Cola“ trifft breit (auch Titel mit anderem Inhalt).
    ware = await legeWareAn(a, name, ['Cola']);
    await page.goto('angebote/merkliste');
    await sucheWare(page, name);
    await page.getByRole('link', { name }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`/angebote/merkliste/${ware.id}$`));
    await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    await expect(page.getByRole('switch', { name: 'In Angeboten vergleichen' })).toBeChecked();
    await expect(page.getByRole('heading', { name: 'Aktuelle Treffer' })).toBeVisible();
    await keinHorizontalScroll(page);

    const vorher = await treffer(a, ware.id);
    expect(vorher.length, 'Treffer für „Cola“').toBeGreaterThan(0);

    const eingabe = page.getByRole('combobox', { name: 'Suchbegriffe' });
    await eingabe.press('Backspace'); // entfernt den bisherigen Suchbegriff „Cola“
    await eingabe.fill('Coca-Cola 1L');
    await eingabe.press('Enter');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await erwarteGespeichert(page);

    await expect(page.getByText('Inhalt laut Gebinden der Ware: 1 l')).toBeVisible();
    const nachher = await treffer(a, ware.id);
    for (const t of nachher) {
      expect(t.titel, 'nur Titel mit 1 l').toMatch(/\b1\s?l\b/i);
      expect(t.titel).not.toMatch(/1[,.]25/);
    }
    if (nachher.length > 0)
      await expect(
        page.getByText(nachher[0]!.titel).filter({ visible: true }).first(),
      ).toBeVisible();
  } finally {
    await raeumeWareAuf(a, ware);
  }
});

test('Ware vom Vergleich ausnehmen', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Cola ${suffix()}`;
  let ware: E2eWare | undefined;
  try {
    ware = await legeWareAn(a, name, ['Coca Cola']);
    // 1: Schalter auf der Detailseite
    await page.goto(`angebote/merkliste/${ware.id}`);
    const schalter = page.getByRole('switch', { name: 'In Angeboten vergleichen' });
    await expect(schalter).toBeChecked();
    await schalter.click({ force: true });
    await erwarteGespeichert(page);
    await expect(schalter).not.toBeChecked();
    await meldungenSchliessen(page);

    // 2: auf /angebote fehlt die Karte
    await page.goto('angebote');
    await expect(page.getByRole('heading', { name: 'Waren im Angebot' })).toBeVisible();
    await expect(page.getByText(name).filter({ visible: true })).toHaveCount(0);

    // 3: Filter „Nicht verglichen“
    await page.goto('angebote/merkliste');
    await sucheWare(page, name);
    await page.getByText('Nicht verglichen', { exact: true }).click();
    const karte = page.getByRole('link', { name }).filter({ visible: true });
    await expect(karte).toHaveCount(1);
    await expect(
      page.getByText('nicht verglichen', { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(kartenSchalter(page, name)).not.toBeChecked();

    // 4: wieder einschalten, noch nicht gespeichert
    await kartenSchalter(page, name).setChecked(true, { force: true });
    await expect(page.getByText('geändert').filter({ visible: true })).toBeVisible();
    await expect(speichernKnopf(page, 1)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeVisible();
    await expect(karte).toHaveCount(1);

    // 5: Öffnen warnt
    await karte.click();
    const warnung = page.getByRole('dialog', { name: 'Eingabe verwerfen?' });
    await expect(warnung).toBeVisible();
    await warnung.getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(warnung).toBeHidden();
    await expect(page).toHaveURL(/\/angebote\/merkliste$/);

    // 6: speichern, Karte ist auf /angebote wieder da
    await speichernKnopf(page, 1).click();
    await erwarteGespeichert(page);
    await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeHidden();
    await page.goto('angebote');
    await expect(page.getByRole('heading', { name: 'Waren im Angebot' })).toBeVisible();
    await expect(page.getByRole('link', { name }).filter({ visible: true })).toHaveCount(1);
  } finally {
    await raeumeWareAuf(a, ware);
  }
});

test('Merkliste: Vergleich sammeln und speichern', async ({ page, request }) => {
  const a = api(request);
  const lauf = suffix();
  const cola = `E2E Cola ${lauf}`;
  const saft = `E2E Saft ${lauf}`;
  let colaWare: E2eWare | undefined;
  let saftWare: E2eWare | undefined;
  const schreibend: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/angebote/') && r.method() !== 'GET')
      schreibend.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  try {
    colaWare = await legeWareAn(a, cola, ['Coca Cola']);
    saftWare = await legeWareAn(a, saft, ['Apfelsaft']);
    await page.goto('angebote/merkliste');
    await page.getByLabel('Ware suchen').fill(`E2E`);
    await sucheWare(page, cola);
    await page.getByLabel('Ware suchen').fill(lauf);
    await expect(page.getByRole('link', { name: saft }).filter({ visible: true })).toHaveCount(1);
    await meldungenSchliessen(page);

    // 1-3: beide ausschalten
    await kartenSchalter(page, cola).setChecked(false, { force: true });
    await kartenSchalter(page, saft).setChecked(false, { force: true });
    await expect(page.getByText('geändert').filter({ visible: true })).toHaveCount(2);
    await expect(speichernKnopf(page, 2)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeVisible();
    expect(schreibend, 'kein Request beim Umschalten').toEqual([]);
    await keinHorizontalScroll(page);

    // 4-5: Saft wieder an
    await kartenSchalter(page, saft).setChecked(true, { force: true });
    await expect(page.getByText('geändert').filter({ visible: true })).toHaveCount(1);
    await expect(speichernKnopf(page, 1)).toBeVisible();

    // 6-9: Verlassen warnt
    await page.getByRole('link', { name: cola }).filter({ visible: true }).click();
    const warnung = page.getByRole('dialog', { name: 'Eingabe verwerfen?' });
    await expect(warnung).toBeVisible();
    await expect(warnung.getByRole('button', { name: 'Verwerfen' })).toBeVisible();
    await warnung.getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(warnung).toBeHidden();
    await expect(page).toHaveURL(/\/angebote\/merkliste$/);
    await expect(speichernKnopf(page, 1)).toBeVisible();

    // 10: genau ein PATCH
    await speichernKnopf(page, 1).click();
    await erwarteGespeichert(page);
    await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeHidden();
    expect(schreibend).toEqual(['PATCH /api/angebote/merkliste']);
    await expect(
      page.getByText('nicht verglichen', { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);
    await expect(kartenSchalter(page, cola)).not.toBeChecked();
    await meldungenSchliessen(page);

    // 11: einschalten und verwerfen
    await kartenSchalter(page, cola).setChecked(true, { force: true });
    await page.getByRole('button', { name: 'Verwerfen' }).click();
    await expect(kartenSchalter(page, cola)).not.toBeChecked();
    await expect(page.getByText('geändert').filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeHidden();

    // 12: einschalten und speichern
    await kartenSchalter(page, cola).setChecked(true, { force: true });
    await speichernKnopf(page, 1).click();
    await erwarteGespeichert(page);
    await expect(
      page.getByText('nicht verglichen', { exact: true }).filter({ visible: true }),
    ).toHaveCount(0);
    await expect(kartenSchalter(page, cola)).toBeChecked();
  } finally {
    await raeumeWareAuf(a, colaWare);
    await raeumeWareAuf(a, saftWare);
  }
});

test('Aus dem Vergleich kuratieren', async ({ page, request, browser, baseURL }) => {
  const a = api(request);
  const name = `E2E Cola ${suffix()}`;
  let ware: E2eWare | undefined;
  try {
    ware = await legeWareAn(a, name, ['Coca Cola']);
    const alle = await treffer(a, ware.id);
    const maerkte = new Set(alle.map((t) => t.markt));
    test.skip(maerkte.size < 2, 'Coca Cola ist gerade nur in einem Markt im Angebot');

    await page.goto('angebote');
    // 1: Nach Ware ist Standard
    await expect(page.getByRole('radio', { name: 'Nach Ware' })).toBeChecked();
    const karte = page
      .locator('div')
      .filter({ has: page.getByRole('link', { name }) })
      .filter({ has: page.getByRole('button', { name: /^Weitere Märkte/ }) })
      .last();
    // 2: aufklappen
    const weitere = karte.getByRole('button', { name: /^Weitere Märkte \(\d+\)$/ });
    await expect(weitere).toHaveAttribute('aria-expanded', 'false');
    await weitere.click();
    await expect(weitere).toHaveAttribute('aria-expanded', 'true');
    await expect(page).toHaveURL(/\/angebote$/);

    // 3: Preisbereich öffnet die Detailseite
    await karte.getByText(/€/).first().click();
    await expect(page).toHaveURL(new RegExp(`/angebote/merkliste/${ware.id}$`));
    await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Aktuelle Treffer' })).toBeVisible();

    // 4-5: ersten Treffer ausschließen
    const aktionen = page.getByRole('button', { name: /^Aktionen für / }).filter({ visible: true });
    const label = (await aktionen.first().getAttribute('aria-label')) ?? '';
    const titel = label.replace(/^Aktionen für /, '');
    await aktionen.first().click();
    await page.getByRole('menuitem', { name: 'Ausschließen' }).click();
    const abschnitt = page.getByRole('heading', { name: 'Feste und ausgeschlossene Angebote' });
    await expect(abschnitt).toBeVisible();
    await expect(page.getByText('Ausgeschlossen', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aufheben' })).toBeVisible();
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(
      (await treffer(a, ware.id)).filter((t) => t.titel === titel).length,
    );

    // 6: aufheben
    await page.getByRole('button', { name: 'Aufheben' }).click();
    await expect(abschnitt).toBeHidden();
    await expect(page.getByText('Ausgeschlossen', { exact: true })).toBeHidden();
    await expect(
      page.getByRole('button', { name: label }).filter({ visible: true }).first(),
    ).toBeVisible();

    // 7: Zurück
    await page.goBack();
    await expect(page).toHaveURL(/\/angebote$/);

    // 8: Nach Tag, Karten sind nicht klickbar
    await page.getByText('Nach Tag', { exact: true }).click();
    await expect(page).toHaveURL(/\/angebote\?ansicht=tag$/);
    await page.getByText(/€/).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/angebote\?ansicht=tag$/);

    // Desktop: Zeilenklick öffnet die Detailseite, Nach Tag nicht
    const desktop = await alsDesktop(browser, baseURL ?? '');
    try {
      await desktop.page.goto('angebote');
      const zeile = desktop.page.getByRole('row').filter({ hasText: name });
      await expect(zeile).toHaveCount(1);
      await zeile.getByRole('cell').nth(1).click();
      await expect(desktop.page).toHaveURL(new RegExp(`/angebote/merkliste/${ware.id}$`));
      await desktop.page.goto('angebote?ansicht=tag');
      await expect(desktop.page.getByRole('radio', { name: 'Nach Tag' })).toBeChecked();
      await desktop.page.getByText(/€/).filter({ visible: true }).first().click();
      await expect(desktop.page).toHaveURL(/\/angebote\?ansicht=tag$/);
    } finally {
      await desktop.context.close();
    }
  } finally {
    await raeumeWareAuf(a, ware);
  }
});

test('Treffer fest zuordnen, ausschließen, aufheben', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Cola ${suffix()}`;
  let ware: E2eWare | undefined;
  try {
    ware = await legeWareAn(a, name, ['Coca Cola']);
    const alle = await treffer(a, ware.id);
    const titel = [...new Set(alle.map((t) => t.titel))];
    test.skip(titel.length < 2, 'weniger als zwei verschiedene Treffer');
    const [fest, aus] = [titel[0]!, titel[1]!];

    await page.goto(`angebote/merkliste/${ware.id}`);
    const knopf = (t: string) =>
      page
        .getByRole('button', { name: `Aktionen für ${t}`, exact: true })
        .filter({ visible: true })
        .first();
    await expect(knopf(fest)).toBeVisible();

    // 1: fest zuordnen
    await knopf(fest).click();
    await page.getByRole('menuitem', { name: 'Fest zuordnen' }).click();
    await expect(page.getByText('Fest zugeordnet').filter({ visible: true }).first()).toBeVisible();
    const abschnitt = page.getByRole('heading', { name: 'Feste und ausgeschlossene Angebote' });
    await expect(abschnitt).toBeVisible();
    await expect(page.getByText('Fest', { exact: true })).toBeVisible();

    // 2: ausschließen
    await knopf(aus).click();
    await page.getByRole('menuitem', { name: 'Ausschließen' }).click();
    await expect(page.getByText('Ausgeschlossen', { exact: true })).toBeVisible();
    await expect(knopf(aus)).toHaveCount(0);

    // 3: beide aufheben
    const aufheben = page.getByRole('button', { name: 'Aufheben' });
    await expect(aufheben).toHaveCount(2);
    await aufheben.first().click();
    await expect(aufheben).toHaveCount(1);
    await aufheben.first().click();
    await expect(abschnitt).toBeHidden();
    await expect(knopf(aus)).toBeVisible();
  } finally {
    await raeumeWareAuf(a, ware);
  }
});
