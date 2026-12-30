import { expect, test, type Page } from '@playwright/test';
import { api, zugangstoken, type Api } from './helfer/api';
import { bestaetigen, dialog, keinHorizontalScroll, waehle } from './helfer/bedienung';
import { importiereArchivPdf, loescheArchivNachTitel } from './helfer/protokollArchiv';
import { beobachteConsole } from './pruefungen';

/**
 * Protokoll-Suche, Treffer-Vorschau und Archiv-Pflege (Abläufe aus `docs/plans/protokoll-suche.md`).
 * Läuft gegen die E2E-Archivdaten auf dev („E2E Sitzung 12.03.2008“, „E2E Mitgliederversammlung 05.06.2009“).
 * App-Treffer werden generisch geprüft (irgendein abgeschlossenes App-Protokoll mit „Vorstand“), nicht gegen feste Daten.
 */

const SITZUNG = 'E2E Sitzung 12.03.2008';
const MV = 'E2E Mitgliederversammlung 05.06.2009';
const LOESCHTEST = 'E2E Löschtest 31.01.2010';
const INDEX_WARTEN = 60_000;

interface TrefferApi {
  quelle: 'app' | 'archiv';
  id: string;
  titel: string;
  fundstellen: unknown[];
}

const regexEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const suchfeld = (page: Page) => page.getByRole('searchbox', { name: /^Suchbegriff/ });
const karte = (page: Page, titel: string) =>
  page.getByRole('link', { name: new RegExp(regexEscape(titel)) });
/** Trefferkarten mit Badge „Archiv“ (der Text „Archiv“ steht auch im Segment „Quelle“). */
const archivKarten = (page: Page) =>
  page.getByRole('main').getByRole('link').filter({ hasText: 'Archiv' });
/** Zähler „k / n“ im Kopf der Vorschau: 0 = Treffer im Protokoll-Verlauf, 1 = Stelle im Protokoll. */
const zaehler = (page: Page, nr: 0 | 1) =>
  dialog(page)
    .getByText(/^\d+ \/ \d+$/)
    .nth(nr);

/** Tippt in das Suchfeld und wartet, bis die Suche (Entprellen, URL, Anfrage) durch ist. */
async function suche(page: Page, q: string): Promise<void> {
  await suchfeld(page).fill(q);
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(q.trim());
  await expect(page.getByLabel('Es wird gesucht')).toBeHidden();
}

const markierungen = (page: Page, name: 'protokoll-treffer' | 'protokoll-treffer-aktiv') =>
  page.evaluate((n) => CSS.highlights.get(n)?.size ?? 0, name);

async function erwarteMarkierung(
  page: Page,
  name: 'protokoll-treffer' | 'protokoll-treffer-aktiv',
): Promise<void> {
  await expect.poll(() => markierungen(page, name), { timeout: 20_000 }).toBeGreaterThan(0);
}

/** Suche auf die Jahre der E2E-Archivdaten begrenzen (dev hat viele echte Archiv-PDFs, Seiten à 20 Treffer). */
const JAHRE_E2E = 'von=2008&bis=2009';

/** App-Treffer zu „vorstand“ (irgendeiner), `undefined` wenn dev keinen hat. */
async function appTreffer(a: Api): Promise<TrefferApi | undefined> {
  const { treffer } = await a.get<{ treffer: TrefferApi[] }>('/api/protokolle/suche', {
    q: 'vorstand',
    quelle: 'app',
  });
  return treffer[0];
}

/** Ist „E2E Löschtest“ über die Suche nach „irgendein“ auffindbar (API, ohne Oberfläche)? */
async function imIndex(a: Api, q: string, titel: string, jahr: string): Promise<boolean> {
  const { treffer } = await a.get<{ treffer: TrefferApi[] }>('/api/protokolle/suche', {
    q,
    von: jahr,
    bis: jahr,
  });
  return treffer.some((t) => t.titel === titel);
}

async function archivId(a: Api, titel: string): Promise<string> {
  const liste = await a.get<{ archiv: { id: string; titel: string }[] }>('/api/protokolle');
  const e = liste.archiv.find((x) => x.titel === titel);
  if (!e) throw new Error(`Archiv-Eintrag „${titel}“ fehlt auf dev (E2E-Testdaten)`);
  return e.id;
}

test('Protokoll-Suche', async ({ page, request }) => {
  const konsole = beobachteConsole(page);
  const sucheAnfragen: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.endsWith('/api/protokolle/suche')) sucheAnfragen.push(r.url());
  });
  const hatApp = !!(await appTreffer(api(request)));

  // 1-2: Liste mit Link „Suchen“, Jahresgruppen, Archiv-Badge
  await page.goto('protokolle');
  await expect(page.getByRole('link', { name: 'Suchen' })).toBeVisible();
  for (const jahr of ['2009', '2008']) {
    await expect(page.getByRole('heading', { name: jahr, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: new RegExp(regexEscape(SITZUNG)) })).toContainText(
    'Archiv',
  );

  // 3-5: Suche „vorstand“
  await page.getByRole('link', { name: 'Suchen' }).click();
  await expect(page).toHaveURL(/\/protokolle\/suche/);
  // Auf 2008-2009 eingegrenzt: dev hat viele echte Archiv-PDFs, die E2E-Sitzung läge sonst hinter der ersten Seite.
  await page.goto(`protokolle/suche?${JAHRE_E2E}`);
  await suche(page, 'vorstand');
  const sitzung = karte(page, SITZUNG);
  await expect(sitzung).toBeVisible();
  await expect(sitzung).toContainText('Archiv');
  await expect(sitzung).toContainText('Seite 1');
  await expect(sitzung).toContainText('Erste Seite Sitzung Vorstand');
  await expect(sitzung.locator('mark', { hasText: 'Vorstand' }).first()).toBeVisible();

  // 6: Wortanfang und Tippfehler
  await suche(page, 'Vorsta');
  await expect(sitzung).toBeVisible();
  await suche(page, 'Vorstnad');
  await expect(sitzung).toBeVisible();

  // 7: Phrase
  await suche(page, '"zweite seite"');
  await expect(sitzung).toBeVisible();
  await expect(sitzung).toContainText('Seite 2');

  // 8: Hilfe-Popover
  await page.getByRole('button', { name: 'Erklärung zu Suchbegriff' }).click();
  const hilfe = page.getByText(/Anführungszeichen/).first();
  await expect(hilfe).toBeVisible();
  await expect(page.getByText(/Tippfehler/).first()).toBeVisible();
  const box = await hilfe.boundingBox();
  const breite = page.viewportSize()!.width;
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(breite);
  await expect(page.getByText('Zur Liste')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // 9-10: Filter (Jahre), hier von Grund auf ohne Vorgabe
  await page.goto('protokolle/suche?q=vorstand');
  await expect(page.getByLabel('Es wird gesucht')).toBeHidden();
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.getByRole('combobox', { name: 'Von (Jahr)', exact: true }).click();
  // The years come from the protocol list (own request); `allTextContents` does not wait for the options.
  for (const jahr of ['2008', '2009']) {
    await expect(page.getByRole('option', { name: jahr, exact: true })).toBeVisible();
  }
  const jahre = (await page.getByRole('option').allTextContents()).map(Number).filter(Boolean);
  expect(jahre).toContain(2008);
  expect(jahre).toContain(2009);
  await page.getByRole('option', { name: String(Math.max(...jahre)), exact: true }).click();
  await waehle(page, 'Bis (Jahr)', '2008');
  await expect(page.getByRole('combobox', { name: 'Von (Jahr)', exact: true })).toHaveValue('2008');
  await expect(page).toHaveURL(/von=2008&bis=2008/);
  await expect(sitzung).toBeVisible();
  await expect(page.getByRole('button', { name: /^Filter/ })).toContainText('2');
  await expect(archivKarten(page)).toHaveCount(1);
  // Zurücksetzen (über die URL, `q` bleibt)
  await page.goto('protokolle/suche?q=vorstand');
  await expect(page.getByLabel('Es wird gesucht')).toBeHidden();

  // 11-12: Quelle
  await page.getByRole('button', { name: /^Filter/ }).click();
  await page.getByRole('radiogroup').getByText('App', { exact: true }).click();
  await expect(page).toHaveURL(/quelle=app/);
  await expect(page.getByLabel('Es wird gesucht')).toBeHidden();
  await expect(archivKarten(page)).toHaveCount(0);
  if (hatApp)
    await expect(
      page.getByRole('main').getByRole('link').filter({ hasText: ' · ' }).first(),
    ).toBeVisible();
  else test.info().annotations.push({ type: 'Hinweis', description: 'Kein App-Treffer auf dev' });
  await page.getByRole('radiogroup').getByText('Alle', { exact: true }).click();
  await expect(page).not.toHaveURL(/quelle=/);
  await expect(page.getByRole('combobox', { name: 'Art' })).toHaveCount(0);
  await page.goto(`protokolle/suche?q=vorstand&${JAHRE_E2E}`);
  await expect(sitzung).toBeVisible();

  // 13: zu kurz
  sucheAnfragen.length = 0;
  await suchfeld(page).fill('ab');
  await expect(page.getByText('Bitte gib mindestens 3 Zeichen ein.')).toBeVisible();
  await page.waitForTimeout(800); // Entprellzeit der Suche (400 ms) verstreichen lassen: es darf keine Anfrage kommen
  expect(sucheAnfragen).toEqual([]);

  // 14: Wortteil mit Sternchen
  await suche(page, '*stand');
  await expect(sitzung).toBeVisible();
  await expect(sitzung.locator('mark', { hasText: /^stand$/ }).first()).toBeVisible();
  await expect(sitzung.locator('mark', { hasText: /^Vorstand$/ })).toHaveCount(0);
  await suche(page, 'stand');
  await expect(sitzung).toBeHidden();

  // 15: Phrase mit Wortteil
  await suche(page, '"sitzung *stand"');
  await expect(sitzung).toBeVisible();
  await expect(sitzung).toContainText('Sitzung Vorstand');
  await expect(sitzung.locator('mark').first()).toBeVisible();
  await suche(page, '"seite *stand"');
  await expect(sitzung).toBeHidden();

  // 16: Tippfehler
  await suche(page, 'Vorstnad');
  await expect(sitzung.locator('mark', { hasText: 'Vorstand' }).first()).toBeVisible();

  // 17: Sortierung nach Datum (nur sichtbar bei mehr als einem Treffer): erste Karte = erster Treffer der API
  if (hatApp) {
    const a = api(request);
    const erster = async (sortierung: 'neu' | 'alt') =>
      (
        await a.get<{ treffer: TrefferApi[] }>('/api/protokolle/suche', {
          q: 'vorstand',
          sortierung,
        })
      ).treffer[0]!.titel;
    const [neuTitel, altTitel] = [await erster('neu'), await erster('alt')];
    await page.goto('protokolle/suche?q=vorstand');
    const sortierung = page.getByRole('radiogroup', { name: 'Sortierung' });
    const links = page.getByRole('main').getByRole('link').filter({ hasText: ' · ' });
    await expect(sortierung).toBeVisible();
    await expect(links.first()).toContainText(neuTitel);
    await sortierung.getByText('Älteste zuerst', { exact: true }).click();
    await expect(page).toHaveURL(/sortierung=alt/);
    await expect(links.first()).toContainText(altTitel);
    await sortierung.getByText('Neueste zuerst', { exact: true }).click();
    await expect(page).not.toHaveURL(/sortierung=/);
    await expect(links.first()).toContainText(neuTitel);
  }

  // 18: mehr als 20 Treffer: Zähler, „Weitere Treffer laden“
  {
    const a = api(request);
    const { gesamt } = await a.get<{ gesamt: number }>('/api/protokolle/suche', { q: 'vorstand' });
    await page.goto('protokolle/suche?q=vorstand');
    const links = page.getByRole('main').getByRole('link').filter({ hasText: ' · ' });
    if (gesamt > 20) {
      await expect(page.getByText(`20 von ${gesamt} Protokollen`)).toBeVisible();
      await expect(links).toHaveCount(20);
      const mehr = page.getByRole('button', { name: 'Weitere Treffer laden' });
      await mehr.scrollIntoViewIfNeeded();
      await mehr.click();
      const erwartet = Math.min(40, gesamt);
      await expect(links).toHaveCount(erwartet);
      await expect(
        page.getByText(
          erwartet < gesamt ? `${erwartet} von ${gesamt} Protokollen` : `${gesamt} Protokolle`,
        ),
      ).toBeVisible();
    } else {
      test.info().annotations.push({
        type: 'Hinweis',
        description: '18 übersprungen: höchstens 20 Treffer auf dev',
      });
    }
  }

  // Schrift ≥ 16px, kein horizontales Scrollen, keine Konsolenfehler
  const schrift = await suchfeld(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(schrift).toBeGreaterThanOrEqual(16);
  await keinHorizontalScroll(page);
  expect(konsole()).toEqual([]);
});

test('Protokoll-Suche mit Treffer-Vorschau', async ({ page, request }) => {
  const konsole = beobachteConsole(page);
  const a = api(request);
  const sucheAnfragen: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.endsWith('/api/protokolle/suche')) sucheAnfragen.push(r.url());
  });
  const app = await appTreffer(a);
  const sitzungsId = await archivId(a, SITZUNG);
  const sitzung = karte(page, SITZUNG);
  const kopf = dialog(page);

  // 1-3: Karte öffnen (auf 2008-2009 eingegrenzt, siehe JAHRE_E2E)
  await page.goto(`protokolle/suche?${JAHRE_E2E}`);
  await suche(page, 'vorstand');
  await sitzung.getByText(SITZUNG, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`offen=archiv(%3A|:)${sitzungsId}`));
  await expect(kopf).toBeVisible();
  await expect(kopf.getByText(SITZUNG, { exact: true })).toBeVisible();
  await expect(kopf.getByRole('button', { name: 'Vorschau schließen' })).toBeVisible();
  await expect(kopf.getByRole('link', { name: 'Protokoll öffnen' })).toBeVisible();
  await expect(zaehler(page, 0)).toBeVisible();
  await expect(kopf.getByText('Seite 1', { exact: true })).toBeVisible();
  await erwarteMarkierung(page, 'protokoll-treffer');
  const [nr, gesamt] = ((await zaehler(page, 0).textContent()) ?? '').split(' / ').map(Number) as [
    number,
    number,
  ];

  // 4: nächster/vorheriger Treffer (läuft um)
  if (gesamt >= 2) {
    await kopf.getByRole('button', { name: 'Nächster Treffer' }).click();
    await expect(zaehler(page, 0)).toHaveText(`${(nr % gesamt) + 1} / ${gesamt}`);
    await expect(page).not.toHaveURL(new RegExp(`offen=archiv(%3A|:)${sitzungsId}`));
    if (new URL(page.url()).searchParams.get('offen')?.startsWith('app:')) {
      await erwarteMarkierung(page, 'protokoll-treffer');
      await expect(kopf.getByText(/ · /).first()).toBeVisible();
    }
    await kopf.getByRole('button', { name: 'Vorheriger Treffer' }).click();
    await expect(zaehler(page, 0)).toHaveText(`${nr} / ${gesamt}`);
  } else {
    test.info().annotations.push({ type: 'Hinweis', description: 'Nur ein Treffer auf dev' });
  }

  // 5: schließen
  await kopf.getByRole('button', { name: 'Vorschau schließen' }).click();
  await expect(kopf).toBeHidden();
  expect(new URL(page.url()).searchParams.get('offen')).toBeNull();
  await expect(sitzung).toBeVisible();

  // 6-7: einzelne Fundstelle, Browser-Zurück ohne neue Suchanfrage
  await sitzung.getByText('Erste Seite Sitzung').click();
  await expect(kopf).toBeVisible();
  expect(new URL(page.url()).searchParams.get('offen')).toBe(`archiv:${sitzungsId}`);
  await erwarteMarkierung(page, 'protokoll-treffer');
  sucheAnfragen.length = 0;
  await page.goBack();
  await expect(kopf).toBeHidden();
  expect(sucheAnfragen).toEqual([]);

  // 8: „seite“ -> 2 Stellen auf 2 Seiten
  await suche(page, 'seite');
  await sitzung.getByText(SITZUNG, { exact: true }).click();
  await expect(kopf.locator('canvas')).toHaveCount(2, { timeout: 20_000 });
  // Startstelle hängt von der Trefferreihenfolge ab (1 oder 2), die Fundstellen-Zeile folgt ihr.
  const start = Number(((await zaehler(page, 1).textContent()) ?? '').split(' / ')[0]);
  const andere = start === 1 ? 2 : 1;
  await expect(zaehler(page, 1)).toHaveText(`${start} / 2`);
  await erwarteMarkierung(page, 'protokoll-treffer-aktiv');
  await expect(kopf.getByText(`Seite ${start}`, { exact: true })).toBeVisible();
  await kopf.getByRole('button', { name: 'Nächste Stelle' }).click();
  await expect(zaehler(page, 1)).toHaveText(`${andere} / 2`);
  await expect(kopf.getByText(`Seite ${andere}`, { exact: true })).toBeVisible();
  await erwarteMarkierung(page, 'protokoll-treffer-aktiv');
  await kopf.getByRole('button', { name: 'Nächste Stelle' }).click(); // läuft um
  await expect(zaehler(page, 1)).toHaveText(`${start} / 2`);
  await expect(kopf.getByText(`Seite ${start}`, { exact: true })).toBeVisible();
  await kopf.getByRole('button', { name: 'Vorherige Stelle' }).click(); // läuft um
  await expect(zaehler(page, 1)).toHaveText(`${andere} / 2`);
  await expect(kopf.getByText(`Seite ${andere}`, { exact: true })).toBeVisible();
  await kopf.getByRole('button', { name: 'Vorschau schließen' }).click();

  // 8a: App-Treffer, zweite Fundstelle, alle Stellen durchlaufen
  if (app) {
    // Nur Quelle „App“: der App-Treffer liegt außerhalb von 2008-2009.
    await page.goto('protokolle/suche?q=vorstand&quelle=app');
    await expect(page.getByLabel('Es wird gesucht')).toBeHidden();
    const appKarte = page
      .getByRole('main')
      .getByRole('link')
      .filter({ hasText: app.titel })
      .filter({ hasNotText: 'Archiv' })
      .first();
    const anzahl = await appKarte.locator('[data-fundstelle]').count();
    await appKarte.locator(`[data-fundstelle="${anzahl > 1 ? 1 : 0}"]`).click();
    await expect(kopf).toBeVisible();
    await erwarteMarkierung(page, 'protokoll-treffer-aktiv');
    await expect(kopf.getByText(/ · /).first()).toBeVisible();
    const [, n] = ((await zaehler(page, 1).textContent()) ?? '').split(' / ').map(Number) as [
      number,
      number,
    ];
    for (let i = 0; i < Math.min(n - 1, 30); i++) {
      const vorher = await zaehler(page, 1).textContent();
      await kopf.getByRole('button', { name: 'Nächste Stelle' }).click();
      await expect(zaehler(page, 1)).not.toHaveText(vorher!);
      await erwarteMarkierung(page, 'protokoll-treffer-aktiv');
    }
    await kopf.getByRole('button', { name: 'Vorschau schließen' }).click();
  } else {
    test.info().annotations.push({
      type: 'Hinweis',
      description: '8a übersprungen: kein App-Treffer auf dev',
    });
  }

  // 8b: genau eine Stelle
  await page.goto(`protokolle/suche?${JAHRE_E2E}`);
  await suche(page, 'gedruckt');
  await karte(page, MV).getByText(MV, { exact: true }).click();
  await expect(zaehler(page, 1)).toHaveText('1 / 1');
  await expect(kopf.getByRole('button', { name: 'Vorherige Stelle' })).toBeDisabled();
  await expect(kopf.getByRole('button', { name: 'Nächste Stelle' })).toBeDisabled();
  await kopf.getByRole('button', { name: 'Vorschau schließen' }).click();

  // 9: Direktlink mit offen und f
  await page.goto(`protokolle/suche?q=vorstand&${JAHRE_E2E}&offen=archiv:${sitzungsId}&f=0`);
  await expect(kopf).toBeVisible();
  await kopf.getByRole('button', { name: 'Vorschau schließen' }).click();
  await expect(kopf).toBeHidden();
  await expect(sitzung).toBeVisible();
  const nachSchliessen = new URL(page.url());
  expect(nachSchliessen.searchParams.get('q')).toBe('vorstand');
  expect(nachSchliessen.searchParams.get('offen')).toBeNull();

  // 10: Protokoll öffnen
  await sitzung.getByText(SITZUNG, { exact: true }).click();
  await kopf.getByRole('link', { name: 'Protokoll öffnen' }).click();
  await expect(page).toHaveURL(new RegExp(`/protokolle/archiv/${sitzungsId}\\?seite=`));

  await keinHorizontalScroll(page);
  expect(konsole()).toEqual([]);
});

test('Archiv-Metadaten ändern', async ({ page, request }) => {
  const a = api(request);
  const id = await archivId(a, MV);
  const geaendert = 'E2E MV geändert';
  try {
    // 1-2
    await page.goto('protokolle');
    await karte(page, MV).click();
    await expect(page).toHaveURL(new RegExp(`/protokolle/archiv/${id}`));
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Protokolle', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: MV })).toBeVisible();
    await expect(page.getByText('Fr, 05.06.2009 · Mitgliederversammlung')).toBeVisible();
    await expect(page.getByText('Datei: Protokoll MV.pdf')).toBeVisible();
    for (const name of ['PDF öffnen', 'Herunterladen']) {
      await expect(page.getByRole('link', { name })).toHaveAttribute('href', /.+/);
    }
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20_000 });

    // 3-7
    await page.getByRole('button', { name: 'Weitere Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
    const dlg = dialog(page, 'Archiv-Protokoll bearbeiten');
    await expect(dlg).toBeVisible();
    await dlg.getByLabel('Titel').fill(geaendert);
    await dlg.getByLabel('Datum').fill('2009-06-06');
    await waehle(page, 'Art', 'Sitzung');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByRole('heading', { name: geaendert })).toBeVisible();
    await expect(page.getByText('Sa, 06.06.2009 · Sitzung')).toBeVisible();

    // 8
    await page.goto('protokolle');
    const eintrag = karte(page, geaendert);
    await expect(eintrag).toContainText('Sa, 06.06.2009');
    await expect(eintrag).toContainText('Archiv');
    await expect(page.getByRole('heading', { name: '2009', exact: true })).toBeVisible();

    // 9: Suchindex wird asynchron aktualisiert
    await expect
      .poll(() => imIndex(a, 'Gedruckt', geaendert, '2009'), {
        timeout: INDEX_WARTEN,
        intervals: [2_000, 3_000, 5_000],
      })
      .toBe(true);
    await page.goto('protokolle/suche?q=Gedruckt&von=2009&bis=2009');
    const treffer = karte(page, geaendert);
    await expect(treffer).toContainText('Sa, 06.06.2009 · Sitzung');
    await expect(treffer).toContainText('Seite 1');
    await expect(treffer).toContainText('Gedruckt');

    // 10: zurücksetzen über die Oberfläche
    await page.goto(`protokolle/archiv/${id}`);
    await page.getByRole('button', { name: 'Weitere Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
    await dlg.getByLabel('Titel').fill(MV);
    await dlg.getByLabel('Datum').fill('2009-06-05');
    await waehle(page, 'Art', 'Mitgliederversammlung');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByRole('heading', { name: MV })).toBeVisible();
    await expect(page.getByText('Fr, 05.06.2009 · Mitgliederversammlung')).toBeVisible();
  } finally {
    // Aufräumen auch bei Fehlern (der Eintrag ist ein dauerhaftes E2E-Testdatum).
    await request.put(`/api/protokolle/archiv/${id}`, {
      headers: { authorization: `Bearer ${zugangstoken()}` },
      data: { titel: MV, datum: '2009-06-05', art: 'mitgliederversammlung' },
    });
  }
});

test('Archiv löschen', async ({ page, request }) => {
  test.setTimeout(240_000);
  const a = api(request);
  const konsole = beobachteConsole(page);
  try {
    // Vorbedingung: eigenes PDF per Import-Skript (Reste früherer Läufe vorher entfernen)
    await loescheArchivNachTitel(a, LOESCHTEST);
    importiereArchivPdf({
      titel: LOESCHTEST,
      datum: '2010-01-31',
      text: 'Nur Text ohne irgendein Datum',
    });
    const id = await archivId(a, LOESCHTEST);

    // 1-2: per Suche auffindbar (Index wird beim Import neu gebaut)
    await expect
      .poll(() => imIndex(a, 'irgendein', LOESCHTEST, '2010'), {
        timeout: INDEX_WARTEN,
        intervals: [2_000, 3_000, 5_000],
      })
      .toBe(true);
    await page.goto('protokolle/suche?q=irgendein&von=2010&bis=2010');
    await expect(karte(page, LOESCHTEST)).toContainText('Archiv');

    // 3-6: Liste, Eintrag öffnen, Löschen abbrechen
    await page.goto('protokolle');
    await karte(page, LOESCHTEST).click();
    await expect(page).toHaveURL(new RegExp(`/protokolle/archiv/${id}`));
    await page.getByRole('button', { name: 'Weitere Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
    const dlg = dialog(page, 'Archiv-Protokoll löschen');
    await expect(dlg).toBeVisible();
    await expect(dlg.getByText('Das PDF wird endgültig gelöscht.')).toBeVisible();
    await dlg.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dlg).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/protokolle/archiv/${id}`));
    await expect(page.getByRole('heading', { name: LOESCHTEST })).toBeVisible();
    await keinHorizontalScroll(page);

    // 7-8: löschen
    await page.getByRole('button', { name: 'Weitere Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
    await bestaetigen(page, 'Archiv-Protokoll löschen', 'Löschen');
    await expect(page).toHaveURL(/\/protokolle$/);
    await expect(page.getByRole('heading', { name: 'Protokolle', exact: true })).toBeVisible();
    await expect(karte(page, LOESCHTEST)).toHaveCount(0);

    // 9-10: Direktaufruf -> Fehlermeldung statt weißem Bildschirm
    await page.goto(`protokolle/archiv/${id}`);
    await expect(page.getByText('Das Protokoll konnte nicht geladen werden.')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: 'Protokolle', exact: true }),
    ).toBeVisible();

    // 11-12: Index wird asynchron neu gebaut, danach kein Treffer mehr
    await expect
      .poll(() => imIndex(a, 'irgendein', LOESCHTEST, '2010'), {
        timeout: INDEX_WARTEN,
        intervals: [2_000, 3_000, 5_000],
      })
      .toBe(false);
    await page.goto('protokolle/suche?q=irgendein&von=2010&bis=2010');
    await expect(page.getByLabel('Es wird gesucht')).toBeHidden();

    expect(konsole().filter((m) => !m.includes('404'))).toEqual([]);
  } finally {
    await loescheArchivNachTitel(a, LOESCHTEST);
  }
});
