import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { api, suffix, zugangstoken } from './helfer/api';
import { alsBenutzer, zustandsDatei } from './helfer/benutzer';
import { bestaetigen, keinHorizontalScroll, meldungenSchliessen } from './helfer/bedienung';
import { beobachteConsole } from './pruefungen';

// Kleines PNG (1x1), damit der Bild-Upload ohne Fixture-Datei geprüft werden kann.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Öffnet ein Feedback nur über die Oberfläche: Menü, „Feedback geben“, „Alle Feedbacks“, Karte. */
async function feedbackOeffnen(page: Page, titel: string, abgeschlossen = false): Promise<void> {
  await page.getByRole('button', { name: 'Menü', exact: true }).click();
  await page.getByRole('link', { name: 'Feedback geben' }).click();
  await page.getByRole('link', { name: 'Alle Feedbacks' }).click();
  await expect(page).toHaveURL(/\/feedback$/);
  if (abgeschlossen) await page.getByText('Abgeschlossen', { exact: true }).click();
  await page.getByText(titel).first().click();
  await expect(page.getByRole('heading', { name: titel })).toBeVisible();
}

/** Menüeintrag der Feedback-Aktionen; wartet auf die Einblend-Animation. */
async function aktion(page: Page, name: string, label = 'Feedback-Aktionen'): Promise<void> {
  await page.getByRole('button', { name: label }).first().click();
  await page.getByRole('menuitem', { name }).click();
}

function feedbackId(page: Page): string {
  const m = /\/feedback\/([^/]+)/.exec(new URL(page.url()).pathname);
  if (!m) throw new Error(`Keine Feedback-ID in ${page.url()}`);
  return m[1]!;
}

/** Legt als Testuser3 ein offenes Feedback per API an. */
async function legeFeedbackAn(request: APIRequestContext, titel: string): Promise<string> {
  const { id } = await api(request, zustandsDatei('Testuser3')).post<{ id: string }>(
    '/api/feedback',
    { art: 'problem', titel, text: 'Automatischer Test.' },
  );
  return id;
}

/** Löschen geht nur als Ersteller:in und solange offen: erst wieder öffnen (Testuser2), dann löschen (Testuser3). */
async function raeumeAuf(request: APIRequestContext, id: string | undefined): Promise<void> {
  if (!id) return;
  const admin = api(request);
  const f = await request.get(`/api/feedback/${id}`, {
    headers: { authorization: `Bearer ${zugangstoken()}` },
  });
  if (!f.ok()) return;
  if (((await f.json()) as { status: string }).status === 'abgeschlossen') {
    await admin.post(`/api/feedback/${id}/status`, { status: 'offen' }).catch(() => undefined);
  }
  await api(request, zustandsDatei('Testuser3')).loesche(`/api/feedback/${id}`);
}

test('Feedback mit Bild am Handy anlegen und bearbeiten', async ({ browser, request, baseURL }) => {
  const titel = `E2E Feedback Testbild ${suffix()}`;
  const { context, page } = await alsBenutzer(browser, 'Testuser3', baseURL!);
  const konsole = beobachteConsole(page);
  let id: string | undefined;
  try {
    await page.goto('todos');
    await expect(page.getByRole('button', { name: 'Menü', exact: true })).toBeVisible();
    await meldungenSchliessen(page);

    await page.getByRole('button', { name: 'Menü', exact: true }).click();
    await page.getByRole('link', { name: 'Feedback geben' }).click();
    await expect(page).toHaveURL(/\/feedback\/neu$/);
    await expect(page.getByRole('heading', { name: 'Feedback geben' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Alle Feedbacks' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Problem' })).toBeChecked();

    await page.getByText('Problem', { exact: true }).click();
    await page.getByLabel('Titel').fill(titel);
    await page.getByLabel('Beschreibung').fill('Automatischer Test mit Bild.');
    await page.getByTestId('feedback-bild').setInputFiles({
      name: 'e2e.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await expect(page.getByRole('img', { name: 'Vorschau' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Anderes Bild wählen' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bild entfernen' })).toBeVisible();
    await page.getByRole('button', { name: 'Absenden' }).click();

    await expect(page.getByRole('heading', { name: titel })).toBeVisible();
    id = feedbackId(page);
    await expect(page).toHaveURL(new RegExp(`/feedback/${id}$`));
    await expect(page.getByText('Problem', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Offen', { exact: true })).toBeVisible();
    await expect(page.getByText('Testuser3').first()).toBeVisible();
    await expect(page.getByRole('link', { name: '/todos' })).toBeVisible();
    await expect(page.getByText('Automatischer Test mit Bild.')).toBeVisible();
    await expect(page.getByText(/^Gerät:/)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Bild zum Feedback' })).toBeVisible();
    await expect(page.getByText('Verlauf')).toBeVisible();
    await expect(page.getByText('Noch keine Kommentare.')).toBeVisible();
    await keinHorizontalScroll(page);

    await page.getByRole('button', { name: 'Bild groß anzeigen' }).click();
    const gross = page.getByRole('dialog');
    await expect(gross.getByRole('img', { name: 'Bild zum Feedback' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(gross).toBeHidden();

    // „Zurück“ führt hier zur vorherigen Seite (/todos), deshalb über das Formular zur Liste.
    await page.getByRole('button', { name: 'Menü', exact: true }).click();
    await page.getByRole('link', { name: 'Feedback geben' }).click();
    await page.getByRole('link', { name: 'Alle Feedbacks' }).click();
    await expect(page).toHaveURL(/\/feedback$/);
    const status = page.getByRole('radiogroup', { name: 'Status' });
    await expect(status.getByText('Offen')).toBeVisible();
    await expect(status.getByText('Abgeschlossen')).toBeVisible();
    const karte = page.getByRole('link', { name: new RegExp(titel) });
    await expect(karte).toContainText(/problem/i);
    await expect(karte).toContainText('Testuser3');
    await expect(karte).toContainText('0 Kommentare');

    await status.getByText('Abgeschlossen').click();
    await expect(page.getByRole('link', { name: new RegExp(titel) })).toHaveCount(0);
    await status.getByText('Offen').click();
    await page.getByRole('link', { name: new RegExp(titel) }).click();
    await expect(page).toHaveURL(new RegExp(`/feedback/${id}$`));

    await aktion(page, 'Bearbeiten');
    await expect(page).toHaveURL(new RegExp(`/feedback/${id}/bearbeiten$`));
    await expect(page.getByRole('heading', { name: 'Feedback bearbeiten' })).toBeVisible();
    await expect(page.getByLabel('Titel')).toHaveValue(titel);
    await expect(page.getByLabel('Beschreibung')).toHaveValue('Automatischer Test mit Bild.');
    await expect(page.getByRole('button', { name: 'Anderes Bild wählen' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bild entfernen' })).toBeVisible();
    await page.getByLabel('Titel').fill(`${titel} bearbeitet`);
    await page.getByRole('button', { name: 'Speichern' }).click();

    await expect(page).toHaveURL(new RegExp(`/feedback/${id}$`));
    await expect(page.getByRole('heading', { name: `${titel} bearbeitet` })).toBeVisible();
    await expect(page.getByText(/· bearbeitet/)).toBeVisible();
    await expect(page.getByRole('img', { name: 'Bild zum Feedback' })).toBeVisible();

    // Console vor dem Löschen prüfen: Danach lädt die Detailseite kurz neu und bekommt ein 404.
    expect(konsole()).toEqual([]);

    // Aufräumen über die Oberfläche.
    await aktion(page, 'Löschen');
    await bestaetigen(page, 'Feedback löschen?', 'Löschen');
    await expect(page).toHaveURL(/\/feedback$/);
    await expect(page.getByText(titel)).toHaveCount(0);
    id = undefined;
  } finally {
    await raeumeAuf(request, id);
    await context.close();
  }
});

test('Feedback kommentieren, bearbeiten, löschen', async ({ page, browser, request, baseURL }) => {
  const titel = `E2E Feedback Kommentare ${suffix()}`;
  const id = await legeFeedbackAn(request, titel);
  const konsole = beobachteConsole(page);
  let t3: Awaited<ReturnType<typeof alsBenutzer>> | undefined;
  try {
    // Testuser2 (Verwalter:in, Standard-Seite des Projekts).
    await page.goto('todos');
    await meldungenSchliessen(page);
    await page.getByRole('button', { name: 'Menü', exact: true }).click();
    await page.getByRole('link', { name: 'Feedback geben' }).click();
    await page.getByRole('link', { name: 'Alle Feedbacks' }).click();
    const karte = page.getByRole('link', { name: new RegExp(titel) });
    await expect(karte).toContainText('0 Kommentare');
    await karte.click();
    await expect(page.getByRole('heading', { name: titel })).toBeVisible();

    await page.getByLabel('Kommentar schreiben').fill('E2E Kommentar Testuser2');
    await page.getByRole('button', { name: 'Kommentieren' }).click();
    await expect(page.getByText('E2E Kommentar Testuser2', { exact: true })).toBeVisible();
    await expect(page.getByText(/Testuser2 · /)).toBeVisible();
    await expect(page.getByLabel('Kommentar schreiben')).toHaveValue('');

    await aktion(page, 'Bearbeiten', 'Kommentar-Aktionen');
    await page
      .getByRole('textbox', { name: 'Kommentar', exact: true })
      .fill('E2E Kommentar Testuser2 geändert');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('E2E Kommentar Testuser2 geändert')).toBeVisible();
    await expect(page.getByText(/· bearbeitet/)).toBeVisible();

    await page.getByLabel('Kommentar schreiben').fill('E2E Kommentar zum Löschen');
    await page.getByRole('button', { name: 'Kommentieren' }).click();
    await expect(page.getByText('E2E Kommentar zum Löschen')).toBeVisible();
    await page.getByRole('button', { name: 'Kommentar-Aktionen' }).nth(1).click();
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
    await expect(page.getByText('Der Kommentar wird endgültig gelöscht.')).toBeVisible();
    await bestaetigen(page, 'Kommentar löschen?', 'Löschen');
    await expect(page.getByText('E2E Kommentar zum Löschen')).toHaveCount(0);
    await expect(page.getByText('E2E Kommentar Testuser2 geändert')).toBeVisible();

    await page.getByRole('link', { name: 'Alle Feedbacks' }).click();
    await expect(page.getByRole('link', { name: new RegExp(titel) })).toContainText('1 Kommentar');

    // Testuser3 (Ersteller:in).
    t3 = await alsBenutzer(browser, 'Testuser3', baseURL!);
    const p3 = t3.page;
    const konsole3 = beobachteConsole(p3);
    await p3.goto('todos');
    await meldungenSchliessen(p3);
    await feedbackOeffnen(p3, titel);
    await expect(p3.getByText('E2E Kommentar Testuser2 geändert')).toBeVisible();
    await expect(p3.getByRole('button', { name: 'Kommentar-Aktionen' })).toHaveCount(0);

    await p3.getByLabel('Kommentar schreiben').fill('E2E Antwort Testuser3');
    await p3.getByRole('button', { name: 'Kommentieren' }).click();
    await expect(p3.getByText('E2E Antwort Testuser3', { exact: true })).toBeVisible();
    await expect(p3.getByText(/Testuser3 · /)).toBeVisible();
    await expect(p3.getByRole('button', { name: 'Kommentar-Aktionen' })).toHaveCount(1);
    await p3.getByRole('link', { name: 'Alle Feedbacks' }).click();
    await expect(p3.getByRole('link', { name: new RegExp(titel) })).toContainText('2 Kommentare');
    expect(konsole3()).toEqual([]);
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeAuf(request, id);
    await t3?.context.close();
  }
});

test('Feedback abschließen und wieder öffnen', async ({ page, browser, request, baseURL }) => {
  const titel = `E2E Feedback Abschluss ${suffix()}`;
  const id = await legeFeedbackAn(request, titel);
  const konsole = beobachteConsole(page);
  let t3: Awaited<ReturnType<typeof alsBenutzer>> | undefined;
  try {
    t3 = await alsBenutzer(browser, 'Testuser3', baseURL!);
    const p3 = t3.page;
    await p3.goto('todos');
    await meldungenSchliessen(p3);
    await feedbackOeffnen(p3, titel);
    await p3.getByRole('button', { name: 'Feedback-Aktionen' }).click();
    await expect(p3.getByRole('menuitem', { name: 'Bearbeiten' })).toBeVisible();
    await expect(p3.getByRole('menuitem', { name: 'Löschen' })).toBeVisible();
    await expect(p3.getByRole('menuitem', { name: 'Abschließen' })).toHaveCount(0);
    await p3.keyboard.press('Escape');

    await page.goto('todos');
    await meldungenSchliessen(page);
    await feedbackOeffnen(page, titel);
    await page.getByRole('button', { name: 'Feedback-Aktionen' }).click();
    await expect(page.getByRole('menuitem', { name: 'Abschließen' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Bearbeiten' })).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Löschen' })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Abschließen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Feedback abschließen?' });
    await expect(dialog.getByLabel('Kommentar (optional)')).toBeVisible();
    await dialog.getByLabel('Kommentar (optional)').fill('E2E erledigt');
    await dialog.getByRole('button', { name: 'Abschließen' }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText('Abgeschlossen', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Abgeschlossen von Testuser2')).toBeVisible();
    await expect(page.getByText(/Testuser2 hat das Feedback abgeschlossen/)).toBeVisible();
    await expect(page.getByText('E2E erledigt')).toBeVisible();
    await expect(
      page.getByText(
        'Das Feedback ist abgeschlossen. Zum Kommentieren muss es wieder geöffnet werden.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kommentieren' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Kommentar-Aktionen' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Alle Feedbacks' }).click();
    const status = page.getByRole('radiogroup', { name: 'Status' });
    await status.getByText('Abgeschlossen').click();
    await expect(page.getByRole('link', { name: new RegExp(titel) })).toBeVisible();
    await status.getByText('Offen').click();
    await expect(page.getByRole('link', { name: new RegExp(titel) })).toHaveCount(0);
    await status.getByText('Abgeschlossen').click();
    await page.getByRole('link', { name: new RegExp(titel) }).click();

    await aktion(page, 'Wieder öffnen');
    await bestaetigen(page, 'Feedback wieder öffnen?', 'Wieder öffnen');
    await expect(page.getByText('Offen', { exact: true })).toBeVisible();
    await expect(page.getByText(/Testuser2 hat das Feedback wieder geöffnet/)).toBeVisible();
    await expect(page.getByLabel('Kommentar schreiben')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Kommentieren' })).toBeVisible();

    await aktion(page, 'Abschließen');
    await bestaetigen(page, 'Feedback abschließen?', 'Abschließen');
    await expect(page.getByText('Abgeschlossen', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Testuser2 hat das Feedback abgeschlossen/)).toHaveCount(2);

    // Testuser3 sieht das abgeschlossene Feedback ohne Aktionen.
    await p3.goto('todos');
    await meldungenSchliessen(p3);
    await feedbackOeffnen(p3, titel, true);
    await expect(p3.getByText('Abgeschlossen', { exact: true }).first()).toBeVisible();
    await expect(p3.getByRole('button', { name: 'Feedback-Aktionen' })).toHaveCount(0);
    await expect(p3.getByLabel('Kommentar schreiben')).toHaveCount(0);
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeAuf(request, id);
    await t3?.context.close();
  }
});
