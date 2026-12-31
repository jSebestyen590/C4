import { expect, test, type Locator, type Page } from '@playwright/test';
import { api, suffix, type Api } from './helfer/api';
import { legeWareAn, raeumeWareAuf, type E2eWare } from './helfer/angebote';
import { dialog, waehle, zahlFeld } from './helfer/bedienung';
import { grosshandelXml, ladeHoch, neueKennung, type Kennung } from './helfer/eRechnung';

/**
 * E-Rechnung: Ware zuordnen, Zuordnung merken, Zuordnungen verwalten und Ware von der Belegseite bearbeiten
 * (`docs/plans/e-rechnung.md`, Prüfabläufe). Rechnungssteller, Ware und Rechnungsnummern sind je Lauf eindeutig
 * (Prefix `E2E`). Die Tests bauen aufeinander auf (die Zuordnungen aus dem ersten verwaltet der zweite) und laufen
 * deshalb nacheinander. Gebuchte Belege bleiben (GoBD); aufgeräumt werden Entwürfe, Zuordnungen, die Ware und der
 * Rechnungssteller (archiviert).
 */
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1440, height: 900 } });

const suf = suffix();
const k: Kennung = neueKennung(suf);
const nummer = (n: string): Kennung => ({ ...k, nummer: `E2E-E3-${suf}-${n}` });
let ware: E2eWare | undefined;
let rechnungsstellerId = '';

/** Kategorien der Belege sind Konten (Aufwand); hier über den Namen gefunden. */
async function belegKategorieId(a: Api, name: string): Promise<string> {
  const konten =
    await a.get<{ id: string; name: string; archiviert: boolean }[]>('/api/finanzen/konten');
  const k = konten.find((x) => x.name === name && !x.archiviert);
  if (!k) throw new Error(`Keine Kategorie „${name}“`);
  return k.id;
}

test.beforeAll(async ({ request }) => {
  const a = api(request);
  ware = await legeWareAn(a, `E2E Saft ${suf}`, []);
  await a.put(`/api/finanzen/warengruppen/${ware.warengruppeId}/kategorie`, {
    kategorieId: await belegKategorieId(a, 'Getränke'),
  });
  const rs = await a.post<{ id: string }>('/api/finanzen/rechnungssteller', {
    name: k.name,
    ustId: k.ustId,
  });
  rechnungsstellerId = rs.id;
});

test.afterAll(async ({ request }) => {
  const a = api(request);
  await raeumeAuf(a);
  await raeumeWareAuf(a, ware);
  await raeumeGebindeAuf(a);
});

/** Anzahl Untergebinde des im Lauf angelegten Gebindes „<n> x 1l Flasche“ (Gebinde sind eindeutig, daher zufällig). */
const untergebindeAnzahl = 20 + Math.floor(Math.random() * 900);

/** Löscht das im Lauf angelegte Gebinde, sonst archiviert es (best effort). */
async function raeumeGebindeAuf(a: Api): Promise<void> {
  const liste = await a.get<{ id: string; bezeichnung: string }[]>('/api/gebinde');
  for (const g of liste.filter((x) => x.bezeichnung === `${untergebindeAnzahl} x 1l Flasche`)) {
    const r = await a.loesche(`/api/gebinde/${g.id}`);
    if (!r.ok())
      await a.put(`/api/gebinde/${g.id}/archiv`, { archiviert: true }).catch(() => undefined);
  }
}

/** Verwirft übrig gebliebene Entwürfe, löscht die Zuordnungen und archiviert den Rechnungssteller. */
async function raeumeAuf(a: Api): Promise<void> {
  const belege = await a.get<{ belege: { id: string; status: string }[] }>('/api/finanzen/belege');
  for (const b of belege.belege.filter((x) => x.status === 'entwurf'))
    await a.loesche(`/api/finanzen/beleg-entwuerfe/${b.id}`);
  if (!rechnungsstellerId) return;
  const zuordnungen = await a
    .get<{ id: string }[]>(`/api/finanzen/rechnungssteller/${rechnungsstellerId}/zuordnungen`)
    .catch(() => []);
  for (const z of zuordnungen)
    await a.loesche(`/api/finanzen/rechnungssteller/${rechnungsstellerId}/zuordnungen/${z.id}`);
  await a.patch(`/api/finanzen/rechnungssteller/${rechnungsstellerId}`, { archiviert: true });
}

const sichtbar = (page: Page, text: string | RegExp): Locator =>
  page.getByText(text).filter({ visible: true }).first();

/** Knopf „Zuordnungen (n)“ in der Zeile des Rechnungsstellers dieses Laufs (innerster Container mit Name und Knopf). */
const zuordnungenKnopf = (page: Page): Locator =>
  page
    .locator('div')
    .filter({ has: page.getByText(k.name, { exact: true }) })
    .filter({ has: page.getByRole('button', { name: /^Zuordnungen/ }) })
    .last()
    .getByRole('button', { name: /^Zuordnungen/ });

async function verwirfEntwurf(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Entwurf verwerfen' }).click();
  const d = dialog(page, 'Entwurf verwerfen?');
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege$/);
}

test('E-Rechnung: Ware zuordnen, Zuordnung merken, Vorbelegung, private Position', async ({
  page,
}) => {
  // 1: Upload, vier Posten mit „Ware zuordnen“ und „Zuordnung merken“.
  await ladeHoch(page, grosshandelXml(nummer('001')));
  await expect(page.getByPlaceholder('Rechnungssteller suchen')).toHaveValue(k.name);
  await expect(page.getByLabel('Rechnungsnummer', { exact: true })).toHaveValue(
    nummer('001').nummer,
  );
  await expect(
    sichtbar(page, /Posten: 199,46 € · Belegsumme: 199,46 € · Differenz: 0,00 €/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ware zuordnen' })).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Zuordnung merken' })).toHaveCount(4);

  // 2: Dialog „Ware zuordnen“ zur Zeile „Salatgurken“.
  await page.getByRole('button', { name: 'Ware zuordnen' }).first().click();
  const d = dialog(page, 'Ware zuordnen');
  await expect(d.getByText('Salatgurken')).toBeVisible();
  await expect(d.getByText('Art.-Nr. 1001 · GTIN 4012345000011')).toBeVisible();
  await expect(d.getByText('Menge: 2,5 Kilogramm · Betrag (netto): 8,12 €')).toBeVisible();

  // 3: Ware wählen, Gebinde wird gesetzt.
  await waehle(page, 'Ware', ware!.name);
  await expect(d.getByRole('button', { name: 'Ware bearbeiten', exact: true })).toBeVisible();
  await expect(d.getByText('= 2,5 × 1l Flasche à 3,25 € (netto)')).toBeVisible();

  // 4: Zuordnen.
  await d.getByRole('button', { name: 'Zuordnen', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole('button', { name: 'Zuordnung merken' }).first()).toBeVisible();

  const waren = page.getByRole('table').filter({ hasText: 'Pfand je Gebinde' });
  await expect(page.getByRole('combobox', { name: 'Ware, Waren, Zeile 1' })).toHaveValue(
    ware!.name,
  );
  await expect(page.getByRole('combobox', { name: 'Gebinde, Waren, Zeile 1' })).toHaveValue(
    '1l Flasche',
  );
  await expect(page.getByLabel('Anzahl Gebinde, Waren, Zeile 1')).toHaveValue('2,5');
  await expect(page.getByLabel('Preis je Gebinde, Waren, Zeile 1')).toHaveValue('3,25');
  await expect(page.getByLabel('Pfand je Gebinde, Waren, Zeile 1')).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Steuersatz, Waren, Zeile 1' })).toHaveValue('7');
  await expect(waren.getByText('8,12 €').first()).toBeVisible();
  await expect(waren.getByRole('button', { name: 'Zuordnung merken' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sichtbar(page, /Differenz: 0,00 €/)).toBeVisible();

  // 5: Mineralwasser als Artikel mit Kategorie merken, übrige Posten bekommen eine Kategorie.
  const artikel = `E2E Mineralwasser ${suf}`;
  await page.getByRole('combobox', { name: 'Artikel, Kategorien, Zeile 1' }).fill(artikel);
  await waehle(page, 'Kategorie, Kategorien, Zeile 1', 'Getränke');
  await waehle(page, 'Kategorie, Kategorien, Zeile 2', 'Einkauf');
  await waehle(page, 'Kategorie, Kategorien, Zeile 3', 'Einkauf');
  await waehle(page, 'Kategorie, Kategorien, Zeile 4', 'Einkauf');
  const merkenMineral = page
    .getByRole('row', { name: /Kategorien, Zeile 1 entfernen/ })
    .getByRole('button', { name: 'Zuordnung merken' });
  await expect(merkenMineral).toHaveAttribute('aria-pressed', 'false');
  await merkenMineral.click();
  await expect(merkenMineral).toHaveAttribute('aria-pressed', 'true');

  // 6: Zahlweg Bank, Prüfen und buchen.
  await page.getByPlaceholder('Zahlweg wählen', { exact: true }).click();
  await page.getByRole('option', { name: 'Bank' }).first().click();
  await page.getByRole('checkbox', { name: 'Weiteren Beleg erfassen' }).uncheck({ force: true });
  await page.getByRole('button', { name: 'Prüfen und buchen' }).click();
  const pruefen = dialog(page, 'Beleg prüfen und buchen');
  await expect(pruefen).toBeVisible();
  await expect(pruefen.getByText('2 Zuordnungen werden gemerkt')).toBeVisible();
  await expect(pruefen.getByText(`Salatgurken → ${ware!.name} · 1l Flasche`)).toBeVisible();
  await expect(
    pruefen.getByText(`Mineralwasser 1,5 l → Artikel ${artikel} → Getränke`),
  ).toBeVisible();
  await expect(
    pruefen.getByText(
      'Beim nächsten Beleg dieses Rechnungsstellers werden die Posten daraus vorbelegt.',
    ),
  ).toBeVisible();

  // 7: Warnungen bestätigen, buchen.
  for (const warnung of await pruefen.getByRole('checkbox').all()) await warnung.check();
  await pruefen.getByRole('button', { name: 'Buchen', exact: true }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege\/(?!entwurf)[^/]+$/);
  await expect(page.getByText(/B-\d{4}-\d{4}/).first()).toBeVisible();

  // 8: Rechnungssteller-Seite zeigt zwei Zuordnungen.
  await page.goto('finanzen/rechnungssteller');
  await expect(zuordnungenKnopf(page)).toHaveText('Zuordnungen (2)');

  // 9: Zweiter Beleg wird vorbelegt.
  await ladeHoch(page, grosshandelXml(nummer('002')));
  await expect(page.getByRole('combobox', { name: 'Ware, Waren, Zeile 1' })).toHaveValue(
    ware!.name,
  );
  await expect(page.getByRole('combobox', { name: 'Gebinde, Waren, Zeile 1' })).toHaveValue(
    '1l Flasche',
  );
  await expect(page.getByLabel('Anzahl Gebinde, Waren, Zeile 1')).toHaveValue('2,5');
  await expect(page.getByLabel('Preis je Gebinde, Waren, Zeile 1')).toHaveValue('3,25');
  await expect(
    page.getByRole('table').filter({ hasText: 'Pfand je Gebinde' }).getByRole('button', {
      name: 'Zuordnung merken',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: 'Artikel, Kategorien, Zeile 1' })).toHaveValue(
    artikel,
  );
  await expect(page.getByRole('combobox', { name: 'Kategorie, Kategorien, Zeile 1' })).toHaveValue(
    'Getränke',
  );
  await expect(page.getByLabel('Anzahl, Kategorien, Zeile 1')).toHaveValue('24');
  await expect(
    page
      .getByRole('row', { name: /Kategorien, Zeile 1 entfernen/ })
      .getByRole('button', { name: 'Zuordnung merken' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page
      .getByRole('row', { name: /Wiener Würstchen/ })
      .getByRole('button', { name: 'Zuordnung merken' }),
  ).toHaveAttribute('aria-pressed', 'false');

  // 10: Position 1 privat schalten nimmt sie aus „Waren“.
  await page
    .getByRole('switch', { name: 'Rechnung enthält private Positionen' })
    .setChecked(true, { force: true });
  const privat = page.getByRole('switch', { name: 'Position 1 ist privat' });
  await privat.setChecked(true, { force: true });
  await expect(page.getByRole('combobox', { name: 'Ware, Waren, Zeile 1' })).toHaveCount(0);
  await expect(sichtbar(page, /Privatanteil: 8,69 €/)).toBeVisible();
  await expect(sichtbar(page, /Differenz: 0,00 €/)).toBeVisible();

  // 11: Wieder normal schalten.
  await privat.setChecked(false, { force: true });
  await expect(page.getByRole('combobox', { name: 'Ware, Waren, Zeile 1' })).toHaveValue(
    ware!.name,
  );
  await expect(page.getByLabel('Anzahl Gebinde, Waren, Zeile 1')).toHaveValue('2,5');
  await expect(
    page.getByRole('table').filter({ hasText: 'Pfand je Gebinde' }).getByRole('button', {
      name: 'Zuordnung merken',
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(sichtbar(page, /Differenz: 0,00 €/)).toBeVisible();

  // 12: Entwurf verwerfen.
  await verwirfEntwurf(page);
});

test('Zuordnungen eines Rechnungsstellers ansehen und löschen', async ({ page }) => {
  // 1: Dialog mit den zwei Zuordnungen.
  await page.goto('finanzen/rechnungssteller');
  await zuordnungenKnopf(page).click();
  const d = dialog(page, `Zuordnungen: ${k.name}`);
  await expect(d).toBeVisible();
  for (const spalte of ['Rechnungstext', 'Schlüssel', 'Ziel', 'Gemerkt', 'Beleg'])
    await expect(d.getByRole('columnheader', { name: spalte })).toBeVisible();
  const mineral = d.getByRole('row', { name: /Mineralwasser 1,5 l/ });
  await expect(mineral).toContainText('Art.-Nr. 2002');
  await expect(mineral).toContainText(`Artikel: E2E Mineralwasser ${suf} → Getränke`);
  const gurken = d.getByRole('row', { name: /Salatgurken/ });
  await expect(gurken).toContainText('Art.-Nr. 1001');
  await expect(gurken).toContainText(`Ware: ${ware!.name} · 1l Flasche`);
  await expect(gurken.getByRole('link', { name: 'Testuser2' })).toBeVisible();
  await expect(gurken.getByRole('link', { name: /B-\d{4}-\d{4}/ })).toBeVisible();

  // 2: Löschen fragt nach.
  await d.getByRole('button', { name: 'Zuordnung „Mineralwasser 1,5 l“ löschen' }).click();
  const frage = dialog(page, 'Zuordnung löschen?');
  await expect(frage).toBeVisible();
  await expect(
    frage.getByText(
      '„Mineralwasser 1,5 l“ (Art.-Nr. 2002) wird nicht mehr vorbelegt. Bereits gebuchte Belege bleiben unverändert.',
    ),
  ).toBeVisible();

  // 3: Bestätigen, die andere Zuordnung bleibt.
  await frage.getByRole('button', { name: 'Löschen' }).click();
  await expect(frage).toBeHidden();
  await expect(d.getByRole('row', { name: /Mineralwasser 1,5 l/ })).toHaveCount(0);
  await expect(d.getByRole('row', { name: /Salatgurken/ })).toBeVisible();

  // 4: Die letzte löschen.
  await d.getByRole('button', { name: 'Zuordnung „Salatgurken“ löschen' }).click();
  await dialog(page, 'Zuordnung löschen?').getByRole('button', { name: 'Löschen' }).click();
  await expect(d.getByText('Keine Zuordnungen gemerkt.')).toBeVisible();

  // 5: Escape schließt, der Knopf ist deaktiviert.
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await expect(zuordnungenKnopf(page)).toHaveText('Zuordnungen (0)');
  await expect(zuordnungenKnopf(page)).toBeDisabled();
});

test('Ware von der Belegseite bearbeiten, neues Gebinde anlegen', async ({ page }) => {
  const bezeichnung = `${untergebindeAnzahl} x 1l Flasche`;
  // 1-3: Upload, Rechnungssteller und Rechnungsnummer.
  await ladeHoch(page, grosshandelXml(nummer('010')));
  await expect(page.getByPlaceholder('Rechnungssteller suchen')).toHaveValue(k.name);
  await expect(page.getByLabel('Rechnungsnummer', { exact: true })).toHaveValue(
    nummer('010').nummer,
  );

  // 4-6: Ware zuordnen zur Zeile „Mineralwasser 1,5 l“.
  await page
    .getByRole('row', { name: /Mineralwasser 1,5 l/ })
    .getByRole('button', { name: 'Ware zuordnen' })
    .click();
  const zuordnen = dialog(page, 'Ware zuordnen');
  await expect(zuordnen).toBeVisible();
  await expect(zuordnen.getByLabel('Gebinde je Rechnungseinheit')).toHaveCount(0);
  await waehle(page, 'Ware', ware!.name);
  await expect(zuordnen.getByRole('combobox', { name: 'Gebinde', exact: true })).toHaveValue(
    '1l Flasche',
  );
  await expect(zuordnen.getByText('= 24 × 1l Flasche à 0,42 € (netto)')).toBeVisible();

  // 7-8: Ware bearbeiten.
  await zuordnen.getByRole('button', { name: 'Ware bearbeiten', exact: true }).click();
  const bearbeiten = dialog(page, 'Ware bearbeiten');
  await expect(bearbeiten).toBeVisible();
  await expect(bearbeiten.getByText('Gebinde', { exact: true }).first()).toBeVisible();

  // 9-13: Gebinde anlegen mit Untergebinde anlegen.
  await bearbeiten.getByRole('button', { name: 'Gebinde anlegen' }).click();
  const gebinde = dialog(page, 'Gebinde anlegen');
  await expect(gebinde).toBeVisible();
  await gebinde.getByText('Mit Untergebinde', { exact: true }).click();
  await waehle(page, 'Untergebinde', '1l Flasche');
  await zahlFeld(page, 'Anzahl Untergebinde').eingabe.fill(String(untergebindeAnzahl));
  await waehle(page, 'Verpackungseinheit', 'Kasten');
  await expect(gebinde.getByText('Bezeichnung:')).toBeVisible();
  await expect(gebinde.getByText(bezeichnung, { exact: true })).toBeVisible();
  await gebinde.getByRole('button', { name: 'Anlegen' }).click();

  // 14-15: Gebinde ist in der Ware ausgewählt, speichern.
  await expect(gebinde).toBeHidden();
  await expect(bearbeiten.getByText(bezeichnung).first()).toBeVisible();
  await bearbeiten.getByRole('button', { name: 'Speichern' }).click();
  await expect(bearbeiten).toBeHidden();

  // 16-17: Das neue Gebinde ist gesetzt, zuordnen.
  await expect(zuordnen.getByRole('combobox', { name: 'Gebinde', exact: true })).toHaveValue(
    bezeichnung,
  );
  await expect(zuordnen.getByText(`= 24 × ${bezeichnung} à 0,42 € (netto)`)).toBeVisible();
  await zuordnen.getByRole('button', { name: 'Zuordnen', exact: true }).click();
  await expect(zuordnen).toBeHidden();

  // 18: Posten mit Anzahl 24, ohne Pfand.
  const gebindeFeld = page.getByRole('combobox', { name: 'Gebinde, Waren, Zeile 1' });
  await expect(gebindeFeld).toHaveValue(bezeichnung);
  await expect(page.getByLabel('Anzahl Gebinde, Waren, Zeile 1')).toHaveValue('24');
  await expect(page.getByLabel('Preis je Gebinde, Waren, Zeile 1')).toHaveValue('0,42');
  await expect(page.getByLabel('Pfand je Gebinde, Waren, Zeile 1')).toHaveValue('');
  await expect(page.getByPlaceholder('kein Pfand').first()).toBeVisible();
  await expect(sichtbar(page, /Differenz: 0,00 €/)).toBeVisible();

  // 19-20: Gebinde wechseln und zurück ändert Anzahl und Pfand nicht.
  await waehle(page, 'Gebinde, Waren, Zeile 1', /^1l Flasche$/);
  await expect(gebindeFeld).toHaveValue('1l Flasche');
  await waehle(page, 'Gebinde, Waren, Zeile 1', bezeichnung);
  await expect(gebindeFeld).toHaveValue(bezeichnung);
  await expect(page.getByLabel('Pfand je Gebinde, Waren, Zeile 1')).toHaveValue('');
  await expect(page.getByLabel('Anzahl Gebinde, Waren, Zeile 1')).toHaveValue('24');
  await expect(sichtbar(page, /Differenz: 0,00 €/)).toBeVisible();

  // 21: Entwurf verwerfen.
  await verwirfEntwurf(page);
});
