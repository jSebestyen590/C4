import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  api,
  legeSitzungAn,
  legeThemaAn,
  raeumeSitzungAuf,
  raeumeThemenAuf,
  suffix,
} from './helfer/api';
import {
  alsDesktop,
  bestaetigen,
  dialog,
  keinHorizontalScroll,
  meldungenSchliessen,
  schreibeNotiz,
} from './helfer/bedienung';
import { beobachteConsole } from './pruefungen';

function idAusUrl(page: Page, bereich: 'themen' | 'protokolle'): string {
  const m = new RegExp(`/${bereich}/([^/]+)`).exec(new URL(page.url()).pathname);
  if (!m || m[1] === 'neu') throw new Error(`Keine ${bereich}-ID in ${page.url()}`);
  return m[1]!;
}

/** Aktionen-Menü (Dreipunkt-Button) öffnen und den Eintrag wählen. */
async function menueAktion(page: Page, label: string, eintrag: string): Promise<void> {
  await page.getByRole('button', { name: label }).first().click();
  await page.getByRole('menuitem', { name: eintrag }).click();
}

test('Thema einreichen, bearbeiten, kommentieren, schließen, öffnen, löschen', async ({
  page,
  request,
}) => {
  const titel = `E2E Thema Flow 1 ${suffix()}`;
  const geaendert = `${titel} geändert`;
  const konsole = beobachteConsole(page);
  let id: string | undefined;
  try {
    // 1: Tab „Offen“ ist aktiv.
    await page.goto('themen');
    await expect(page.getByRole('heading', { name: 'Themen', exact: true })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Offen' })).toBeChecked();
    await meldungenSchliessen(page);

    // 2-5: einreichen
    await page.getByRole('button', { name: 'Thema einreichen' }).click();
    await expect(page).toHaveURL(/\/themen\/neu$/);
    await page.getByLabel('Titel').fill(titel);
    await page.getByLabel('Beschreibung').fill('Zeile eins\nZeile zwei');
    await page.getByRole('button', { name: 'Thema einreichen' }).click();
    await expect(page.getByRole('heading', { name: titel })).toBeVisible();
    id = idAusUrl(page, 'themen');
    await expect(page.getByText('Offen', { exact: true })).toBeVisible();
    await expect(page.getByText(/^Eingereicht von Testuser2 am /)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Testuser2' })).toHaveCount(0);
    await expect(page.getByText(/Zeile eins\s*Zeile zwei/)).toBeVisible();
    for (const name of ['Bearbeiten', 'Abschließen', 'Löschen']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(page.getByText('Noch in keinem Protokoll besprochen.')).toBeVisible();
    await expect(page.getByText('Noch keine Kommentare.')).toBeVisible();
    await keinHorizontalScroll(page);

    // 6-8: bearbeiten
    await page.getByRole('button', { name: 'Bearbeiten' }).click();
    await expect(page).toHaveURL(/\/themen\/[^/]+\/bearbeiten$/);
    await expect(page.getByLabel('Titel')).toHaveValue(titel);
    await page.getByLabel('Titel').fill(geaendert);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page).toHaveURL(new RegExp(`/themen/${id}$`));
    await expect(page.getByRole('heading', { name: geaendert })).toBeVisible();

    // 9-10: kommentieren
    await page.getByLabel('Kommentar schreiben').fill('E2E Kommentar');
    await page.getByRole('button', { name: 'Kommentieren' }).click();
    await expect(page.getByText('E2E Kommentar', { exact: true })).toBeVisible();
    await expect(page.getByText(/Testuser2 · /)).toBeVisible();
    await expect(page.getByLabel('Kommentar schreiben')).toHaveValue('');

    // 11-12: Kommentar bearbeiten
    await menueAktion(page, 'Aktionen für den Kommentar', 'Bearbeiten');
    await page.getByLabel('Kommentar', { exact: true }).fill('E2E Kommentar neu');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('E2E Kommentar neu', { exact: true })).toBeVisible();
    await expect(page.getByText(/bearbeitet/)).toBeVisible();

    // 13: Kommentar löschen
    await menueAktion(page, 'Aktionen für den Kommentar', 'Löschen');
    await bestaetigen(page, 'Kommentar löschen', 'Löschen');
    await expect(page.getByText('Noch keine Kommentare.')).toBeVisible();

    // 14: schließen
    await page.getByRole('button', { name: 'Abschließen', exact: true }).click();
    await expect(page.getByText('Abgeschlossen', { exact: true })).toBeVisible();
    await expect(
      page.getByText(/außerhalb eines Protokolls abgeschlossen von Testuser2 am /),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Wieder öffnen' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abschließen', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0);

    // 15: Tab „Abgeschlossen“, Karte ist ein Link
    await page.goto('themen');
    await page.getByText('Abgeschlossen', { exact: true }).click();
    const karte = page.getByRole('link', { name: new RegExp(geaendert) });
    await expect(karte).toBeVisible();
    await expect(karte).toContainText('von Testuser2');
    await expect(karte).toContainText('außerhalb eines Protokolls abgeschlossen');
    await expect(karte).toHaveAttribute('href', new RegExp(`/themen/${id}$`));

    // 16: wieder öffnen
    await karte.click();
    await page.getByRole('button', { name: 'Wieder öffnen' }).click();
    await expect(page.getByText('Offen', { exact: true })).toBeVisible();
    for (const name of ['Bearbeiten', 'Abschließen', 'Löschen']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }

    // 17: löschen
    await page.getByRole('button', { name: 'Löschen', exact: true }).click();
    const loeschen = dialog(page, 'Thema löschen');
    await expect(loeschen).toContainText(geaendert);
    await expect(loeschen).toContainText('endgültig gelöscht');
    await loeschen.getByRole('button', { name: 'Löschen' }).click();
    await expect(page).toHaveURL(/\/themen$/);
    await expect(page.getByText(geaendert)).toHaveCount(0);
    id = undefined;
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeThemenAuf(api(request), [id]);
  }
});

// Die Abläufe a, b und c bauen aufeinander auf (Themen und Protokoll-Entwurf aus a, ein zweites Protokoll in c) und
// laufen deshalb nacheinander.
test.describe('Themen im Protokoll', () => {
  test.describe.configure({ mode: 'serial' });

  const s = suffix();
  const eins = `E2E Thema Eins ${s}`;
  const zwei = `E2E Thema Zwei ${s}`;
  const drei = `E2E Thema Drei ${s}`;
  const sitzung1 = `E2E Sitzung ${s}`;
  const sitzung2 = `E2E Sitzung zwei ${s}`;
  const ids: { eins?: string; zwei?: string; drei?: string; protokoll?: string } = {};
  const sitzungen: string[] = [];
  let context: BrowserContext;
  let page: Page;
  let request: APIRequestContext;

  test.beforeAll(async ({ playwright, baseURL }) => {
    request = await playwright.request.newContext({ baseURL });
  });

  // Je Test ein frischer Desktop-Kontext; das Verlassen der Seite gibt die Bearbeitungssperre des Entwurfs frei.
  test.beforeEach(async ({ browser, baseURL }) => {
    ({ context, page } = await alsDesktop(browser, baseURL!));
  });

  test.afterEach(async () => {
    await context.close();
  });

  test.afterAll(async () => {
    const a = api(request);
    for (const eventId of sitzungen) await raeumeSitzungAuf(a, eventId);
    await raeumeThemenAuf(a, [ids.eins, ids.zwei, ids.drei]);
    await request.dispose();
  });

  /** Karte „Eingereichtes Thema“ des Protokoll-Editors (die Bausteine tragen nur ein Datenattribut, keine Rolle). */
  const karte = (titel: string): Locator =>
    page.locator('[data-baustein="bausteinSitzungsthema"]').filter({ hasText: titel });

  /** Verlässt den Entwurf in der App und wartet, bis die Bearbeitungssperre freigegeben ist (sonst sperrt sie den nächsten Tab). */
  async function entwurfVerlassen(): Promise<void> {
    const frei = page.waitForResponse(
      (r) => r.request().method() === 'DELETE' && /\/sperre$/.test(r.url()),
    );
    await page.getByRole('link', { name: 'Protokolle', exact: true }).first().click();
    const antwort = await frei;
    expect(antwort.status(), await antwort.text()).toBeLessThan(300);
  }

  /** Wartet, bis der Autosave den Text im gespeicherten Protokoll hat (statt fester Wartezeit). */
  const gespeichert = (text: string) =>
    expect
      .poll(
        async () =>
          JSON.stringify(
            (await api(request).get<{ inhalt: unknown }>(`/api/protokolle/${ids.protokoll}`))
              .inhalt,
          ),
        { timeout: 20_000 },
      )
      .toContain(text);

  async function protokollAnlegen(titel: string): Promise<void> {
    await page.goto('protokolle');
    await page.getByText('Protokoll anlegen', { exact: true }).click();
    await expect(page).toHaveURL(/\/protokolle\/neu$/);
    await page.getByText(titel, { exact: true }).click();
    await page.getByRole('button', { name: 'Protokoll anlegen' }).click();
    await expect(page).toHaveURL(/\/protokolle\/(?!neu)[^/]+$/);
    await expect(page.getByRole('radio', { name: 'Bearbeiten' })).toBeChecked();
  }

  test('a: Offene Themen einfügen und Drawer-Kommentar', async () => {
    const a = api(request);
    sitzungen.push(await legeSitzungAn(a, sitzung1));
    ids.zwei = await legeThemaAn(a, zwei);
    const konsole = beobachteConsole(page);

    // 1: Thema Eins einreichen (Oberfläche)
    await page.goto('themen/neu');
    await page.getByLabel('Titel').fill(eins);
    await page.getByLabel('Beschreibung').fill('E2E Beschreibung eins');
    await page.getByRole('button', { name: 'Thema einreichen' }).click();
    await expect(page.getByRole('heading', { name: eins })).toBeVisible();
    ids.eins = idAusUrl(page, 'themen');

    // 3-4: Protokoll anlegen, Offene Themen
    await protokollAnlegen(sitzung1);
    ids.protokoll = idAusUrl(page, 'protokolle');
    await expect(page.getByText('Eingereichtes Thema', { exact: true })).toHaveCount(0);
    const offene = page.getByTestId('offene-themen');
    await expect(offene.getByText('Offene Themen')).toBeVisible();
    await expect(offene.getByRole('button', { name: `${eins} einfügen` })).toBeVisible();
    await expect(offene.getByRole('button', { name: `${zwei} einfügen` })).toBeVisible();

    // 5: Eins am Anfang von „Gegenwärtiges“ einfügen
    await page.getByRole('heading', { name: 'Gegenwärtiges' }).click();
    await offene.getByRole('button', { name: `${eins} einfügen` }).click();
    await expect(karte(eins)).toBeVisible();

    // 6: Zwei über den Drawer einfügen
    await offene.getByRole('button', { name: `${zwei} ansehen` }).click();
    const drawer = dialog(page, zwei);
    await expect(drawer.getByRole('tab', { name: 'Beschreibung' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await drawer.getByRole('button', { name: 'An aktueller Position einfügen' }).click();
    await expect(drawer).toBeHidden();
    await expect(karte(zwei)).toBeVisible();
    await expect(karte(zwei)).toBeInViewport();
    const yEins = (await karte(eins).boundingBox())!.y;
    const yZwei = (await karte(zwei).boundingBox())!.y;
    expect(yZwei, 'Zwei steht hinter Eins').toBeGreaterThan(yEins);
    const yUeberschrift = (await page
      .getByRole('heading', { name: 'Gegenwärtiges' })
      .boundingBox())!.y;
    expect(yEins, 'Eins steht am Anfang von Gegenwärtiges').toBeGreaterThan(yUeberschrift);

    // 7: neu laden (erst, wenn der Autosave beide Themen hat)
    await gespeichert(ids.zwei);
    await page.reload();
    await expect(karte(eins)).toBeVisible();
    await expect(karte(zwei)).toBeVisible();
    await expect(
      offene.getByRole('button', { name: `${eins}: Im Protokoll, zum Baustein springen` }),
    ).toBeVisible();
    await expect(
      offene.getByRole('button', { name: `${zwei}: Im Protokoll, zum Baustein springen` }),
    ).toBeVisible();
    await expect(offene.getByRole('button', { name: `${eins} einfügen` })).toHaveCount(0);
    await expect(karte(eins).getByText('Testuser2')).toBeVisible();
    await expect(karte(eins).getByRole('link', { name: 'Testuser2' })).toHaveCount(0);

    // 8: Kommentar im Drawer
    await karte(eins).getByRole('button', { name: 'Kommentare (0)' }).click();
    const kommentare = dialog(page, eins);
    await expect(kommentare.getByRole('tab', { name: 'Kommentare (0)' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(kommentare.getByRole('tab', { name: 'Beschreibung' })).toBeVisible();
    await expect(kommentare.getByRole('tab', { name: 'Frühere Notizen (0)' })).toBeVisible();
    await expect(
      kommentare.getByRole('button', { name: 'An aktueller Position einfügen' }),
    ).toHaveCount(0);
    await kommentare.getByLabel('Kommentar schreiben').fill('E2E Drawer-Kommentar');
    await kommentare.getByRole('button', { name: 'Kommentieren' }).click();
    await expect(kommentare.getByRole('tab', { name: 'Kommentare (1)' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(kommentare).toBeHidden();
    await expect(karte(eins).getByRole('button', { name: 'Kommentare (1)' })).toBeVisible();

    // 9: Drei einreichen, Cursor in die Notizen von Eins, einfügen: Drei steht hinter Eins, nicht darin
    await schreibeNotiz(page, karte(eins), 'x');
    await page.keyboard.press('Backspace');
    ids.drei = await legeThemaAn(a, drei);
    await gespeichert(ids.zwei);
    await page.reload();
    await expect(karte(eins)).toBeVisible();
    await schreibeNotiz(page, karte(eins), 'x');
    await page.keyboard.press('Backspace');
    await offene.getByRole('button', { name: `${drei} einfügen` }).click();
    await expect(karte(drei)).toBeVisible();
    await expect(karte(eins).filter({ hasText: drei })).toHaveCount(0);
    expect((await karte(drei).boundingBox())!.y).toBeGreaterThan(
      (await karte(eins).boundingBox())!.y,
    );
    await karte(drei).getByRole('button', { name: 'Eingereichtes Thema entfernen' }).click();
    await bestaetigen(page, 'Eingereichtes Thema entfernen', 'Entfernen');
    await expect(karte(drei)).toHaveCount(0);

    // Handy (375x812): Gliederung über die Toolbar, „Offene Themen“ sichtbar, kein horizontaler Scroll
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByRole('button', { name: 'Gliederung' })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      )
      .toBe(false);
    await page.getByRole('button', { name: 'Gliederung' }).click();
    await expect(dialog(page).getByText('Offene Themen')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 900 });
    await entwurfVerlassen();
    expect(konsole().filter((m) => !m.includes('409'))).toEqual([]);
  });

  test('b: Abhaken, Abschließen und Verlauf', async () => {
    // 1-3: Notizen und Haken (Entwurf aus a)
    await page.goto(`protokolle/${ids.protokoll}`);
    await expect(karte(eins)).toBeVisible();
    await schreibeNotiz(page, karte(eins), 'E2E Notiz');
    await karte(eins).getByLabel('Im Protokoll abschließen').check();
    await schreibeNotiz(page, karte(zwei), 'E2E Notiz offen');
    await expect(karte(zwei).getByLabel('Im Protokoll abschließen')).not.toBeChecked();

    // 4: Dokument-Ansicht (nach dem Autosave)
    await gespeichert('E2E Notiz offen');
    await page.getByText('Dokument', { exact: true }).click();
    await expect(
      page.getByText(`${eins} (abgeschlossen)`).filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText('E2E Beschreibung eins').filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(page.getByText('Kommentare (1)').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText('Frühere Notizen').filter({ visible: true }).first()).toBeVisible();
    await expect(
      page.getByText('E2E Notiz', { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();

    // 5-6: abschließen, genau eine Themen-Aktion
    await page.getByRole('button', { name: 'Abschließen' }).first().click();
    const abschluss = dialog(page, 'Protokoll abschließen');
    await expect(abschluss).toBeVisible();
    await expect(abschluss.getByText(`Thema abschließen: „${eins}“`)).toBeVisible();
    await expect(abschluss.getByText(/Thema abschließen:/)).toHaveCount(1);
    await expect(abschluss.getByText(zwei)).toHaveCount(0);
    await abschluss.getByRole('button', { name: 'Abschließen' }).click();
    await expect(page.getByText(/1 Aktion erledigt/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Wieder öffnen' })).toBeVisible();

    // 7: Eins ist geschlossen, Zwei offen
    await page.goto(`themen/${ids.eins}`);
    await expect(page.getByRole('heading', { name: eins })).toBeVisible();
    await expect(page.getByText('Abgeschlossen', { exact: true })).toBeVisible();
    await expect(page.getByText(/Abgeschlossen durch Protokoll .+ vom /)).toBeVisible();
    const eintrag = page.getByTestId('thema-verlauf-eintrag');
    await expect(eintrag).toHaveCount(1);
    await expect(eintrag.getByRole('link', { name: new RegExp(sitzung1) })).toBeVisible();
    await expect(eintrag.getByText('hier abgeschlossen')).toBeVisible();
    await expect(eintrag.getByText('E2E Notiz', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Testuser2' })).toHaveCount(0);

    await page.goto(`themen/${ids.zwei}`);
    await expect(page.getByRole('heading', { name: zwei })).toBeVisible();
    await expect(page.getByText('Offen', { exact: true })).toBeVisible();
    await expect(
      page.getByTestId('thema-verlauf-eintrag').getByText('E2E Notiz offen'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bearbeiten' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abschließen', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kommentieren' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Testuser2' })).toHaveCount(0);
  });

  test('c: Ohne Haken: Frühere Notizen im nächsten Protokoll', async () => {
    sitzungen.push(await legeSitzungAn(api(request), sitzung2));

    // 1-2: neues Protokoll
    await protokollAnlegen(sitzung2);
    await expect(page.getByText('Eingereichtes Thema', { exact: true })).toHaveCount(0);
    const offene = page.getByTestId('offene-themen');
    await expect(offene.getByRole('button', { name: `${zwei} einfügen` })).toBeVisible();
    await expect(offene.getByText(eins)).toHaveCount(0);

    // 3: Frühere Notizen von Zwei
    await offene.getByRole('button', { name: `${zwei} ansehen` }).click();
    const drawer = dialog(page, zwei);
    await drawer.getByRole('tab', { name: 'Frühere Notizen (1)' }).click();
    await expect(
      drawer.getByText(new RegExp(`${sitzung1} \\d\\d\\.\\d\\d\\.\\d{4}`)),
    ).toBeVisible();
    await expect(drawer.getByText('E2E Notiz offen')).toBeVisible();

    // 4: Entwurf löschen
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await page.getByRole('button', { name: 'Löschen', exact: true }).click();
    await bestaetigen(page, 'Protokoll löschen', 'Löschen');
    await expect(page).toHaveURL(/\/protokolle$/);
  });
});
