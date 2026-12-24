import { expect, test, type Page } from '@playwright/test';
import { api, suffix, type Api } from './helfer/api';
import { dialog, keinHorizontalScroll, waehle } from './helfer/bedienung';
import { alsBenutzer, zustandsDatei } from './helfer/benutzer';
import {
  falscheSummeXml,
  grosshandelXml,
  ladeHoch,
  neueKennung,
  ohneUstIdXml,
  pfandLeergutXml,
  xrechnungXml,
  zugferdPdf,
  type Kennung,
} from './helfer/eRechnung';

/**
 * E-Rechnung im Beleg-Eingang (`docs/plans/e-rechnung.md`, Prüfabläufe). Rechnungssteller, USt-IdNr. und
 * Rechnungsnummer der Fixtures sind je Lauf eindeutig (Prefix `E2E`), die Abläufe bauen aufeinander auf (der erste
 * bucht den Beleg, den die anderen als Dublette erkennen) und laufen deshalb nacheinander. Gebuchte Belege lassen sich
 * nicht löschen; aufgeräumt werden Entwürfe und die Rechnungssteller (archiviert).
 */
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1440, height: 900 } });

const k: Kennung = neueKennung(suffix());
// Rechnungssteller des Ablaufs „archivierter Rechnungssteller“ (wird per API angelegt und archiviert).
const kArchiv: Kennung = neueKennung(`${suffix()}A`);
let buchungsNummer = '';

test.afterAll(async ({ request }) => {
  await raeumeAuf(api(request));
});

interface RechnungsstellerZeile {
  id: string;
  name: string;
}
interface BelegZeile {
  id: string;
  status: string;
}

/** Verwirft übrig gebliebene Entwürfe und archiviert die Rechnungssteller dieses Laufs. */
async function raeumeAuf(a: Api): Promise<void> {
  const belege = await a.get<{ belege: BelegZeile[] }>('/api/finanzen/belege');
  for (const b of belege.belege.filter((x) => x.status === 'entwurf'))
    await a.loesche(`/api/finanzen/beleg-entwuerfe/${b.id}`);
  const rs = await a.get<RechnungsstellerZeile[]>('/api/finanzen/rechnungssteller');
  for (const r of rs.filter(
    (x) => x.name === k.name || x.name === k.druckerei || x.name === kArchiv.name,
  ))
    await a.patch(`/api/finanzen/rechnungssteller/${r.id}`, { archiviert: true });
}

/** Klickt „Entwurf verwerfen“ und bestätigt; danach liegt die Seite wieder auf /finanzen/belege. */
async function verwirfEntwurf(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Entwurf verwerfen' }).click();
  const d = dialog(page, 'Entwurf verwerfen?');
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege$/);
}

/** Select, dessen Label einen Info-Knopf enthält: über den Platzhalter finden. */
async function waehlePlatzhalter(page: Page, platzhalter: string, option: string): Promise<void> {
  await page.getByPlaceholder(platzhalter, { exact: true }).click();
  await page.getByRole('option', { name: option }).first().click();
}

const sichtbar = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).first();

test('E-Rechnung hochladen, Teilübernahme (privat) und buchen', async ({ page }) => {
  await ladeHoch(page, grosshandelXml(k));

  // Nach 1/2: Block „E-Rechnung“ mit Prüfung, Kopfdaten und Summen.
  const block = page.getByTestId('erechnung-block');
  await expect(block.getByText('E-Rechnung geprüft: keine Auffälligkeiten')).toBeVisible();
  await expect(page.getByLabel('Rechnungsnummer', { exact: true })).toHaveValue(k.nummer);
  await expect(page.getByLabel('Belegdatum', { exact: true })).toHaveValue('03.12.2026');
  await expect(
    sichtbar(page, /Posten: 199,46 € · Belegsumme: 199,46 € · Differenz: 0,00 €/),
  ).toBeVisible();
  await expect(block.getByText('Rechnungssteller nicht gefunden')).toBeVisible();

  // 3: Rechnungssteller anlegen.
  await block.getByRole('button', { name: `Rechnungssteller „${k.name}“ anlegen` }).click();
  await expect(block.getByText('Rechnungssteller nicht gefunden')).toBeHidden();
  await expect(page.getByPlaceholder('Rechnungssteller suchen')).toHaveValue(k.name);

  // 4: Kategorien der Posten.
  await expect(
    page.getByRole('combobox', { name: 'Kategorie, Kategorien, Zeile 1' }),
  ).toBeVisible();
  await waehle(page, 'Kategorie, Kategorien, Zeile 1', 'Einkauf');
  await waehle(page, 'Kategorie, Kategorien, Zeile 2', 'Getränke');
  await waehle(page, 'Kategorie, Kategorien, Zeile 3', 'Einkauf');
  await waehle(page, 'Kategorie, Kategorien, Zeile 4', 'Einkauf');
  // Zeile 5 ist der Treuerabatt.
  await expect(page.getByRole('combobox', { name: 'Artikel, Kategorien, Zeile 5' })).toHaveValue(
    'Treuerabatt',
  );
  await waehle(page, 'Kategorie, Kategorien, Zeile 5', 'Einkauf');

  // 5: Schalter „Rechnung enthält private Positionen“, dann „Position 3 ist privat“.
  await expect(page.getByRole('switch', { name: 'Position 3 ist privat' })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'privat' })).toHaveCount(0);
  await page
    .getByRole('switch', { name: 'Rechnung enthält private Positionen' })
    .setChecked(true, { force: true });
  await expect(page.getByRole('switch', { name: /Position \d ist privat/ })).toHaveCount(4);
  await expect(sichtbar(page, 'Wiener Würstchen')).toBeVisible();
  await page
    .getByRole('switch', { name: 'Position 3 ist privat' })
    .setChecked(true, { force: true });
  await expect(sichtbar(page, 'Privatanteil 36,07 €')).toBeVisible();
  await expect(
    sichtbar(
      page,
      /Teilbeleg: 1 Position ist privat und wird nicht als Posten gebucht \(netto 33,71 €, Steuer 2,36 €\)/,
    ),
  ).toBeVisible();
  await expect(
    sichtbar(
      page,
      /Posten: 163,39 € · Privatanteil: 36,07 € · Belegsumme: 199,46 € · Differenz: 0,00 €/,
    ),
  ).toBeVisible();

  // 6: Auslage eines Mitglieds.
  await waehlePlatzhalter(page, 'Zahlweg wählen', 'Auslage eines Mitglieds');
  await page.getByPlaceholder('Mitglied suchen', { exact: true }).click();
  await page
    .getByRole('option', { name: /Testuser3/ })
    .first()
    .click();
  await expect(sichtbar(page, 'Erstattet wird nur der Vereinsanteil (163,39 €).')).toBeVisible();

  // 7: Zahlweg Bank.
  await waehlePlatzhalter(page, 'Zahlweg wählen', 'Bank');
  await expect(
    sichtbar(page, 'Der Privatanteil wird auf „Forderungen an Mitglieder“ gebucht.'),
  ).toBeVisible();

  // 8: Mitglied des Privatanteils.
  const privatMitglied = page.getByPlaceholder('Mitglied suchen (optional)');
  await privatMitglied.click();
  await page
    .getByRole('option', { name: /Testuser4/ })
    .first()
    .click();
  await expect(privatMitglied).toHaveValue(/Testuser4/);

  // 9: Privat aus- und wieder einschalten leert das Mitglied.
  const schalter = page.getByRole('switch', { name: 'Position 3 ist privat' });
  await schalter.setChecked(false, { force: true });
  await expect(sichtbar(page, 'Wiener Würstchen')).toBeVisible();
  await schalter.setChecked(true, { force: true });
  await expect(page.getByPlaceholder('Mitglied suchen (optional)')).toHaveValue('');
  await page.getByPlaceholder('Mitglied suchen (optional)').click();
  await page
    .getByRole('option', { name: /Testuser4/ })
    .first()
    .click();

  // Die Kategorie bleibt am Posten, nur die Zeilennummer verschiebt sich (Treuerabatt: Zeile 5, nach dem Privatschalten Zeile 4).
  await expect(page.getByRole('combobox', { name: 'Artikel, Kategorien, Zeile 4' })).toHaveValue(
    'Treuerabatt',
  );
  await expect(page.getByRole('combobox', { name: 'Kategorie, Kategorien, Zeile 4' })).toHaveValue(
    'Einkauf',
  );

  // 10/11: Prüfen und buchen.
  await page.getByRole('checkbox', { name: 'Weiteren Beleg erfassen' }).uncheck({ force: true });
  await page.getByRole('button', { name: 'Prüfen und buchen' }).click();
  const d = dialog(page, 'Beleg prüfen und buchen');
  await expect(d).toBeVisible();
  await expect(d.getByText(`Rechnungsnummer: ${k.nummer}`)).toBeVisible();
  await expect(d.getByText('Zahlweg: Bank, bezahlt am 03.12.2026')).toBeVisible();
  await expect(d.getByText('Teilbeleg, Privatanteil 36,07 €')).toBeVisible();
  await expect(d.getByText(/Für\s*Testuser4/)).toBeVisible();
  await expect(d.getByText('163,39 €').first()).toBeVisible();
  const negativ = d.getByRole('checkbox', { name: /wäre danach negativ/ });
  if (await negativ.count()) await negativ.check();
  await d.getByRole('button', { name: 'Buchen', exact: true }).click();

  // 12: Belegseite.
  await expect(page).toHaveURL(/\/finanzen\/belege\/(?!entwurf)[^/]+$/);
  buchungsNummer = (
    await page
      .getByText(/B-\d{4}-\d{4}/)
      .first()
      .innerText()
  ).match(/B-\d{4}-\d{4}/)![0];
  await expect(sichtbar(page, 'Teilbeleg, Privatanteil 36,07 €')).toBeVisible();
  await expect(sichtbar(page, /3\. Wiener Würstchen, 33,71 € netto/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Testuser4' }).first()).toHaveAttribute(
    'href',
    /\/mitglieder\/Testuser4$/,
  );
  await expect(sichtbar(page, 'E-Rechnung geprüft: keine Auffälligkeiten')).toBeVisible();
  await expect(sichtbar(page, 'Summe (Vereinsanteil)')).toBeVisible();
  await expect(sichtbar(page, 'Rechnungsbetrag')).toBeVisible();
  await page
    .getByRole('link', { name: /^Nr\. \d+/ })
    .first()
    .click();
  await expect(sichtbar(page, 'Forderungen an Mitglieder')).toBeVisible();
  await expect(sichtbar(page, 'Bank (Fyrst)')).toBeVisible();
  await expect(sichtbar(page, '36,07 €')).toBeVisible();

  // 13: gleiche Datei noch einmal.
  await ladeHoch(page, grosshandelXml(k));
  await expect(sichtbar(page, 'Diese Datei gibt es schon')).toBeVisible();
  await expect(sichtbar(page, 'Mögliche Dublette')).toBeVisible();
  await expect(page.getByRole('link', { name: buchungsNummer }).first()).toBeVisible();
  await verwirfEntwurf(page);
});

test('E-Rechnung hochladen (ZUGFeRD-PDF)', async ({ page }) => {
  await ladeHoch(page, await zugferdPdf(k));
  await page.getByRole('button', { name: 'Vorschau einblenden' }).click();
  await expect(page.getByRole('button', { name: 'Vorschau ausblenden' })).toBeVisible();
  const block = page.getByTestId('erechnung-block');
  await expect(block.getByText('E-Rechnung geprüft: keine Auffälligkeiten')).toBeVisible();
  await expect(page.getByLabel('Rechnungsnummer', { exact: true })).toHaveValue(k.nummer);
  await expect(page.getByLabel('Belegdatum', { exact: true })).toHaveValue('03.12.2026');
  await expect(sichtbar(page, /Differenz: 0,00 €/)).toBeVisible();
  await expect(page.getByPlaceholder('Rechnungssteller suchen')).toHaveValue(k.name);
  await expect(page.getByRole('combobox', { name: 'Kategorie, Kategorien, Zeile 1' })).toHaveValue(
    'Einkauf',
  );
  await expect(block.getByText('Mögliche Dublette')).toBeVisible();
  await expect(block.getByRole('link', { name: buchungsNummer })).toBeVisible();
  await verwirfEntwurf(page);
});

test('E-Rechnung mit Rechenfehler (CII)', async ({ page }) => {
  await ladeHoch(page, falscheSummeXml(k));
  const block = page.getByTestId('erechnung-block');
  await expect(block.getByText('Mögliche Dublette')).toBeVisible();
  await expect(block.getByText('E-Rechnung geprüft: Hinweise')).toBeVisible();
  await expect(
    block.getByText(
      'Gültige E-Rechnung. Die Abweichungen unten verhindern den Vorsteuerabzug nicht; Rechenfehler am besten beim Lieferanten korrigieren lassen.',
    ),
  ).toBeVisible();
  await expect(block.getByText('Keine gültige E-Rechnung')).toHaveCount(0);
  await expect(
    block.getByText(
      'Netto plus USt ergibt 199,46 €, die Rechnung nennt 205,46 € als Gesamtbetrag mit USt.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Prüfen und buchen' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Vorschau einblenden' })).toBeDisabled();
  await expect(block.getByText(/^BR-CO-15:/)).toBeVisible();
  await expect(block.getByText(/Gesamtbetrag mit Umsatzsteuer ist nicht/)).toBeVisible();
  await verwirfEntwurf(page);
});

test('E-Rechnung mit fehlender Steuernummer (rot)', async ({ page }) => {
  await ladeHoch(page, ohneUstIdXml(k));
  const block = page.getByTestId('erechnung-block');
  await expect(
    block.getByText(
      'Keine gültige E-Rechnung, beim Lieferanten neu anfordern. Buchen bleibt möglich, das Vorsteuer-Risiko trägst du.',
    ),
  ).toBeVisible();
  await expect(
    block.getByText('Die USt-IdNr. oder Steuernummer des Verkäufers fehlt.'),
  ).toBeVisible();
  await verwirfEntwurf(page);
});

test('E-Rechnung XRechnung (UBL) mit neuem Rechnungssteller', async ({ page }) => {
  await ladeHoch(page, xrechnungXml(k));
  const block = page.getByTestId('erechnung-block');
  await expect(block.getByText('E-Rechnung geprüft: keine Auffälligkeiten')).toBeVisible();
  await expect(block.getByText('Rechnungssteller nicht gefunden')).toBeVisible();
  await expect(
    block.getByRole('button', { name: `Rechnungssteller „${k.druckerei}“ anlegen` }),
  ).toBeVisible();
  await expect(page.getByLabel('Rechnungsnummer', { exact: true })).toHaveValue('2026-1188');
  await expect(page.getByLabel('Belegsumme (brutto)', { exact: true })).toHaveValue('133,28');
  await expect(
    sichtbar(page, /Posten: 133,28 € · Belegsumme: 133,28 € · Differenz: 0,00 €/),
  ).toBeVisible();
  await expect(block.getByText('XRECHNUNG')).toBeVisible();
  await expect(block.getByText(`USt-IdNr.: ${k.druckereiUstId}`)).toBeVisible();
  await expect(block.getByText('Steuernummer: 232/123/45678')).toBeVisible();
  await verwirfEntwurf(page);
});

test('Rechnungssteller Steuernummer bearbeiten', async ({ page }) => {
  await page.goto('finanzen/rechnungssteller');
  await page.getByRole('button', { name: `${k.name} bearbeiten` }).click();
  await expect(page.getByLabel('USt-IdNr.', { exact: true })).toHaveValue(k.ustId);
  await page.getByLabel('Steuernummer', { exact: true }).fill('E2E 123/456/78901');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText(`USt-IdNr. ${k.ustId} · Steuernr. E2E 123/456/78901`)).toBeVisible();
  await page.getByRole('button', { name: `${k.name} bearbeiten` }).click();
  await page.getByLabel('Steuernummer', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText(`USt-IdNr. ${k.ustId}`, { exact: true })).toBeVisible();
  await expect(page.getByText('Steuernr.')).toHaveCount(0);
});

test('E-Rechnung eines archivierten Rechnungsstellers: Archivierung aufheben', async ({
  page,
  request,
}) => {
  const a = api(request);
  const { id } = await a.post<{ id: string }>('/api/finanzen/rechnungssteller', {
    name: kArchiv.name,
    ustId: kArchiv.ustId,
  });
  await a.patch(`/api/finanzen/rechnungssteller/${id}`, { archiviert: true });

  await ladeHoch(page, grosshandelXml(kArchiv));
  const block = page.getByTestId('erechnung-block');
  await expect(block.getByText('Rechnungssteller archiviert')).toBeVisible();
  await expect(block.getByText('Rechnungssteller nicht gefunden')).toBeHidden();

  await block.getByRole('button', { name: 'Archivierung aufheben' }).click();
  await expect(block.getByText('Rechnungssteller archiviert')).toBeHidden();
  await expect(page.getByPlaceholder('Rechnungssteller suchen')).toHaveValue(kArchiv.name);
  await verwirfEntwurf(page);
});

test('E-Rechnung mit Pfand und Leergut', async ({ page }) => {
  await ladeHoch(page, pfandLeergutXml());
  await expect(sichtbar(page, /4 Positionen als Pfand\/Leergut erkannt/)).toBeVisible();
  await expect(sichtbar(page, /Differenz: 0,00 €/)).toBeVisible();
  await expect(sichtbar(page, 'Pfand Milchflasche')).toBeVisible();
  // Die Leergut-Zeilen sind Eingabefelder („Beschreibung, Leergut, Zeile n“): ihre Anzahl zählt.
  const leergut = page.getByLabel(/^Beschreibung, /);
  await expect(leergut.first()).toBeVisible();
  const vorher = await leergut.count();
  await page
    .getByRole('switch', { name: 'Rechnung enthält private Positionen' })
    .setChecked(true, { force: true });
  await page
    .getByRole('switch', { name: 'Position 2 ist privat' })
    .setChecked(true, { force: true });
  await expect(leergut).toHaveCount(vorher - 1);
  await page
    .getByRole('switch', { name: 'Position 2 ist privat' })
    .setChecked(false, { force: true });
  await expect(leergut).toHaveCount(vorher);
  await verwirfEntwurf(page);
});

test('Mitglied reicht E-Rechnung (XML) ein und sieht lesbare Ansicht', async ({
  browser,
  request,
  baseURL,
}) => {
  const nummer = `E2E-${Date.now()}`;
  const kennung: Kennung = { ...neueKennung(suffix()), nummer };
  const datei = { ...grosshandelXml(kennung), name: 'e2e-mitglied.xml' };
  const { context, page } = await alsBenutzer(browser, 'Testuser3', baseURL!);
  try {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('belege');
    await page.getByRole('link', { name: 'Beleg einreichen' }).first().click();
    await expect(page).toHaveURL(/\/belege\/einreichen$/);

    await page.getByLabel('Datei wählen', { exact: true }).setInputFiles(datei);
    await expect(page.getByText('Datei wird geprüft …')).toBeHidden();
    await expect(page.getByText(/E-Rechnung \(XML\)/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Original herunterladen' })).toBeVisible();

    await page.getByLabel('Betrag').fill('199,46');
    await page.getByRole('combobox', { name: 'Rechnungssteller' }).fill(kennung.name);
    await page.getByRole('button', { name: 'Einreichen' }).click();

    await expect(page).toHaveURL(/\/belege$/);
    await page.getByText(kennung.name).first().click();
    await expect(page).toHaveURL(/\/belege\/[^/]+$/);

    await expect(page.getByText('E-Rechnung geprüft: keine Auffälligkeiten')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'E-Rechnung' })).toBeVisible();
    await expect(page.getByText('EN16931', { exact: true })).toBeVisible();
    await expect(page.getByText('Rechnung', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Original herunterladen' })).toBeVisible();
    for (const text of [
      nummer,
      '03.12.2026',
      '02.12.2026',
      kennung.name,
      'Beispiel-Verein e. V.',
      'Salatgurken',
      'Einwegbecher 0,3 l (Karton à 1000 Stück)',
      'DE02120300000000202051',
    ]) {
      await expect(page.getByText(text).first()).toBeVisible();
    }
    await expect(page.getByText('199,46 €').first()).toBeVisible();
    await expect(page.getByText('keine Bildvorschau')).toHaveCount(0);
    await expect(page.getByRole('switch')).toHaveCount(0);
    await keinHorizontalScroll(page);

    await page.getByRole('button', { name: 'Zurückziehen' }).click();
    await dialog(page).getByRole('button', { name: 'Zurückziehen' }).click();
    await expect(page).toHaveURL(/\/belege$/);
    await expect(page.getByText(kennung.name)).toHaveCount(0);
  } finally {
    const a = api(request, zustandsDatei('Testuser3'));
    const liste = await a.get<{ id: string }[]>('/api/finanzen/einreichungen').catch(() => []);
    for (const e of liste) {
      if (JSON.stringify(e).includes(kennung.name))
        await a.loesche(`/api/finanzen/einreichungen/${e.id}`);
    }
    await context.close();
  }
});
