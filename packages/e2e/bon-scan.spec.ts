import { expect, test, type Locator, type Page } from '@playwright/test';
import { jpegDatei } from './helfer/testbild';

// Kleinstes gültiges PDF (eine leere Seite) für die Variante „PDF“.
const PDF = Buffer.from(
  '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n' +
    'trailer<</Root 1 0 R/Size 4>>\n%%EOF\n',
  'latin1',
);

/** Öffnet die Einreichen-Seite. Ohne `getUserMedia` fällt der Bon-Scanner auf die Kamera-App-Eingabe zurück. */
async function oeffneEinreichen(page: Page, ohneKamera = false): Promise<void> {
  if (ohneKamera) {
    await page.addInitScript(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator.mediaDevices as any).getUserMedia = undefined;
    });
  }
  await page.goto('belege/einreichen');
  await expect(page.getByRole('button', { name: 'Datei wählen' })).toBeVisible();
}

/** Zieht den Eckgriff unten rechts des sichtbaren Zuschnitt-Rahmens nach innen (react-image-crop kennt keine Rollen). */
async function ziehEcke(bereich: Locator): Promise<void> {
  const griff = bereich.locator('.ReactCrop__drag-handle.ord-se');
  await expect(griff).toBeVisible();
  const box = (await griff.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await griff.page().mouse.move(x, y);
  await griff.page().mouse.down();
  await griff.page().mouse.move(x - 80, y - 80, { steps: 5 });
  await griff.page().mouse.up();
}

const zuschnittDialog = (page: Page) => page.getByRole('dialog', { name: 'Abschnitt zuschneiden' });

test.describe('Bon-Scan', () => {
  test('Langen Bon scannen und hochladen (Fallback ohne Kamera)', async ({ page }) => {
    await oeffneEinreichen(page, true);

    await page.getByRole('button', { name: 'Langen Bon scannen' }).click();
    const scanner = page.getByRole('dialog').first();
    await expect(
      scanner.getByText('Kein Kamerazugriff – du nimmst jeden Abschnitt mit der Kamera-App auf.'),
    ).toBeVisible();
    await expect(scanner.getByRole('button', { name: 'Fertig (0)' })).toBeVisible();

    const aufnahme = scanner.getByLabel('Abschnitt aufnehmen');
    for (const n of [1, 2, 3]) {
      await aufnahme.setInputFiles(await jpegDatei(page, 600, 900, `E2E-abschnitt-${n}.jpg`));
      await expect(scanner.getByRole('button', { name: `Fertig (${n})` })).toBeVisible();
    }

    // Abschnitt 2 löschen, neu hinzufügen.
    await scanner.getByRole('button', { name: 'Abschnitt 2 ansehen' }).click();
    await page
      .getByRole('dialog', { name: 'Abschnitt 2' })
      .getByRole('button', { name: 'Löschen' })
      .click();
    await expect(scanner.getByRole('button', { name: 'Fertig (2)' })).toBeVisible();
    await aufnahme.setInputFiles(await jpegDatei(page, 600, 900, 'E2E-abschnitt-4.jpg'));
    await expect(scanner.getByRole('button', { name: 'Fertig (3)' })).toBeVisible();

    // Abschnitt 1 zuschneiden, erneut öffnen (vorbelegt), abbrechen, Ansicht schließen.
    await scanner.getByRole('button', { name: 'Abschnitt 1 ansehen' }).click();
    const ansicht = page.getByRole('dialog', { name: 'Abschnitt 1' });
    await ansicht.getByRole('button', { name: 'Zuschneiden' }).click();
    await expect(zuschnittDialog(page)).toBeVisible();
    await ziehEcke(zuschnittDialog(page));
    await zuschnittDialog(page).getByRole('button', { name: 'Übernehmen' }).click();
    await expect(zuschnittDialog(page)).toBeHidden();
    await ansicht.getByRole('button', { name: 'Zuschneiden' }).click();
    await expect(zuschnittDialog(page)).toBeVisible();
    await zuschnittDialog(page).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(zuschnittDialog(page)).toBeHidden();
    await ansicht.locator('button.mantine-Modal-close').click();
    await expect(ansicht).toBeHidden();

    await scanner.getByRole('button', { name: 'Fertig (3)' }).click();
    await expect(scanner.getByText('Abschnitt 2 von 3')).toBeVisible();

    // Inline zuschneiden: Checkbox vorher angehakt, danach wieder leer.
    const bestaetigung = scanner.getByLabel(
      'Der Bon ist vollständig und lesbar (jede Zeile mindestens einmal zu sehen).',
    );
    const uebernehmen = scanner.getByRole('button', { name: 'Übernehmen', exact: true });
    await expect(uebernehmen).toBeDisabled();
    await bestaetigung.check();
    const abschnitt2 = scanner.getByText('Abschnitt 2 von 3').locator('..');
    await abschnitt2.getByRole('button', { name: 'Zuschneiden' }).click();
    await expect(scanner.getByRole('button', { name: 'Zuschneiden', disabled: true })).toHaveCount(
      2,
    );
    await ziehEcke(abschnitt2);
    await abschnitt2.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(abschnitt2.getByRole('button', { name: 'Zuschneiden' })).toBeVisible();
    await expect(bestaetigung).not.toBeChecked();
    await expect(uebernehmen).toBeDisabled();

    await bestaetigung.check();
    await uebernehmen.click();

    await expect(scanner).toBeHidden({ timeout: 60_000 });
    await expect(page.getByText(/^Bon-Scan_\d{4}-\d{2}-\d{2}\.pdf$/)).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole('button', { name: 'Andere Datei' })).toBeVisible();
    // Die Vorschau zeigt alle 3 PDF-Seiten untereinander.
    for (const n of [1, 2, 3])
      await expect(page.getByRole('img', { name: `Seite ${n} von 3` })).toBeVisible();
    await page.getByRole('button', { name: 'Entfernen' }).click();
    await expect(page.getByRole('button', { name: 'Datei wählen' })).toBeVisible();
  });

  test('Foto aufnehmen und zuschneiden', async ({ page }) => {
    await oeffneEinreichen(page);
    const hinweis = page.getByText(
      'Schneide den Beleg zu, falls nötig. Der ganze Beleg muss lesbar bleiben.',
    );
    const entfernen = page.getByRole('button', { name: 'Entfernen' });
    const auswahl = page.getByRole('button', { name: 'Datei wählen' });

    // Foto aufnehmen mit Zuschnitt.
    await page
      .getByLabel('Foto aufnehmen')
      .setInputFiles(await jpegDatei(page, 800, 600, 'E2E-foto.jpg'));
    await expect(hinweis).toBeVisible();
    await ziehEcke(zuschnittDialog(page));
    await zuschnittDialog(page).getByRole('button', { name: 'Übernehmen' }).click();
    await expect(page.getByText('E2E-foto_zugeschnitten.jpg')).toBeVisible({ timeout: 30_000 });
    await entfernen.click();
    await expect(auswahl).toBeVisible();

    // Ohne Zuschnitt: Originaldatei.
    await page
      .getByLabel('Foto aufnehmen')
      .setInputFiles(await jpegDatei(page, 800, 600, 'E2E-foto.jpg'));
    await expect(hinweis).toBeVisible();
    await zuschnittDialog(page).getByRole('button', { name: 'Übernehmen' }).click();
    await expect(page.getByText('E2E-foto.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
    await entfernen.click();
    await expect(auswahl).toBeVisible();

    // Abbrechen: kein Upload.
    await page
      .getByLabel('Foto aufnehmen')
      .setInputFiles(await jpegDatei(page, 800, 600, 'E2E-foto.jpg'));
    await expect(hinweis).toBeVisible();
    await zuschnittDialog(page).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(hinweis).toBeHidden();
    await expect(auswahl).toBeVisible();
    await expect(entfernen).toHaveCount(0);

    // Datei wählen mit Bild: gleicher Zuschnitt-Dialog.
    await page
      .getByLabel('Datei wählen')
      .setInputFiles(await jpegDatei(page, 800, 600, 'E2E-foto.jpg'));
    await expect(hinweis).toBeVisible();
    await zuschnittDialog(page).getByRole('button', { name: 'Übernehmen' }).click();
    await expect(page.getByText('E2E-foto.jpg', { exact: true })).toBeVisible({ timeout: 30_000 });
    await entfernen.click();
    await expect(auswahl).toBeVisible();

    // PDF: kein Zuschnitt-Dialog, direkter Upload.
    await page
      .getByLabel('Datei wählen')
      .setInputFiles({ name: 'E2E-beleg.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(page.getByText('E2E-beleg.pdf', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(hinweis).toBeHidden();
    await entfernen.click();
    await expect(auswahl).toBeVisible();
  });
});
