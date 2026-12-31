import { expect, test, type Page } from '@playwright/test';
import { api, suffix } from './helfer/api';
import { bestaetigen, keinHorizontalScroll, meldungenSchliessen } from './helfer/bedienung';
import { jpegDatei } from './helfer/testbild';
import { beobachteConsole, schriftVerstoesse, touchVerstoesse } from './pruefungen';

function idAusUrl(page: Page): string {
  const m = /\/anleitungen\/([^/]+)/.exec(new URL(page.url()).pathname);
  if (!m || m[1] === 'neu') throw new Error(`Keine Anleitungs-ID in ${page.url()}`);
  return m[1]!;
}

async function aktion(page: Page, eintrag: string): Promise<void> {
  await page.getByRole('button', { name: 'Aktionen' }).first().click();
  await page.getByRole('menuitem', { name: eintrag }).click();
}

test('Anleitung mit Bildern anlegen und bearbeiten', async ({ page, request }) => {
  const titel = `E2E Bar aufbauen ${suffix()}`;
  const konsole = beobachteConsole(page);
  const fehler: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 400)
      fehler.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`);
  });
  let id: string | undefined;
  try {
    // 1-5: anlegen
    await page.goto('anleitungen');
    await expect(
      page.getByPlaceholder('Suchen in Titel, Beschreibung und Schritten'),
    ).toBeVisible();
    await meldungenSchliessen(page);
    await page
      .getByRole('link', { name: 'Anleitung anlegen' })
      .or(page.getByRole('button', { name: 'Anleitung anlegen' }))
      .first()
      .click();
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(titel);
    await page.getByLabel('Beschreibung').fill('Testanleitung');
    await page.getByRole('button', { name: 'Anlegen und Schritte erfassen' }).click();
    await expect(page).toHaveURL(/\/anleitungen\/[^/]+\/bearbeiten$/);
    id = idAusUrl(page);
    await expect(page.getByRole('heading', { name: 'Anleitung bearbeiten' })).toBeVisible();
    await expect(page.getByText('Noch kein Schritt.')).toBeVisible();

    // 6: drei Schritte
    for (let i = 0; i < 3; i++)
      await page.getByRole('button', { name: 'Schritt hinzufügen' }).click();
    const titelFelder = page.getByLabel('Titel (optional)');
    await expect(titelFelder).toHaveCount(3);

    // 7: Schritt 1 mit Formatierung
    await titelFelder.nth(0).fill('Kühlschrank');
    const text1 = page.getByRole('textbox', { name: 'Text von Schritt 1' });
    await text1.click();
    await page.getByRole('button', { name: 'Fett' }).first().click();
    await page.keyboard.type('fett');
    await page.getByRole('button', { name: 'Fett' }).first().click();
    await page.keyboard.type(' normal');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Aufzählung' }).first().click();
    await page.keyboard.type('Punkt A');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Punkt B');
    await expect(text1.locator('strong')).toHaveText('fett');
    await expect(text1.locator('li')).toHaveCount(2);

    // 8-9
    await titelFelder.nth(1).fill('Zapfanlage');
    await page.getByRole('textbox', { name: 'Text von Schritt 2' }).fill('Zapfanlage anschließen');
    await page
      .getByRole('textbox', { name: 'Text von Schritt 3' })
      .fill('Fertig, Schritt ohne Titel');

    // 10-11: Bilder
    const bilder = page.locator('input[type=file]');
    await expect(page.getByRole('button', { name: 'Bilder hinzufügen (0/10)' })).toHaveCount(3);
    await bilder
      .nth(0)
      .setInputFiles([
        await jpegDatei(page, 800, 600, 'a.jpg'),
        await jpegDatei(page, 800, 600, 'b.jpg'),
      ]);
    await expect(page.getByRole('button', { name: 'Bilder hinzufügen (2/10)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bild entfernen' })).toHaveCount(2);
    await bilder.nth(1).setInputFiles(await jpegDatei(page, 800, 600, 'c.jpg'));
    await expect(page.getByRole('button', { name: 'Bilder hinzufügen (1/10)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bild entfernen' })).toHaveCount(3);

    // 12-13: Reihenfolge
    const texte = page.getByRole('textbox', { name: /^Text von Schritt/ });
    await page.getByRole('button', { name: 'Schritt 3 nach oben' }).click();
    await expect(texte.nth(1)).toContainText('Fertig, Schritt ohne Titel');
    await expect(texte.nth(2)).toContainText('Zapfanlage anschließen');
    await page.getByRole('button', { name: 'Schritt 2 nach unten' }).click();
    await expect(texte.nth(1)).toContainText('Zapfanlage anschließen');
    await expect(texte.nth(2)).toContainText('Fertig, Schritt ohne Titel');

    // 14: Layout
    await keinHorizontalScroll(page);
    expect((await touchVerstoesse(page)).hart).toEqual([]);
    expect(await schriftVerstoesse(page)).toEqual([]);

    // 15: speichern
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page).toHaveURL(new RegExp(`/anleitungen/${id}$`));
    await expect(page.getByRole('heading', { name: titel })).toBeVisible();
    await expect(page.getByText('Testanleitung')).toBeVisible();
    await expect(page.getByText(/Erstellt von\s*Testuser2/)).toBeVisible();
    await expect(page.getByText(/Zuletzt geändert von\s*Testuser2/)).toBeVisible();
    await expect(
      page
        .getByRole('link', { name: 'Lesemodus starten' })
        .or(page.getByRole('button', { name: 'Lesemodus starten' }))
        .first(),
    ).toBeVisible();
    await expect(page.getByText('1. Kühlschrank')).toBeVisible();
    await expect(page.getByText('2 Bilder')).toBeVisible();
    await expect(page.getByText('2. Zapfanlage')).toBeVisible();
    await expect(page.getByText('1 Bild', { exact: true })).toBeVisible();
    await expect(page.getByText('3. Schritt 3')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Bearbeiten', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Aktionen' }).first().click();
    await expect(page.getByRole('menuitem', { name: 'Löschen' })).toBeVisible();
    await page.keyboard.press('Escape');

    // 16-17: Bild entfernen
    await page.getByRole('link', { name: 'Bearbeiten', exact: true }).click();
    await expect(page).toHaveURL(/\/bearbeiten$/);
    const bild = page.getByRole('button', { name: 'Bild entfernen' });
    await expect(bild).toHaveCount(3);
    await bild.first().click();
    await expect(bild).toHaveCount(2);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page).toHaveURL(new RegExp(`/anleitungen/${id}$`));
    await expect(page.getByText('1. Kühlschrank')).toBeVisible();
    await expect(page.getByText('2. Zapfanlage')).toBeVisible();
    await expect(page.getByText('1 Bild', { exact: true })).toHaveCount(2);
    await expect(page.getByText('2 Bilder')).toHaveCount(0);

    expect(konsole()).toEqual([]);
    expect(fehler).toEqual([]);
  } finally {
    if (id) await api(request).loesche(`/api/anleitungen/${id}`);
  }
});

test('Anleitung löschen', async ({ page, request }) => {
  const titel = `E2E Löschtest ${suffix()}`;
  const konsole = beobachteConsole(page);
  let id: string | undefined;
  try {
    await page.goto('anleitungen');
    await meldungenSchliessen(page);
    await page
      .getByRole('link', { name: 'Anleitung anlegen' })
      .or(page.getByRole('button', { name: 'Anleitung anlegen' }))
      .first()
      .click();
    await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(titel);
    await page.getByRole('button', { name: 'Anlegen und Schritte erfassen' }).click();
    await expect(page).toHaveURL(/\/anleitungen\/[^/]+\/bearbeiten$/);
    id = idAusUrl(page);
    await page.getByRole('button', { name: 'Schritt hinzufügen' }).click();
    await page.getByRole('textbox', { name: 'Text von Schritt 1' }).fill('Weg damit');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles(await jpegDatei(page));
    await expect(page.getByRole('button', { name: 'Bilder hinzufügen (1/10)' })).toBeVisible();
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page).toHaveURL(new RegExp(`/anleitungen/${id}$`));
    await expect(page.getByRole('heading', { name: titel })).toBeVisible();
    await expect(page.getByText('Weg damit')).toBeVisible();
    await expect(page.getByText('1 Bild', { exact: true })).toBeVisible();

    await aktion(page, 'Löschen');
    const dlg = page.getByRole('dialog', { name: 'Anleitung löschen' });
    await expect(dlg).toContainText(
      `Möchtest du „${titel}“ mit allen Schritten und Bildern endgültig löschen?`,
    );
    await dlg.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/anleitungen/${id}$`));

    await aktion(page, 'Löschen');
    await bestaetigen(page, 'Anleitung löschen', 'Löschen');
    await expect(page).toHaveURL(/\/anleitungen$/);
    await expect(page.getByText(titel)).toHaveCount(0);

    const alteUrl = `anleitungen/${id}`;
    id = undefined;
    await page.goto(alteUrl);
    await expect(page.getByText('Die Anleitung konnte nicht geladen werden.')).toBeVisible();
    // Der 404 der gelöschten Anleitung erscheint erwartungsgemäß in der Konsole; nur 5xx/Page-Errors zählen.
    expect(konsole().filter((m) => !m.includes('404'))).toEqual([]);
  } finally {
    if (id) await api(request).loesche(`/api/anleitungen/${id}`);
  }
});
