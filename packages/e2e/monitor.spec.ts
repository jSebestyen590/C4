import { expect, test, type Locator, type Page } from '@playwright/test';
import { api, datumIso, suffix } from './helfer/api';
import {
  alsDesktop,
  bestaetigen,
  dialog,
  keinHorizontalScroll,
  meldungenSchliessen,
  waehle,
  zahlFeld,
} from './helfer/bedienung';
import {
  idAusPfad,
  legeBildRessourceAn,
  legeMonitorAn,
  legePlanAn,
  legeQrRessourceAn,
  monitorTypId,
  raeumeMonitorNachSuffix,
} from './helfer/monitor';
import { testbildDatei } from './helfer/testbild';
import { beobachteConsole } from './pruefungen';

const LINK_FELD = 'Link für den Monitor';

/** Der Link aus dem Feld „Link für den Monitor“ im geöffneten Monitor-Dialog. */
async function linkImDialog(page: Page): Promise<string> {
  const feld = dialog(page, 'Monitor bearbeiten').getByLabel(LINK_FELD);
  await expect(feld).toHaveValue(/\/app\/monitor\/anzeige\/.+/);
  return feld.inputValue();
}

/** Karte (Telefon) bzw. Zeile (Desktop) eines Monitors in der Liste. */
function monitorKarte(page: Page, name: string): Locator {
  const knopf = "(@aria-label='Link kopieren' or @aria-label='Kopiert')";
  return page
    .getByRole('button', { name: /^(Link kopieren|Kopiert)$/ })
    .locator(
      `xpath=ancestor::*[.//*[normalize-space(text())=${JSON.stringify(name)}] and count(.//button[${knopf}])=1 and contains(., 'Zuletzt online')][1]`,
    );
}

test('Monitor anlegen + Typen verwalten', async ({ page, request }) => {
  const s = suffix();
  const typ = `E2E Testtyp ${s}`;
  const typ2 = `${typ} 2`;
  const monitor169 = `E2E Monitor 16:9 ${s}`;
  const monitorHoch = `E2E Monitor hoch ${s}`;
  const konsole = beobachteConsole(page);
  try {
    await page.goto('monitor');
    await expect(page.getByRole('heading', { name: 'Monitor', exact: true })).toBeVisible();

    // 2: Tab „Typen“
    await page.getByRole('tab', { name: 'Typen' }).click();
    await expect(page).toHaveURL(/\?tab=typen/);

    // 3-4: anlegen und umbenennen
    await page.getByRole('button', { name: 'Typ anlegen' }).click();
    await dialog(page).getByLabel('Name').fill(typ);
    await dialog(page).getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page.getByText(typ, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: `${typ} umbenennen` }).click();
    await dialog(page).getByLabel('Name').fill(typ2);
    await dialog(page).getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText(typ2, { exact: true })).toBeVisible();
    await expect(page.getByText(typ, { exact: true })).toHaveCount(0);

    // 5-7: archivieren, mit Schalter wieder sehen, wiederherstellen
    await page.getByRole('button', { name: `${typ2} archivieren` }).click();
    await expect(page.getByText(typ2, { exact: true })).toHaveCount(0);
    await page.getByLabel('Archivierte anzeigen').check({ force: true });
    const zeile = page.getByText(typ2, { exact: true });
    await expect(zeile).toBeVisible();
    await expect(page.getByRole('button', { name: `${typ2} wiederherstellen` })).toBeVisible();
    await page.getByRole('button', { name: `${typ2} wiederherstellen` }).click();
    await expect(page.getByRole('button', { name: `${typ2} archivieren` })).toBeVisible();

    // 8-10: Monitor 16:9 anlegen
    await page.getByRole('tab', { name: 'Monitore' }).click();
    await expect(page).toHaveURL(/\?tab=monitore/);
    await page.getByRole('button', { name: 'Monitor anlegen' }).click();
    await dialog(page, 'Monitor anlegen').getByLabel('Name').fill(monitor169);
    await expect(page.getByRole('combobox', { name: 'Seitenverhältnis' })).toHaveValue('16:9');
    await expect(page.getByRole('combobox', { name: 'Plan' })).toHaveValue('Kein Plan');
    await dialog(page).getByRole('button', { name: 'Anlegen', exact: true }).click();
    const bearbeiten = dialog(page, 'Monitor bearbeiten');
    await expect(bearbeiten).toBeVisible();
    await expect(page).toHaveURL(/monitor=[^&]+/);
    const link1 = await linkImDialog(page);
    await expect(bearbeiten.getByRole('button', { name: 'Link kopieren' })).toBeVisible();
    await bearbeiten.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(bearbeiten).toBeHidden();

    // 11: Monitor hoch mit eigenem Verhältnis 18:32 (= 9:16)
    await page.getByRole('button', { name: 'Monitor anlegen' }).click();
    const anlegen = dialog(page, 'Monitor anlegen');
    await anlegen.getByLabel('Name').fill(monitorHoch);
    await waehle(page, 'Seitenverhältnis', 'Eigenes');
    await zahlFeld(page, 'Breite').eingabe.fill('18');
    await zahlFeld(page, 'Höhe').eingabe.fill('32');
    await anlegen.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(dialog(page, 'Monitor bearbeiten')).toBeVisible();
    await dialog(page, 'Monitor bearbeiten').getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog(page)).toBeHidden();
    await meldungenSchliessen(page);

    // Liste: beide Monitore
    const karte169 = monitorKarte(page, monitor169);
    await expect(karte169).toContainText('16:9');
    await expect(karte169).toContainText('kein Plan');
    await expect(karte169).toContainText('noch nie');
    await expect(monitorKarte(page, monitorHoch)).toContainText('9:16');

    // 12: Karte öffnen, Felder vorbelegt
    await page.getByRole('link', { name: monitorHoch }).click();
    await expect(page).toHaveURL(/tab=monitore&monitor=[^&]+/);
    const modal = dialog(page, 'Monitor bearbeiten');
    await expect(modal.getByLabel('Name')).toHaveValue(monitorHoch);
    await expect(modal.getByRole('combobox', { name: 'Seitenverhältnis' })).toHaveValue('9:16');
    await expect(modal.getByRole('combobox', { name: 'Plan' })).toHaveValue('Kein Plan');

    // 13: Link erneuern
    const alterLink = await linkImDialog(page);
    await modal.getByRole('button', { name: 'Link erneuern' }).click();
    await bestaetigen(page, 'Link erneuern?', 'Link erneuern');
    await expect(
      page.getByText('Neuer Link erstellt. Der alte Link ist ungültig.').first(),
    ).toBeVisible();
    await expect(modal.getByLabel(LINK_FELD)).not.toHaveValue(alterLink);
    await expect(modal).toBeVisible();
    expect(link1).not.toBe(alterLink);
    await modal.getByRole('button', { name: 'Abbrechen' }).click();
    await keinHorizontalScroll(page);
  } finally {
    await raeumeMonitorNachSuffix(api(request), s);
  }
  expect(konsole()).toEqual([]);
});

test('Monitor anlegen und Link verwalten', async ({ page, context, request }) => {
  const s = suffix();
  const a = api(request);
  const plan = `E2E Plan ${s}`;
  const monitor169 = `E2E Monitor 16:9 ${s}`;
  const monitorHoch = `E2E Monitor hoch ${s}`;
  const konsole = beobachteConsole(page);
  await legePlanAn(a, plan, []);
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('monitor?tab=monitore');
    await expect(page.getByRole('tab', { name: 'Monitore', selected: true })).toBeVisible();

    // 2-6: anlegen mit Plan
    await page.getByRole('button', { name: 'Monitor anlegen' }).click();
    const anlegen = dialog(page, 'Monitor anlegen');
    await anlegen.getByLabel('Name').fill(monitor169);
    await expect(page.getByRole('combobox', { name: 'Seitenverhältnis' })).toHaveValue('16:9');
    await waehle(page, 'Plan', plan);
    await anlegen.getByRole('button', { name: 'Anlegen', exact: true }).click();
    const bearbeiten = dialog(page, 'Monitor bearbeiten');
    await expect(bearbeiten).toBeVisible();
    await expect(page).toHaveURL(/monitor=[^&]+/);
    const link = await linkImDialog(page);
    expect(link).toMatch(/\/app\/monitor\/anzeige\/[^/]+$/);
    await expect(bearbeiten.getByRole('button', { name: 'Link kopieren' })).toBeVisible();
    await expect(page.getByText('Nur jetzt sichtbar')).toHaveCount(0);

    // 7: Link kopieren
    await bearbeiten.getByRole('button', { name: 'Link kopieren' }).click();
    await expect(bearbeiten.getByRole('button', { name: 'Kopiert' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

    // 8-9: schließen, Karte öffnen: derselbe Link
    await bearbeiten.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(bearbeiten).toBeHidden();
    await page.getByRole('link', { name: monitor169 }).click();
    expect(await linkImDialog(page)).toBe(link);

    // 10: Link erneuern, alter Link ungültig
    await bearbeiten.getByRole('button', { name: 'Link erneuern' }).click();
    await bestaetigen(page, 'Link erneuern?', 'Link erneuern');
    await expect(
      page.getByText('Neuer Link erstellt. Der alte Link ist ungültig.').first(),
    ).toBeVisible();
    await expect(bearbeiten.getByLabel(LINK_FELD)).not.toHaveValue(link);
    const neuerLink = await bearbeiten.getByLabel(LINK_FELD).inputValue();
    const alt = await context.newPage();
    await alt.goto(link);
    await expect(alt.getByText('Link ungültig')).toBeVisible();
    const neu = await context.newPage();
    const antwortAnzeige = neu.waitForResponse((r) => r.url().includes('/api/monitor/anzeige/'));
    await neu.goto(neuerLink);
    await expect.poll(async () => (await antwortAnzeige).status()).toBe(200);
    await expect(neu.getByText('Link ungültig')).toHaveCount(0);
    await alt.close();
    await neu.close();

    // 11: Kopieren in der Liste öffnet keinen Dialog
    await bearbeiten.getByRole('button', { name: 'Abbrechen' }).click();
    await meldungenSchliessen(page);
    await monitorKarte(page, monitor169).getByRole('button', { name: 'Link kopieren' }).click();
    await expect(
      monitorKarte(page, monitor169).getByRole('button', { name: 'Kopiert' }),
    ).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?tab=monitore$/);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(neuerLink);

    // 12: zweiter Monitor mit 9:16
    await page.getByRole('button', { name: 'Monitor anlegen' }).click();
    await dialog(page, 'Monitor anlegen').getByLabel('Name').fill(monitorHoch);
    await waehle(page, 'Seitenverhältnis', '9:16');
    await dialog(page, 'Monitor anlegen')
      .getByRole('button', { name: 'Anlegen', exact: true })
      .click();
    await expect(dialog(page, 'Monitor bearbeiten').getByLabel(LINK_FELD)).toBeVisible();
    await dialog(page, 'Monitor bearbeiten').getByRole('button', { name: 'Abbrechen' }).click();
    await expect(page.getByRole('link', { name: monitor169 })).toBeVisible();
    await expect(page.getByRole('link', { name: monitorHoch })).toBeVisible();
    await keinHorizontalScroll(page);
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});

test('Monitor anlegen und Link verwalten (Desktop-Ergänzung)', async ({ browser, baseURL }) => {
  const s = suffix();
  const name = `E2E Monitor 16:9 ${s}`;
  const { context, page } = await alsDesktop(browser, baseURL!);
  const a = api(context.request);
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const m = await legeMonitorAn(a, name, 16, 9);
    await page.goto('monitor?tab=monitore');
    await expect(page.getByRole('columnheader', { name: 'Link' })).toBeVisible();
    const zeile = page.getByRole('row', { name: new RegExp(name) });
    await zeile.getByRole('button', { name: 'Link kopieren' }).click();
    await expect(zeile.getByRole('button', { name: 'Kopiert' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(m.token);
    await zeile.getByRole('cell', { name }).click();
    await expect(dialog(page, 'Monitor bearbeiten').getByLabel(LINK_FELD)).toHaveValue(
      new RegExp(m.token),
    );
  } finally {
    await raeumeMonitorNachSuffix(a, s);
    await context.close();
  }
});

/** Bild über das versteckte Dateifeld mit dem Label wählen. */
async function waehleDatei(page: Page, label: string, breite: number, hoehe: number) {
  await page
    .getByTestId('monitor-bild-eingabe')
    .and(page.locator(`[aria-label="${label}"]`))
    .setInputFiles(testbildDatei(breite, hoehe));
}

/** Zuschnitt-Dialog „Ausschnitt wählen“ bestätigen. */
async function uebernehmeAusschnitt(page: Page) {
  const zuschnitt = dialog(page, 'Ausschnitt wählen');
  await expect(zuschnitt).toBeVisible();
  await zuschnitt.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(zuschnitt).toBeHidden();
}

/** Zwei Monitore (16:9 und 9:16), damit Vorschau und Zuschnitt beide Verhältnisse anbieten. */
async function legeBeideMonitoreAn(a: ReturnType<typeof api>, s: string) {
  const m1 = await legeMonitorAn(a, `E2E Monitor 16:9 ${s}`, 16, 9);
  const m2 = await legeMonitorAn(a, `E2E Monitor hoch ${s}`, 9, 16);
  return [m1, m2] as const;
}

test('Bild-Ressource anlegen (zugeschnitten, mit Ablauf)', async ({ page, request }) => {
  const s = suffix();
  const a = api(request);
  const titel = `E2E Bild ${s}`;
  const konsole = beobachteConsole(page);
  await legeBeideMonitoreAn(a, s);
  try {
    await page.goto('monitor');
    await page.getByRole('button', { name: 'Ressource anlegen' }).click();
    await expect(page).toHaveURL(/\/monitor\/ressourcen\/neu$/);
    await expect(page.getByRole('radio', { name: 'Bild', exact: true })).toBeChecked();
    await page.getByLabel('Titel').fill(titel);
    await waehle(page, 'Typ', 'Eventwerbung');
    await waehleDatei(page, 'Bild', 2000, 1500);
    await uebernehmeAusschnitt(page);
    await expect(page.getByRole('img', { name: 'Bild' })).toBeVisible();

    // 7: Vorschau wechselt das Verhältnis
    await waehle(page, 'Monitor-Seitenverhältnis', '9:16');
    await expect(page.getByRole('combobox', { name: 'Monitor-Seitenverhältnis' })).toHaveValue(
      '9:16',
    );
    await waehle(page, 'Monitor-Seitenverhältnis', '16:9');

    // 8: Ablauf vor Start wird nicht gespeichert
    await page.getByLabel('Start (optional)').fill(datumIso(10));
    await page.getByLabel('Ablauf (optional)').fill(datumIso(1));
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page).toHaveURL(/\/monitor\/ressourcen\/neu$/);
    expect(
      await page
        .getByLabel('Ablauf (optional)')
        .evaluate((e: HTMLInputElement) => e.validity.rangeUnderflow),
    ).toBe(true);

    // 9-10: Start leeren, Ablauf in 30 Tagen
    await page.getByRole('button', { name: 'Datum löschen' }).first().click();
    await page.getByLabel('Ablauf (optional)').fill(datumIso(30));
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page).toHaveURL(/\/monitor\/ressourcen\/(?!neu)[^/]+$/);
    await page.reload();
    await expect(page.getByLabel('Titel')).toHaveValue(titel);
    await expect(page.getByLabel('Ablauf (optional)')).toHaveValue(datumIso(30));
    await expect(page.getByRole('img', { name: 'Bild' })).toBeVisible();

    // Liste
    await page.goto('monitor');
    const karte = page.getByRole('link', { name: new RegExp(titel) });
    await expect(karte).toContainText('Bild · Eventwerbung');
    await expect(karte).toContainText('bis');
    await expect(karte).toContainText('Aktiv');
    await keinHorizontalScroll(page);
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});

test('Bild-Ressource geplant, ohne Zuschnitt', async ({ page, request }) => {
  const s = suffix();
  const a = api(request);
  const titel = `E2E Bild geplant ${s}`;
  const konsole = beobachteConsole(page);
  try {
    await page.goto('monitor/ressourcen/neu');
    await page.getByLabel('Titel').fill(titel);
    await waehle(page, 'Typ', 'Eventwerbung');
    await page.getByLabel('Start (optional)').fill(datumIso(10));
    await waehle(page, 'Zuschnitt', 'Nicht zuschneiden');
    await waehleDatei(page, 'Bild', 800, 600);
    await expect(page.getByRole('img', { name: 'Bild' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page).toHaveURL(/\/monitor\/ressourcen\/(?!neu)[^/]+$/);

    await page.goto('monitor');
    await waehle(page, 'Status', 'Geplant');
    const karte = page.getByRole('link', { name: new RegExp(titel) });
    await expect(karte).toContainText('ab ');
    await expect(karte).toContainText('Geplant');
    await waehle(page, 'Typ', 'Vereinsinfo');
    await expect(karte).toBeHidden();
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});

test('QR-Ressource mit Link anlegen', async ({ page, request }) => {
  const s = suffix();
  const a = api(request);
  const titel = `E2E QR Link ${s}`;
  const konsole = beobachteConsole(page);
  try {
    await page.goto('monitor/ressourcen/neu');
    await page.getByText('QR-Code', { exact: true }).click();
    await page.getByLabel('Titel').fill(titel);
    await waehle(page, 'Typ', 'Vereinsinfo');
    const inhalt = page.getByLabel('Inhalt des QR-Codes');
    await inhalt.fill('www.c4-leipzig.de');
    await expect(
      page.getByText('Das sieht wie ein Link aus, beginnt aber nicht mit https://'),
    ).toBeVisible();
    await inhalt.fill('https://www.c4-leipzig.de/');
    await expect(page.getByText('Das sieht wie ein Link aus')).toHaveCount(0);
    await expect(page.getByText('www.c4-leipzig.de', { exact: true })).toBeVisible();

    const gruppe = (name: string) => page.getByRole('radiogroup', { name });
    await gruppe('Punkte').getByRole('radio', { name: 'Abgerundet', exact: true }).click();
    await gruppe('Eckquadrate').getByRole('radio', { name: 'Abgerundet' }).click();
    await gruppe('Eckpunkte').getByRole('radio', { name: 'Punkt' }).click();
    await page.getByText('C4-Logo', { exact: true }).click();
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page).toHaveURL(/\/monitor\/ressourcen\/(?!neu)[^/]+$/);
    await expect(page.getByText('Gespeichert.').first()).toBeVisible();

    // Eigenes Logo
    await page.getByText('Eigenes Logo', { exact: true }).first().click();
    await waehleDatei(page, 'Eigenes Logo', 400, 400);
    await uebernehmeAusschnitt(page);
    await expect(page.getByRole('img', { name: 'Eigenes Logo' })).toBeVisible();
    await page.getByText('C4-Logo', { exact: true }).click();
    await meldungenSchliessen(page);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gespeichert.').first()).toBeVisible();

    // Reload: Stil erhalten
    await page.reload();
    await expect(page.getByLabel('Titel')).toHaveValue(titel);
    await expect(page.getByLabel('Inhalt des QR-Codes')).toHaveValue('https://www.c4-leipzig.de/');
    await expect(
      gruppe('Punkte').getByRole('radio', { name: 'Abgerundet', exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
    await expect(gruppe('Eckquadrate').getByRole('radio', { name: 'Abgerundet' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(gruppe('Eckpunkte').getByRole('radio', { name: 'Punkt' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(page.getByRole('radio', { name: 'C4-Logo' })).toBeChecked();

    // Langer Inhalt mit Logo
    await page.getByLabel('Inhalt des QR-Codes').fill(`https://c4-leipzig.de/${'a'.repeat(310)}`);
    await expect(
      page.getByText('Der Inhalt ist lang. Mit Logo lässt sich der Code dann schlechter scannen.'),
    ).toBeVisible();
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});

test('QR-Ressource mit Seitenbild Hälfte', async ({ page, request }) => {
  const s = suffix();
  const a = api(request);
  const titel = `E2E QR Hälfte ${s}`;
  const konsole = beobachteConsole(page);
  await legeBeideMonitoreAn(a, s);
  try {
    await page.goto('monitor/ressourcen/neu');
    await page.getByText('QR-Code', { exact: true }).click();
    await page.getByLabel('Titel').fill(titel);
    await waehle(page, 'Typ', 'Vereinsinfo');
    await page.getByLabel('Inhalt des QR-Codes').fill('https://c4-leipzig.de/mitmachen');
    await page.getByRole('switch', { name: /Seitenbild/ }).click();
    await page.getByRole('button', { name: 'Hälfte' }).click();
    await expect(page.getByText('50 % der langen Seite')).toBeVisible();
    await expect(page.getByText('Bildformat: 8:9')).toBeVisible();
    await waehleDatei(page, 'Seitenbild', 1600, 1200);
    await uebernehmeAusschnitt(page);
    await expect(page.getByRole('img', { name: 'Seitenbild' })).toBeVisible();
    await expect(page.getByText('c4-leipzig.de/mitmachen', { exact: true })).toBeVisible();
    await waehle(page, 'Monitor-Seitenverhältnis', '9:16');
    await waehle(page, 'Monitor-Seitenverhältnis', '16:9');
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page.getByText('Gespeichert.').first()).toBeVisible();
    await expect(page).toHaveURL(/\/monitor\/ressourcen\/(?!neu)[^/]+$/);
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});

test('QR-Ressource 4:3 und Neuzuschnitt bei Formatwechsel', async ({ page, request }) => {
  const s = suffix();
  const a = api(request);
  const titel = `E2E QR 4:3 ${s}`;
  const konsole = beobachteConsole(page);
  await legeBeideMonitoreAn(a, s);
  try {
    await page.goto('monitor/ressourcen/neu');
    await page.getByText('QR-Code', { exact: true }).click();
    await page.getByLabel('Titel').fill(titel);
    await waehle(page, 'Typ', 'Vereinsinfo');
    await page.getByLabel('Inhalt des QR-Codes').fill('https://c4-leipzig.de/mitmachen');
    await page.getByRole('switch', { name: /Seitenbild/ }).click();
    await zahlFeld(page, 'Bildbreite').eingabe.fill('4');
    await zahlFeld(page, 'Bildhöhe').eingabe.fill('3');
    await expect(page.getByText('Bildformat: 4:3')).toBeVisible();
    await expect(page.getByText('75 % der langen Seite')).toBeVisible();
    await waehleDatei(page, 'Seitenbild', 1600, 1200);
    await uebernehmeAusschnitt(page);
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page.getByText('Gespeichert.').first()).toBeVisible();
    await expect(page).toHaveURL(/\/monitor\/ressourcen\/(?!neu)[^/]+$/);
    await meldungenSchliessen(page);

    // Formatwechsel auf Hälfte: nicht speichern, Hinweis
    await page.getByRole('button', { name: 'Hälfte' }).click();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(
      page
        .getByText('Das Bildformat hat sich geändert. Schneide das Bild neu zu', { exact: false })
        .first(),
    ).toBeVisible();
    await expect(page.getByText('Gespeichert.')).toHaveCount(0);

    // Neu zuschneiden: Hinweis weg, Speichern klappt
    await page.getByRole('button', { name: 'Neu zuschneiden' }).click();
    await uebernehmeAusschnitt(page);
    await expect(page.getByText('Das Bildformat hat sich geändert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gespeichert.').first()).toBeVisible();
    await meldungenSchliessen(page);

    // Zurück auf 4:3
    await zahlFeld(page, 'Bildbreite').eingabe.fill('4');
    await zahlFeld(page, 'Bildhöhe').eingabe.fill('3');
    await page.getByRole('button', { name: 'Neu zuschneiden' }).click();
    await uebernehmeAusschnitt(page);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gespeichert.').first()).toBeVisible();
    await expect(page.getByText('Bildformat: 4:3')).toBeVisible();
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});

test('Plan anlegen + Vorschau', async ({ page, request }) => {
  const s = suffix();
  const a = api(request);
  const plan = `E2E Plan ${s}`;
  const qr = `E2E QR Link ${s}`;
  const konsole = beobachteConsole(page);
  const eventTyp = await monitorTypId(a, 'Eventwerbung');
  const infoTyp = await monitorTypId(a, 'Vereinsinfo');
  await legeBildRessourceAn(a, request, `E2E Bild ${s}`, eventTyp);
  await legeQrRessourceAn(a, qr, infoTyp, 'https://www.c4-leipzig.de/');
  try {
    await page.goto('monitor?tab=plaene');
    await page.getByRole('button', { name: 'Plan anlegen' }).click();
    await expect(page).toHaveURL(/\/monitor\/plaene\/neu$/);
    await page.getByLabel('Name', { exact: true }).fill(plan);
    await page.getByText('Reihenfolge', { exact: true }).first().click();
    await zahlFeld(page, 'Standarddauer (Sekunden)').eingabe.fill('5');
    await waehle(page, 'Typ hinzufügen', 'Eventwerbung');
    await waehle(page, 'Ressource hinzufügen', `${qr} (QR-Code)`);
    await waehle(page, 'Typ hinzufügen', 'Vereinsinfo');
    await page.getByLabel(`Dauer für ${qr} (QR-Code) in Sekunden`).fill('8');

    // Eintrag 3 per Tastatur zweimal nach oben
    const griff = page.getByRole('button', { name: 'Eintrag 3 verschieben' });
    await griff.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page).toHaveURL(/\/monitor\/plaene\/(?!neu)[^/]+$/);
    const planId = idAusPfad(page, 'plaene');
    const gespeichert = await a.get<{
      eintraege: { typName: string | null; ressourceTitel: string | null; dauerS: number | null }[];
    }>(`/api/monitor/plaene/${planId}`);
    expect(gespeichert.eintraege.map((e) => e.typName ?? e.ressourceTitel)).toEqual([
      'Vereinsinfo',
      'Eventwerbung',
      qr,
    ]);

    // Zufall: Hinweis; Reihenfolge: Hinweis weg
    const hinweis =
      'Im Zufallsmodus werden die Einträge gemischt, die Reihenfolge unten gilt nicht.';
    await page.getByText('Zufall', { exact: true }).click();
    await expect(page.getByText(hinweis)).toBeVisible();
    await page.getByText('Reihenfolge', { exact: true }).first().click();
    await expect(page.getByText(hinweis)).toHaveCount(0);
    await meldungenSchliessen(page);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gespeichert.').first()).toBeVisible();

    // Vorschau
    await page.getByRole('button', { name: 'Vorschau' }).click();
    const vorschau = dialog(page, 'Vorschau');
    await expect(vorschau).toBeVisible();
    await expect(vorschau.locator('img, svg, canvas').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(vorschau).toBeHidden();
    await keinHorizontalScroll(page);
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});

test('Monitor + Kiosk', async ({ page, context, request }) => {
  const s = suffix();
  const a = api(request);
  const plan = `E2E Plan ${s}`;
  const monitor169 = `E2E Monitor 16:9 ${s}`;
  const monitorHoch = `E2E Monitor hoch ${s}`;
  const konsole = beobachteConsole(page);
  const eventTyp = await monitorTypId(a, 'Eventwerbung');
  const infoTyp = await monitorTypId(a, 'Vereinsinfo');
  const bild = await legeBildRessourceAn(a, request, `E2E Bild ${s}`, eventTyp);
  const qr = await legeQrRessourceAn(
    a,
    `E2E QR Link ${s}`,
    infoTyp,
    'https://c4-leipzig.de/mitmachen',
  );
  const planId = await legePlanAn(a, plan, [{ ressourceId: bild }, { ressourceId: qr }], 5);
  await legeMonitorAn(a, monitor169, 16, 9);
  await legeMonitorAn(a, monitorHoch, 9, 16);
  const links: Record<string, string> = {};
  try {
    await page.goto('monitor?tab=monitore');
    for (const name of [monitor169, monitorHoch]) {
      // 1-2: Plan zuweisen
      await page.getByRole('link', { name }).click();
      const modal = dialog(page, 'Monitor bearbeiten');
      await waehle(page, 'Plan', plan);
      await modal.getByRole('button', { name: 'Speichern' }).click();
      await expect(modal).toBeHidden();
      // 3-5: Link erneuern und lesen
      await page.getByRole('link', { name }).click();
      await modal.getByRole('button', { name: 'Link erneuern' }).click();
      await bestaetigen(page, 'Link erneuern?', 'Link erneuern');
      await expect(
        page.getByText('Neuer Link erstellt. Der alte Link ist ungültig.').first(),
      ).toBeVisible();
      links[name] = await modal.getByLabel(LINK_FELD).inputValue();
      await expect(modal.getByLabel(LINK_FELD)).toHaveValue(/anzeige\//);
      await modal.getByRole('button', { name: 'Abbrechen' }).click();
      await expect(modal).toBeHidden();
      await meldungenSchliessen(page);
    }

    const kiosk = async (name: string, breite: number, hoehe: number) => {
      const k = await context.newPage();
      await k.setViewportSize({ width: breite, height: hoehe });
      const antwort = k.waitForResponse((r) => r.url().includes('/api/monitor/anzeige/'));
      await k.goto(links[name]!);
      const r = await antwort;
      expect(r.status()).toBe(200);
      expect(r.headers()['cache-control']).toContain('no-store');
      return k;
    };
    const ohneScroll = (k: Page) =>
      k.evaluate(
        () =>
          document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
          document.documentElement.scrollHeight <= document.documentElement.clientHeight,
      );

    // 6: 16:9, Bild- und QR-Folie wechseln sich ab
    const k1 = await kiosk(monitor169, 1280, 720);
    await expect(k1.getByText('c4-leipzig.de/mitmachen')).toBeVisible({ timeout: 20_000 });
    await expect(k1.getByRole('link')).toHaveCount(0);
    expect(await ohneScroll(k1)).toBe(true);
    await expect(k1.getByText('c4-leipzig.de/mitmachen')).toBeHidden({ timeout: 20_000 });
    await k1.close();

    // 7: hochkant
    const k2 = await kiosk(monitorHoch, 720, 1280);
    await expect(k2.getByText('c4-leipzig.de/mitmachen')).toBeVisible({ timeout: 20_000 });
    expect(await ohneScroll(k2)).toBe(true);
    await k2.close();

    // 8: ungültiger Link
    const k3 = await context.newPage();
    const link = links[monitor169]!;
    await k3.goto(link.slice(0, -1) + (link.endsWith('a') ? 'b' : 'a'));
    await expect(k3.getByText('Link ungültig')).toBeVisible();
    await k3.close();

    // 9: Liste und Plan-Seite
    await page.goto('monitor?tab=monitore');
    for (const name of [monitor169, monitorHoch]) {
      await expect(monitorKarte(page, name)).toContainText(`Plan: ${plan}`);
      await expect(monitorKarte(page, name)).toContainText(/Online/);
    }
    await page.goto(`monitor/plaene/${planId}`);
    await expect(page.getByText('Verwendet von')).toBeVisible();
    await expect(page.getByText(monitor169, { exact: true })).toBeVisible();
    await expect(page.getByText(monitorHoch, { exact: true })).toBeVisible();
  } finally {
    await raeumeMonitorNachSuffix(a, s);
  }
  expect(konsole()).toEqual([]);
});
