import { expect, test, type Browser, type Page } from '@playwright/test';
import { alsDesktop, waehle } from './helfer/bedienung';

/**
 * Listen „Beschlüsse“ und „Wahlen“ (Abläufe aus `docs/plans/beschluesse-wahlen-pruefablaeufe.md`).
 * Rein lesend und datenunabhängig: Es wird der erste Eintrag der Liste auf dev genommen (keine festen Texte, keine
 * Daten angelegt, da abgeschlossene Protokolle sich nicht löschen lassen). Ist die Liste leer, wird übersprungen.
 */

type Art = 'beschluesse' | 'wahlen';

interface Liste {
  pfad: string;
  suchfeld: string;
  drawer: string;
  /** Sortierspalte, die es nur hier gibt (Telefon: Select-Option, Desktop: Spaltenkopf). */
  zweiteSpalte: { sort: string; label: string; kopf: string };
}

const LISTEN: Record<Art, Liste> = {
  beschluesse: {
    pfad: 'beschluesse',
    suchfeld: 'Beschlüsse durchsuchen',
    drawer: 'Beschluss',
    zweiteSpalte: { sort: 'beschluss', label: 'Beschluss', kopf: 'Nach Beschluss sortieren' },
  },
  wahlen: {
    pfad: 'wahlen',
    suchfeld: 'Wahlen durchsuchen',
    drawer: 'Wahl',
    zweiteSpalte: { sort: 'posten', label: 'Posten', kopf: 'Nach Posten sortieren' },
  },
};

/** Einträge: Tabellenzeilen mit Zellen (Desktop) bzw. anklickbare Karten (`role="button"`) mit Datum (Telefon). */
const eintraege = (page: Page, _art: Art, desktop: boolean) =>
  desktop
    ? page
        .getByRole('main')
        .getByRole('row')
        .filter({ has: page.getByRole('cell') })
    : page
        .getByRole('main')
        .getByRole('button')
        .filter({ hasText: /\d{2}\.\d{2}\.\d{4}/ });

/** Datumswerte (TT.MM.JJJJ) der Einträge in Anzeigereihenfolge, als JJJJMMTT. */
async function datumsReihe(page: Page, art: Art, desktop: boolean): Promise<number[]> {
  const texte = await eintraege(page, art, desktop).allInnerTexts();
  return texte.map((t) => {
    const m = /(\d{2})\.(\d{2})\.(\d{4})/.exec(t);
    if (!m) throw new Error(`Kein Datum in „${t}“`);
    return Number(`${m[3]}${m[2]}${m[1]}`);
  });
}

const queryParam = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);

/** Wartet auf die geladene Liste; überspringt den Test bei leerer Liste. */
async function listeOeffnen(page: Page, art: Art, desktop: boolean): Promise<void> {
  await page.goto(LISTEN[art].pfad);
  const eintrag = eintraege(page, art, desktop).first();
  await expect(eintrag.or(page.getByText(/^Keine (Beschlüsse|Wahlen) gefunden\.$/))).toBeVisible();
  test.skip((await eintrag.count()) === 0, `Liste „${art}“ ist auf dev leer`);
}

/** Suchbegriff aus dem Text des ersten Eintrags: erstes Wort mit mindestens 5 Buchstaben, sonst das längste. */
async function suchbegriff(page: Page, art: Art, desktop: boolean): Promise<string> {
  const text = await eintraege(page, art, desktop).first().innerText();
  const woerter = (text.replace(/\d{2}\.\d{2}\.\d{4}/g, '').match(/\p{L}{3,}/gu) ?? []).sort(
    (a, b) => b.length - a.length,
  );
  const wort = woerter.find((w) => w.length >= 5) ?? woerter[0];
  test.skip(!wort, 'Kein Suchwort im ersten Eintrag');
  return wort!.toLowerCase();
}

async function ablauf(page: Page, art: Art, desktop: boolean): Promise<void> {
  const liste = LISTEN[art];
  await listeOeffnen(page, art, desktop);
  const alle = await eintraege(page, art, desktop).count();
  const begriff = await suchbegriff(page, art, desktop);

  // Suche
  await page
    .getByRole('searchbox', { name: liste.suchfeld })
    .or(page.getByLabel(liste.suchfeld))
    .first()
    .fill(begriff);
  await expect.poll(() => queryParam(page, 'q')).toBe(begriff);
  await expect(eintraege(page, art, desktop).first()).toBeVisible();
  expect(await eintraege(page, art, desktop).count()).toBeLessThanOrEqual(alle);
  expect(queryParam(page, 'sort'), 'Standardsortierung steht nicht in der URL').toBeNull();

  // Sortierung aufsteigend nach Datum
  if (desktop) await page.getByRole('button', { name: 'Nach Datum sortieren' }).click();
  else await waehle(page, 'Richtung', 'Aufsteigend');
  await expect.poll(() => queryParam(page, 'richtung')).toBe('auf');
  await expect
    .poll(async () => {
      const reihe = await datumsReihe(page, art, desktop);
      return reihe.every((d, i) => i === 0 || reihe[i - 1]! <= d);
    })
    .toBe(true);

  // Zweite Spalte
  if (desktop) {
    await page.getByRole('button', { name: liste.zweiteSpalte.kopf }).click();
  } else {
    await waehle(page, 'Sortieren nach', liste.zweiteSpalte.label);
  }
  await expect.poll(() => queryParam(page, 'sort')).toBe(liste.zweiteSpalte.sort);
  // Zurück auf Datum aufsteigend für die Reihenfolge-unabhängigen Schritte
  await eintraege(page, art, desktop).first().click();

  // Baustein-Drawer
  const drawer = page.getByRole('dialog', { name: liste.drawer });
  await expect(drawer).toBeVisible();
  await expect.poll(() => queryParam(page, 'baustein')).toMatch(/^[^:]+:[^:]+$/);
  const bausteinId = queryParam(page, 'baustein')!.split(':')[1]!;
  await expect(drawer.getByText(/^.+ · \d{2}\.\d{2}\.\d{4}$/)).toBeVisible();
  const oeffnen = drawer.getByRole('button', { name: 'Protokoll öffnen' });
  const neuerTab = drawer.getByRole('link', { name: 'In neuem Tab' });
  await expect(oeffnen).toBeVisible();
  await expect(neuerTab).toBeVisible();
  await expect(neuerTab).toHaveAttribute('target', '_blank');
  await expect(neuerTab).toHaveAttribute('href', /\/app\/protokolle\/[^/?]+\?stelle=/);
  expect(await neuerTab.getAttribute('href')).toContain(`stelle=${encodeURIComponent(bausteinId)}`);
  const urlVorher = page.url();

  // Protokoll öffnen: zweiter Drawer, zum Baustein gescrollt
  await oeffnen.click();
  await expect(page.getByRole('dialog')).toHaveCount(2);
  // Ausnahme von der Selektor-Regel (docs/e2e.md, „Grenzen“): Das Scrollziel ist ein leerer Anker (`data-id`) im Dokument.
  const dokument = page.locator('[data-testid="protokoll-dokument"]').last();
  await expect(dokument).toBeVisible();
  await expect(dokument.locator(`[data-id="${bausteinId}"]`).first()).toBeInViewport();
  expect(page.url()).toBe(urlVorher);

  if (desktop) {
    // X schließt nur den oberen Drawer, Zurück den Baustein-Drawer.
    await page.getByRole('button', { name: 'Schließen' }).last().click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(drawer).toBeVisible();
    await page.goBack();
  } else {
    // Escape schließt zuerst nur den oberen, dann den Baustein-Drawer.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(drawer).toBeVisible();
    expect(queryParam(page, 'baustein')).not.toBeNull();
    await page.keyboard.press('Escape');
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => queryParam(page, 'baustein')).toBeNull();
}

async function fehlerfall(page: Page, art: Art): Promise<void> {
  await page.goto(`${LISTEN[art].pfad}?baustein=x:y`);
  const drawer = page.getByRole('dialog', { name: LISTEN[art].drawer });
  await expect(drawer.getByText('Das Protokoll konnte nicht geladen werden.')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Protokoll öffnen' })).toHaveCount(0);
  await expect(drawer.getByRole('link', { name: 'In neuem Tab' })).toHaveCount(0);
}

async function desktopSeite(browser: Browser, baseURL: string) {
  return alsDesktop(browser, baseURL);
}

for (const art of ['beschluesse', 'wahlen'] as const) {
  const name =
    art === 'beschluesse'
      ? 'Beschlüsse durchsuchen, sortieren und im Drawer öffnen'
      : 'Wahlen-Liste ansehen und Wahl im Drawer öffnen';

  test.describe(name, () => {
    test(`${name} (Telefon)`, async ({ page }) => {
      await ablauf(page, art, false);
    });

    test(`${name} (Desktop)`, async ({ browser, baseURL }) => {
      const { context, page } = await desktopSeite(browser, baseURL!);
      try {
        await ablauf(page, art, true);
      } finally {
        await context.close();
      }
    });

    test(`${name}: unbekannter Baustein`, async ({ page }) => {
      await fehlerfall(page, art);
    });
  });
}
