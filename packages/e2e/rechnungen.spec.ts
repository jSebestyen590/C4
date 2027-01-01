import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { api, datumDe, datumIso, suffix, type Api } from './helfer/api';
import { dialog, erwarteMeldung, schliessenKreuz, waehle } from './helfer/bedienung';
import {
  archiviereEmpfaenger,
  E2E_MAILADRESSE,
  erwarteEntwurfGespeichert,
  legeEmpfaengerAn,
  stelleRechnung,
  waehleEmpfaenger,
} from './helfer/rechnungen';
import { rechnungsmailFinden } from './helfer/rechnungsmail';

/**
 * Ausgangsrechnungen, Stammdaten (A1 in `docs/plans/e-rechnung.md`, Prüfabläufe): Rechnungs-Einstellungen,
 * Rechnungsempfänger, Rechnung mit Freitext-Einheit stellen. Die Einstellungen bleiben danach auf gültigen Werten
 * (Musterstraße 1, 04109 Leipzig, Ansprechpartner „E2E Kontakt“), weil andere Rechnungs-Flows sie brauchen. Empfänger
 * tragen Präfix `E2E` und Suffix und werden am Ende archiviert, Entwürfe gelöscht; gestellte Rechnungen bleiben (GoBD).
 */
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1440, height: 900 } });

const s = suffix();
const empfaengerName = `E2E Empfänger A1 ${s}`;
const referenz = `E2E-REF-${s}`;
const entwurfIds: string[] = [];

test.afterAll(async ({ request }) => {
  const a = api(request);
  for (const id of entwurfIds) await a.loesche(`/api/finanzen/rechnung-entwuerfe/${id}`);
  await archiviereEmpfaenger(a, 'E2E Empfänger A1 ');
});

/** Merkt sich die Id des Entwurfs, auf den die Seite gewechselt ist. */
async function merkeEntwurf(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/finanzen\/rechnungen\/entwurf\/[^/]+$/, { timeout: 30_000 });
  const id = new URL(page.url()).pathname.split('/').pop();
  if (id) entwurfIds.push(id);
}

test('Rechnungs-Einstellungen mit Anschriftsfeldern speichern', async ({ page, request }) => {
  await page.goto('finanzen/rechnungen/einstellungen');
  const strasse = page.getByLabel('Straße und Hausnummer', { exact: true });
  const plz = page.getByLabel('PLZ', { exact: true });
  const ort = page.getByLabel('Ort', { exact: true });
  const land = page.getByLabel('Land', { exact: true });
  await expect(strasse).toBeVisible();

  // 1-2: leere Anschrift wird abgelehnt.
  await strasse.fill('');
  await plz.fill('');
  await ort.fill('');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Bitte gib die Straße an.')).toBeVisible();
  await expect(page.getByText('Bitte gib die PLZ an.')).toBeVisible();
  await expect(page.getByText('Bitte gib den Ort an.')).toBeVisible();
  await expect(page.getByText('Bitte prüfe die markierten Felder.')).toBeVisible();

  // 3: Land wird zu Großbuchstaben.
  await land.fill('d');
  await expect(land).toHaveValue('D');

  // 4-5: ungültiger Ländercode.
  await strasse.fill('Musterstraße 1');
  await plz.fill('04109');
  await ort.fill('Leipzig');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByText('Bitte gib den Ländercode mit zwei Großbuchstaben an (z. B. DE).'),
  ).toBeVisible();

  // 6: gültiges Land; 6a: Daten der Buchhaltung übernehmen (nur wenn der Posten besetzt ist).
  await land.fill('DE');
  const name = page.getByLabel('Name (optional)', { exact: true });
  const telefon = page.getByLabel('Telefon (optional)', { exact: true });
  const email = page.getByLabel('E-Mail (optional)', { exact: true });
  const uebernehmen = page.getByRole('button', { name: /^Von .* übernehmen$/ });
  if ((await uebernehmen.count()) > 0) {
    await name.fill('');
    await telefon.fill('');
    await email.fill('');
    await uebernehmen.first().click();
    const { buchhaltung } = await api(request).get<{
      buchhaltung: { name: string; telefon: string | null; email: string | null }[];
    }>('/api/finanzen/rechnung-einstellungen');
    const b = buchhaltung[0]!;
    await expect(name).toHaveValue(b.name);
    await expect(telefon).toHaveValue(b.telefon ?? '');
    await expect(email).toHaveValue(b.email ?? '');
  } else {
    await expect(page.getByText('Der Posten Buchhaltung ist derzeit nicht besetzt.')).toBeVisible();
  }

  // 7-11: Ansprechpartner:in und Absender, speichern.
  await name.fill('E2E Kontakt');
  await telefon.fill('0341 123456');
  await email.fill('kontakt@example.org');
  await page
    .getByLabel('E-Mail-Absender für Rechnungen (optional)', { exact: true })
    .fill('rechnung@example.org');
  await page.getByRole('button', { name: 'Speichern' }).click();
  // Die grüne Erfolgsmeldung verschwindet mit dem Neuladen der Einstellungen sofort wieder: per API warten.
  await expect
    .poll(
      async () =>
        (
          await api(request).get<{ kontaktName: string | null }>(
            '/api/finanzen/rechnung-einstellungen',
          )
        ).kontaktName,
    )
    .toBe('E2E Kontakt');

  // 12: nach dem Neuladen stehen die Werte da.
  await page.reload();
  await expect(strasse).toHaveValue('Musterstraße 1');
  await expect(plz).toHaveValue('04109');
  await expect(ort).toHaveValue('Leipzig');
  await expect(land).toHaveValue('DE');
  await expect(name).toHaveValue('E2E Kontakt');
  await expect(telefon).toHaveValue('0341 123456');
  await expect(email).toHaveValue('kontakt@example.org');
  await expect(
    page.getByLabel('E-Mail-Absender für Rechnungen (optional)', { exact: true }),
  ).toHaveValue('rechnung@example.org');
  await expect(page.getByLabel('Betreff (optional)')).toHaveValue(/Rechnung \{nummer\}/);
  await expect(page.getByLabel('Text (optional)', { exact: true })).toHaveValue(/^Guten Tag,/);
  await expect(page.getByText(/zuletzt geändert von Testuser2/)).toBeVisible();
  await expect(page.getByText('Bitte prüfe die markierten Felder.')).toHaveCount(0);
});

test('Rechnungsempfänger mit Anschriftsfeldern und Käuferreferenz anlegen und bearbeiten', async ({
  page,
}) => {
  await page.goto('finanzen/rechnungsempfaenger');
  await page.getByRole('button', { name: 'Empfänger anlegen' }).click();
  const d = dialog(page, 'Empfänger anlegen');

  // 2: Pflichtfelder.
  await d.getByRole('button', { name: 'Anlegen' }).click();
  for (const m of [
    'Bitte gib einen Namen ein.',
    'Bitte gib die Straße an.',
    'Bitte gib die PLZ an.',
    'Bitte gib den Ort an.',
  ])
    await expect(d.getByText(m)).toBeVisible();

  // 3-5: anlegen.
  await d.getByLabel('Name', { exact: true }).fill(empfaengerName);
  await d.getByLabel('Straße und Hausnummer', { exact: true }).fill('Hauptstraße 5');
  await d.getByLabel('PLZ', { exact: true }).fill('10115');
  await d.getByLabel('Ort', { exact: true }).fill('Berlin');
  await expect(d.getByLabel('Land', { exact: true })).toHaveValue('DE');
  await d.getByRole('textbox', { name: /Käuferreferenz/ }).fill(referenz);
  await d.getByLabel('E-Mail (optional)', { exact: true }).fill(E2E_MAILADRESSE);
  await d.getByRole('button', { name: 'Anlegen' }).click();
  await expect(d).toBeHidden();

  const bearbeiten = page.getByRole('button', { name: `${empfaengerName} bearbeiten` });
  const karte = bearbeiten.locator('../../..');
  await expect(karte).toContainText(empfaengerName);
  await expect(karte).toContainText('Hauptstraße 5');
  await expect(karte).toContainText('10115 Berlin');
  await expect(karte).toContainText(E2E_MAILADRESSE);
  await expect(karte).toContainText(`Käuferreferenz: ${referenz}`);
  await expect(karte).not.toContainText('DE');

  // 6-7: bearbeiten, Land Österreich, Käuferreferenz entfernen.
  await bearbeiten.click();
  const e = dialog(page, 'Empfänger bearbeiten');
  await expect(e.getByLabel('Name', { exact: true })).toHaveValue(empfaengerName);
  await expect(e.getByLabel('Straße und Hausnummer', { exact: true })).toHaveValue('Hauptstraße 5');
  await expect(e.getByLabel('PLZ', { exact: true })).toHaveValue('10115');
  await expect(e.getByLabel('Ort', { exact: true })).toHaveValue('Berlin');
  await expect(e.getByLabel('Land', { exact: true })).toHaveValue('DE');
  await expect(e.getByRole('textbox', { name: /Käuferreferenz/ })).toHaveValue(referenz);
  await expect(e.getByLabel('E-Mail (optional)', { exact: true })).toHaveValue(E2E_MAILADRESSE);
  await e.getByLabel('Land', { exact: true }).fill('AT');
  await e.getByLabel('PLZ', { exact: true }).fill('1010');
  await e.getByLabel('Ort', { exact: true }).fill('Wien');
  await e.getByRole('textbox', { name: /Käuferreferenz/ }).fill('');
  await e.getByRole('button', { name: 'Speichern' }).click();
  await expect(e).toBeHidden();
  await expect(karte).toContainText('1010 Wien');
  await expect(karte).toContainText('AT');
  await expect(karte).not.toContainText('Käuferreferenz:');

  // 8: zurück auf Deutschland mit Käuferreferenz.
  await bearbeiten.click();
  await e.getByLabel('Land', { exact: true }).fill('DE');
  await e.getByLabel('PLZ', { exact: true }).fill('10115');
  await e.getByLabel('Ort', { exact: true }).fill('Berlin');
  await e.getByRole('textbox', { name: /Käuferreferenz/ }).fill(referenz);
  await e.getByRole('button', { name: 'Speichern' }).click();
  await expect(e).toBeHidden();
  await expect(karte).toContainText('10115 Berlin');
  await expect(karte).toContainText(`Käuferreferenz: ${referenz}`);
  await expect(karte).not.toContainText('AT');

  // 9-11: in der Rechnung als neuen Empfänger anlegen oder den vorhandenen wählen.
  await page.goto('finanzen/rechnungen/neu');
  const feld = page.getByPlaceholder('Mitglied oder externen Empfänger suchen');
  await feld.click();
  await feld.fill('E2E Empf');
  await expect(page.getByRole('option', { name: empfaengerName })).toBeVisible();
  await page.getByRole('option', { name: '„E2E Empf“ als neuen Empfänger anlegen' }).click();
  const neu = dialog(page, 'Empfänger anlegen');
  await expect(neu.getByLabel('Name', { exact: true })).toHaveValue('E2E Empf');
  await neu.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(neu).toBeHidden();
  await waehleEmpfaenger(page, empfaengerName);
  await merkeEntwurf(page);
  await expect(page.getByText('Hauptstraße 5').first()).toBeVisible();
  await expect(page.getByText(/10115 Berlin/).first()).toBeVisible();
});

test('Rechnung mit Freitext-Einheit und Käuferreferenz stellen', async ({ page, request }) => {
  const name = `E2E Empfänger A1 Rechnung ${s}`;
  const ref = `E2E-REF-R-${s}`;
  await legeEmpfaengerAn(api(request), { name, kaeuferreferenz: ref });

  await page.goto('finanzen/rechnungen/neu');
  await waehleEmpfaenger(page, name);
  await merkeEntwurf(page);
  await page.getByRole('textbox', { name: /Leistungsdatum/ }).fill(datumDe(datumIso()));
  await page.getByLabel('Betreff', { exact: true }).fill('E2E Rechnung Einheit');
  await page.getByRole('radiogroup', { name: 'Preise sind' }).getByText('Brutto').click();

  /** Füllt eine Freitext-Zeile (Zeile `nr`, 1-basiert); die erste Eingabe legt die Zeile an. */
  const zeile = async (nr: number, text: string, anzahl: string, preis: string, satz: string) => {
    await page.getByRole('textbox', { name: 'Text, Freitext, neue Zeile', exact: true }).fill(text);
    const z = `Freitext, Zeile ${nr}`;
    await page.getByRole('textbox', { name: `Anzahl, ${z}`, exact: true }).fill(anzahl);
    await page.getByRole('textbox', { name: `Einzelpreis, ${z}`, exact: true }).fill(preis);
    await page.getByRole('combobox', { name: `Steuersatz, ${z}`, exact: true }).click();
    await page.getByRole('option', { name: satz, exact: true }).click();
    await page.getByRole('combobox', { name: `Erlös-Kategorie, ${z}`, exact: true }).click();
    await page.getByRole('option').first().click();
  };
  await zeile(1, 'E2E Aufbauhilfe', '3', '19,99', '19');
  await waehle(page, 'Einheit, Freitext, Zeile 1', 'Stunde');
  await zeile(2, 'E2E Pauschale', '1', '0,16', '7');

  // 7: Auswahlen.
  const steuer = page.getByRole('combobox', { name: 'Steuersatz, Freitext, Zeile 1', exact: true });
  await steuer.click();
  await expect(page.getByRole('option')).toHaveText(['19', '7']);
  await page.keyboard.press('Escape');
  const einheit = page.getByRole('combobox', { name: 'Einheit, Freitext, Zeile 1', exact: true });
  await einheit.click();
  await expect(page.getByRole('option')).toHaveText([
    'Stück',
    'Liter',
    'Kilogramm',
    'Stunde',
    'Tag',
    'Pauschale',
    'Kasten',
  ]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox', { name: /^Einheit, Waren/ })).toHaveCount(0);
  await expect(page.getByText('60,13 €').first()).toBeVisible();

  // 8: Autosave, Neuladen.
  await erwarteEntwurfGespeichert(page);
  await page.reload();
  await expect(
    page.getByRole('combobox', { name: 'Einheit, Freitext, Zeile 1', exact: true }),
  ).toHaveValue('Stunde');
  await expect(page.getByText('60,13 €').first()).toBeVisible();

  // 9: stellen.
  await page.getByRole('button', { name: 'Prüfen und stellen' }).click();
  const d = dialog(page);
  await expect(d).toBeVisible();
  for (const haken of await d.getByRole('checkbox').all()) await haken.check();
  await d.getByRole('button', { name: 'Rechnung stellen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/rechnungen\/(?!entwurf|neu)[^/]+$/);
  await expect(page.getByRole('heading', { level: 2, name: /^Rechnung \S+/ })).toBeVisible();
  await expect(
    page
      .getByText(/^gestellt$/i)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(page.getByText('Hauptstraße 5').filter({ visible: true }).first()).toBeVisible();
  await expect(
    page
      .getByText(/10115 Berlin/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(page.getByText(`Ihre Referenz: ${ref}`)).toBeVisible();
  await expect(page.getByText('E2E Aufbauhilfe').filter({ visible: true }).first()).toBeVisible();
  await expect(
    page.getByText('Stunde', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('60,13 €').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('E-Rechnung (ZUGFeRD)')).toBeVisible();
  await expect(page.getByRole('button', { name: 'PDF erzeugen' })).toHaveCount(0);
  // Saved under a readable name, and the PDF carries the e-invoice XML as attachment.
  const pdfKnopf = page.getByRole('button', { name: 'PDF herunterladen' });
  await expect(pdfKnopf).toBeEnabled();
  const [pdf] = await Promise.all([page.waitForEvent('download'), pdfKnopf.click()]);
  expect(pdf.suggestedFilename()).toMatch(/^Rechnung-.+\.pdf$/);
  expect(readFileSync(await pdf.path()).includes('factur-x.xml')).toBe(true);
  const xmlKnopf = page.getByRole('button', { name: 'XML herunterladen' });
  await expect(xmlKnopf).toBeEnabled();
  const [xml] = await Promise.all([page.waitForEvent('download'), xmlKnopf.click()]);
  expect(xml.suggestedFilename()).toMatch(/^Rechnung-.+\.xml$/);
});

test('Rechnung stellen und stornieren (ZUGFeRD)', async ({ page, request }) => {
  const name = `E2E Empfänger A1 Storno ${s}`;
  await legeEmpfaengerAn(api(request), { name });

  await page.goto('finanzen/rechnungen/neu');
  await waehleEmpfaenger(page, name);
  await merkeEntwurf(page);
  await page.getByRole('textbox', { name: /Leistungsdatum/ }).fill(datumDe(datumIso()));
  await page.getByLabel('Betreff', { exact: true }).fill('E2E ZUGFeRD Test');
  await page.getByRole('radiogroup', { name: 'Preise sind' }).getByText('Brutto').click();
  await page
    .getByRole('textbox', { name: 'Text, Freitext, neue Zeile', exact: true })
    .fill('E2E Aufbauhilfe');
  const z = 'Freitext, Zeile 1';
  await page.getByRole('textbox', { name: `Anzahl, ${z}`, exact: true }).fill('1,5');
  await page.getByRole('textbox', { name: `Einzelpreis, ${z}`, exact: true }).fill('25,00');
  await page.getByRole('combobox', { name: `Steuersatz, ${z}`, exact: true }).click();
  await page.getByRole('option', { name: '19', exact: true }).click();
  await page.getByRole('combobox', { name: `Erlös-Kategorie, ${z}`, exact: true }).click();
  await page.getByRole('option').first().click();
  await waehle(page, `Einheit, ${z}`, 'Stunde');

  await page.getByRole('button', { name: 'Prüfen und stellen' }).click();
  const d = dialog(page);
  await expect(d).toBeVisible();
  for (const haken of await d.getByRole('checkbox').all()) await haken.check();
  await d.getByRole('button', { name: 'Rechnung stellen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/rechnungen\/(?!entwurf|neu)[^/]+$/);
  const kopf = page.getByRole('heading', { level: 2, name: /^Rechnung \S+/ });
  await expect(kopf).toBeVisible();
  const nummer = ((await kopf.textContent()) ?? '').replace(/^Rechnung\s+/, '').trim();
  await expect(page.getByText('E-Rechnung (ZUGFeRD)')).toBeVisible();

  /** Lädt PDF und XML über die Buttons und prüft Dateinamen und Inhalt. */
  const pruefeDownloads = async (datei: string, typeCode: string): Promise<string> => {
    const [pdf] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'PDF herunterladen' }).click(),
    ]);
    expect(pdf.suggestedFilename()).toBe(`${datei}.pdf`);
    expect(readFileSync(await pdf.path()).includes('factur-x.xml')).toBe(true);
    const [xml] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'XML herunterladen' }).click(),
    ]);
    expect(xml.suggestedFilename()).toBe(`${datei}.xml`);
    const inhalt = readFileSync(await xml.path(), 'utf8');
    expect(inhalt).toContain(`<ram:TypeCode>${typeCode}</ram:TypeCode>`);
    return inhalt;
  };
  await pruefeDownloads(`Rechnung-${nummer}`, '380');

  // Stornieren.
  await page.getByRole('button', { name: 'Stornorechnung' }).click();
  const s1 = dialog(page);
  await s1.getByLabel('Begründung').fill('E2E Test Storno');
  await s1.getByRole('button', { name: 'Stornorechnung erstellen' }).click();
  const stornoKopf = page.getByRole('heading', { level: 2, name: /^Stornorechnung \d/ });
  await expect(stornoKopf).toBeVisible();
  const stornoNr = ((await stornoKopf.textContent()) ?? '')
    .replace(/^Stornorechnung\s+/, '')
    .trim();
  expect(stornoNr).not.toBe(nummer);
  await expect(
    page.getByText(`Stornorechnung zu Rechnung ${nummer} vom`).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText('Grund: E2E Test Storno').filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('E-Rechnung (ZUGFeRD)')).toBeVisible();
  const stornoXml = await pruefeDownloads(`Stornorechnung-${stornoNr}`, '381');
  expect(stornoXml).toContain(`<ram:IssuerAssignedID>${nummer}</ram:IssuerAssignedID>`);
});

// Versand: Die Mail geht auf dev wirklich an die eingegebenen Adressen, deshalb nur an das dev-Postfach (docs/e2e.md).
let versandRechnung: { id: string; nummer: string } | undefined;

test('Rechnung per Mail senden', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Empfänger A1 Versand ${s}`;
  const empfaengerId = await legeEmpfaengerAn(a, { name });
  const rechnung = await stelleRechnung(a, empfaengerId, `E2E Versand ${s}`);
  versandRechnung = rechnung;
  const nr = rechnung.nummer;

  await page.goto(`finanzen/rechnungen/${rechnung.id}`);
  // Vorbedingung: Das PDF entsteht im Browser (Button „PDF erzeugen“).
  await page.getByRole('button', { name: 'PDF erzeugen' }).click();
  await expect(page.getByRole('button', { name: 'PDF herunterladen' })).toBeVisible({
    timeout: 30_000,
  });
  // 1
  await expect(page.getByRole('heading', { level: 4, name: 'Versand' })).toBeVisible();
  await expect(page.getByText('Noch nicht versendet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Als versendet markieren' })).toBeVisible();

  // 2-3
  await page.getByRole('button', { name: 'Per Mail senden' }).click();
  const d = dialog(page, `Rechnung ${nr} per Mail senden`);
  await expect(d).toBeVisible();
  await expect(d.getByText(`Von: Verein „C4“ e.V. <${E2E_MAILADRESSE}>`)).toBeVisible();
  await expect(d.getByText(E2E_MAILADRESSE, { exact: true })).toBeVisible();
  await expect(d.getByLabel('Betreff', { exact: true })).toHaveValue(`Rechnung ${nr}`);
  const nachricht = d.getByLabel('Nachricht', { exact: true });
  await expect(nachricht).toHaveValue(new RegExp(`${nr}[\\s\\S]*50,00`));
  await expect(d.getByText(`Rechnung-${nr}.pdf`)).toBeVisible();

  const an = d.getByRole('combobox', { name: 'An', exact: true });
  const cc = d.getByRole('combobox', { name: 'CC (optional)', exact: true });

  // 4: ungültige Adresse
  await an.fill('xyz');
  await an.press('Tab');
  await expect(d.getByText('Keine gültige E-Mail-Adresse: xyz')).toBeVisible();
  await an.press('Backspace');
  await expect(d.getByText('Keine gültige E-Mail-Adresse: xyz')).toBeHidden();

  // 5: vorbelegten Empfänger entfernen, dev-Postfach mit Komma eingeben
  await an.click();
  await an.press('Backspace');
  await expect(d.getByText(E2E_MAILADRESSE, { exact: true })).toBeHidden();
  await an.fill(`${E2E_MAILADRESSE},`);
  await expect(d.getByText(E2E_MAILADRESSE, { exact: true })).toBeVisible();
  await expect(an).toHaveValue('');
  await expect(cc).toHaveValue('');
  await nachricht.fill(`${await nachricht.inputValue()}\nE2E Versandtest`);

  // 5a: CC mit Trennern, ohne Duplikat (nur Chips, wird nie gesendet)
  await cc.fill('a@example.org; B@example.org a@EXAMPLE.org');
  await expect(d.getByText('a@example.org', { exact: true })).toHaveCount(1);
  await expect(d.getByText('B@example.org', { exact: true })).toHaveCount(1);
  // Das letzte Stück ohne Trenner bleibt im Feld; beim Verlassen wird es als Duplikat verworfen.
  await expect(cc).toHaveValue('a@EXAMPLE.org');
  await cc.press('Tab');
  await expect(cc).toHaveValue('');
  await expect(d.getByText('a@example.org', { exact: true })).toHaveCount(1);
  await cc.click();
  await cc.press('Backspace');
  await cc.press('Backspace');
  await expect(d.getByText(/@example\.org/)).toHaveCount(0);

  // 5b: ohne Trenner bleibt der Text im Feld, nach Fokusverlust wird er zum Chip
  await an.fill('x@example.org');
  await expect(an).toHaveValue('x@example.org');
  await expect(d.getByText('x@example.org', { exact: true })).toHaveCount(0);
  await an.press('Tab');
  await expect(d.getByText('x@example.org', { exact: true })).toBeVisible();
  await an.click();
  await an.press('Backspace');
  await expect(d.getByText('x@example.org', { exact: true })).toBeHidden();

  // 5c: eingefügte Liste mit Zeilenumbrüchen
  await cc.fill('c@example.org;');
  await expect(d.getByText('c@example.org', { exact: true })).toBeVisible();
  await cc.click();
  await cc.evaluate((el) => {
    const daten = new DataTransfer();
    daten.setData('text/plain', 'c@example.org\nd@example.org\nC@example.org');
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: daten, bubbles: true, cancelable: true }),
    );
  });
  await expect(d.getByText('c@example.org', { exact: true })).toHaveCount(1);
  await expect(d.getByText('d@example.org', { exact: true })).toBeVisible();
  await expect(cc).toHaveValue('');
  await cc.click();
  await cc.press('Backspace');
  await cc.press('Backspace');
  await expect(d.getByText(/@example\.org/)).toHaveCount(0);
  await expect(d.getByText(E2E_MAILADRESSE, { exact: true })).toBeVisible();

  // 6: Vorschau, nur das dev-Postfach darf drinstehen
  await d.getByRole('button', { name: 'Vorschau' }).click();
  await expect(d.getByRole('button', { name: 'Senden' })).toBeVisible();
  await expect(d.getByText('CC', { exact: true })).toHaveCount(0);
  await expect(d.getByText(E2E_MAILADRESSE, { exact: true })).toBeVisible();
  await expect(d.getByText('example.org')).toHaveCount(0);
  await expect(d.getByText(`Rechnung ${nr}`, { exact: true })).toBeVisible();
  await expect(d.getByText('E2E Versandtest')).toBeVisible();
  await expect(d.getByText(`Rechnung-${nr}.pdf`)).toBeVisible();

  // 7: zurück (Eingaben bleiben), wieder Vorschau, senden
  await d.getByRole('button', { name: 'Zurück' }).click();
  await expect(d.getByText(E2E_MAILADRESSE, { exact: true })).toBeVisible();
  await d.getByRole('button', { name: 'Vorschau' }).click();
  await expect(d.getByText('example.org')).toHaveCount(0);
  await d.getByRole('button', { name: 'Senden' }).click();

  await erwarteMeldung(page, 'Rechnung gesendet');
  await expect(d).toBeHidden();
  await expect(page.getByText('versendet', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Mail', { exact: true })).toBeVisible();
  await expect(page.getByText('Von: Testuser2')).toBeVisible();
  await expect(page.getByText(`An: ${E2E_MAILADRESSE}`)).toBeVisible();
  await expect(page.getByText(`Betreff: Rechnung ${nr}`)).toBeVisible();
  await expect(page.getByText('Nachricht anzeigen')).toBeAttached();
  await expect(page.getByText('Fehler', { exact: true })).toHaveCount(0);

  // Im dev-Postfach: Mail mit dem Header der Rechnung, nur an das dev-Postfach
  const mail = await rechnungsmailFinden(rechnung.id);
  expect(mail, 'Mail mit X-C4-Rechnungsversand im dev-Postfach').not.toBeNull();
  const kopf = (mail?.quelle ?? '').split(/\r?\n\r?\n/)[0] ?? '';
  expect(kopf).toMatch(new RegExp(`^To: ${E2E_MAILADRESSE}$`, 'm'));
  expect(kopf).not.toMatch(/^Cc:/im);
  expect(kopf).toMatch(new RegExp(`^Subject: Rechnung ${nr}$`, 'm'));
});

/**
 * Eine gestellte E2E-Rechnung mit PDF. Gestellte Rechnungen bleiben (GoBD), deshalb wird eine vorhandene
 * wiederverwendet; nur ohne eine legt die Spec eine an.
 */
async function rechnungMitPdf(page: Page, a: Api): Promise<{ id: string; nummer: string }> {
  const { rechnungen } = await a.get<{
    rechnungen: {
      id: string;
      nummer: string;
      status: string;
      istStorno: boolean;
      empfaengerName: string | null;
    }[];
  }>('/api/finanzen/rechnungen');
  for (const r of rechnungen.filter(
    (x) => x.status === 'gestellt' && !x.istStorno && x.empfaengerName?.startsWith('E2E '),
  )) {
    const detail = await a.get<{ datei: unknown }>(`/api/finanzen/rechnungen/${r.id}`);
    if (detail.datei) return r;
  }
  const empfaengerId = await legeEmpfaengerAn(a, { name: `E2E Empfänger A1 Dialog ${s}` });
  const neu = await stelleRechnung(a, empfaengerId, `E2E Dialog ${s}`);
  await page.goto(`finanzen/rechnungen/${neu.id}`);
  await page.getByRole('button', { name: 'PDF erzeugen' }).click();
  await expect(page.getByRole('button', { name: 'PDF herunterladen' })).toBeVisible({
    timeout: 30_000,
  });
  return neu;
}

test('Mail-Dialog Rückfrage', async ({ page, request }) => {
  const rechnung = await rechnungMitPdf(page, api(request));
  // Es wird nie gesendet: ein Versand wird abgefangen und lässt den Test scheitern.
  let gesendet = 0;
  await page.route('**/api/finanzen/rechnungen/*/versand', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    gesendet++;
    await route.abort();
  });

  await page.goto('finanzen/rechnungen');
  // Die Liste kann mehrere Layouts tragen; geöffnet wird per Link (für „Zurück“ im Browser).
  await page
    .locator(`a[href$="/finanzen/rechnungen/${rechnung.id}"]`)
    .filter({ visible: true })
    .first()
    .click();
  const url = new RegExp(`/finanzen/rechnungen/${rechnung.id}$`);
  await expect(page).toHaveURL(url);

  const oeffnen = () => page.getByRole('button', { name: 'Per Mail senden' }).click();
  const d = dialog(page, `Rechnung ${rechnung.nummer} per Mail senden`);
  const frage = dialog(page, 'Eingabe verwerfen?');
  const nachricht = d.getByLabel('Nachricht', { exact: true });

  await oeffnen();
  await expect(nachricht).not.toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await oeffnen();
  await expect(nachricht).not.toHaveValue('');
  const text = `${await nachricht.inputValue()}\nE2E Ergänzung`;
  await nachricht.fill(text);

  const wege: [string, () => Promise<void>][] = [
    ['X', () => schliessenKreuz(d).click()],
    ['Escape', () => page.keyboard.press('Escape')],
    ['Abbrechen', () => d.getByRole('button', { name: 'Abbrechen' }).click()],
    ['Klick daneben', () => page.mouse.click(5, 450)],
  ];
  for (const [weg, schliesse] of wege) {
    await schliesse();
    await expect(frage, weg).toBeVisible();
    await frage.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(frage, weg).toHaveCount(0);
    await expect(nachricht, weg).toHaveValue(text);
  }
  await page.keyboard.press('Escape');
  await expect(frage).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(frage).toHaveCount(0);
  await expect(d).toBeVisible();
  await expect(nachricht).toHaveValue(text);

  await page.goBack();
  await expect(frage).toBeVisible();
  await frage.getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(frage).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await expect(nachricht).toHaveValue(text);

  await d.getByRole('button', { name: 'Abbrechen' }).click();
  await frage.getByRole('button', { name: 'Verwerfen', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/finanzen\/rechnungen$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(gesendet).toBe(0);
});

test('Rechnung als versendet markieren', async ({ page, request }) => {
  const a = api(request);
  if (!versandRechnung) {
    const empfaengerId = await legeEmpfaengerAn(a, { name: `E2E Empfänger A1 Markiert ${s}` });
    versandRechnung = await stelleRechnung(a, empfaengerId, `E2E Markiert ${s}`);
  }
  const { id, nummer } = versandRechnung;
  await page.goto(`finanzen/rechnungen/${id}`);
  const erzeugen = page.getByRole('button', { name: 'PDF erzeugen' });
  if (await erzeugen.isVisible()) await erzeugen.click();
  await expect(page.getByRole('button', { name: 'PDF herunterladen' })).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole('button', { name: 'Als versendet markieren' }).click();
  const d = dialog(page, `Rechnung ${nummer} als versendet markieren`);
  await expect(d).toBeVisible();
  await d.getByLabel('Notiz (optional)').fill('E2E selbst verschickt');
  await d.getByRole('button', { name: 'Als versendet markieren' }).click();

  await expect(d).toBeHidden();
  await expect(page.getByText('versendet', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Von: Testuser2')).toHaveCount(2);
  await expect(page.getByText('Notiz: E2E selbst verschickt')).toBeVisible();
  // Der Selbst-Eintrag steht über dem Mail-Eintrag (neuester zuerst).
  const badges = page.locator('main').getByText(/^(Selbst versendet|Mail)$/);
  await expect(badges.first()).toHaveText('Selbst versendet');
});
