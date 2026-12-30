import { expect, test, type Page } from '@playwright/test';
import { api, datumDe, datumIso, suffix } from './helfer/api';
import { alsDesktop, keinHorizontalScroll } from './helfer/bedienung';
import {
  holeBetraege,
  inCent,
  legeEventAn,
  legeKontingentAn,
  raeumeEventAuf,
  setzeBetraege,
  standFeld,
  storniereNeuestenEintrag,
  taste,
  type Betrag,
} from './helfer/kontingente';
import {
  archiviereEmpfaenger,
  erwarteEntwurfGespeichert,
  legeEmpfaengerAn,
  waehleEmpfaenger,
} from './helfer/rechnungen';
import { beobachteConsole } from './pruefungen';

// Die Abläufe teilen sich die Betragsliste (ein Datensatz) und laufen nacheinander (Projekt `flows`).
test.describe.configure({ mode: 'serial' });

const BETRAEGE: Betrag[] = [
  { bezeichnung: 'E2E Bier', betragCent: 150 },
  { bezeichnung: 'E2E Wein', betragCent: 350 },
  { bezeichnung: 'E2E Wasser', betragCent: 100 },
  { betragCent: 50 },
];

/** Mindestgröße der Bedienelemente und Eingabeschrift (Telefon-Layout). */
async function pruefeGroessen(page: Page, namen: (string | RegExp)[]): Promise<void> {
  for (const name of namen) {
    for (const el of await page.getByRole('button', { name }).all()) {
      if (!(await el.isVisible())) continue;
      const box = await el.boundingBox();
      expect(box?.height ?? 0, `Höhe von ${String(name)}`).toBeGreaterThanOrEqual(41.5);
    }
  }
  const schriften = await page.evaluate(() =>
    [...document.querySelectorAll('input')]
      .filter(
        (i) => i.type !== 'hidden' && i.type !== 'radio' && i.getBoundingClientRect().width > 1,
      )
      .map((i) => parseFloat(getComputedStyle(i).fontSize)),
  );
  for (const px of schriften) expect(px).toBeGreaterThanOrEqual(16);
}

test('Betragsliste pflegen', async ({ page, request, browser, baseURL }) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  await setzeBetraege(a, []);
  const desktop = await alsDesktop(browser, baseURL ?? '');
  const d = desktop.page;
  const konsole = beobachteConsole(d);
  try {
    await d.goto('finanzen');
    await d
      .getByRole('link', { name: /^Kontingente/ })
      .first()
      .click();
    await expect(d).toHaveURL(/\/finanzen\/kontingente$/);
    for (const filter of ['Offen', 'Per Rechnung', 'Alle'])
      await expect(d.getByText(filter, { exact: true }).first()).toBeVisible();

    await d.getByRole('link', { name: 'Beträge' }).click();
    await expect(d).toHaveURL(/\/finanzen\/kontingente\/betraege$/);
    await expect(d.getByRole('heading', { name: 'Beträge', level: 2 })).toBeVisible();

    for (let i = 0; i < 4; i++) await d.getByRole('button', { name: 'Betrag hinzufügen' }).click();
    const namen = d.getByLabel('Bezeichnung');
    const betraege = d.getByLabel('Betrag', { exact: true });
    await expect(namen).toHaveCount(4);
    await expect(betraege).toHaveCount(4);
    await expect(namen.first()).toHaveAttribute('placeholder', 'z. B. Bier');
    await expect(betraege.first()).toHaveAttribute('placeholder', '0,00');

    await d.getByRole('button', { name: 'Speichern' }).click();
    await expect(d.getByText('Der Betrag muss größer als 0 sein.')).toBeVisible();

    const zeilen: [string, string][] = [
      ['E2E Bier', '1,50'],
      ['E2E Wasser', '1,00'],
      ['E2E Wein', '3,50'],
      ['', '0'],
    ];
    for (const [i, [name, betrag]] of zeilen.entries()) {
      await namen.nth(i).fill(name);
      await betraege.nth(i).fill(betrag);
    }
    await d.getByRole('button', { name: 'Speichern' }).click();
    await expect(d.getByText('Der Betrag muss größer als 0 sein.')).toBeVisible();

    await betraege.nth(3).fill('0,50');
    await d.getByRole('button', { name: 'Nach oben' }).nth(2).click();
    await expect(namen.nth(1)).toHaveValue('E2E Wein');
    await expect(namen.nth(2)).toHaveValue('E2E Wasser');

    await d.getByRole('button', { name: 'Entfernen' }).nth(3).click();
    await expect(namen).toHaveCount(3);
    await d.getByRole('button', { name: 'Betrag hinzufügen' }).click();
    await betraege.nth(3).fill('0,50');

    await d.getByRole('button', { name: 'Speichern' }).click();
    await expect(d.getByText('Die Beträge sind gespeichert.')).toBeVisible();

    // Nach dem Neuladen (Telefon): Reihenfolge, Layout.
    await page.goto('finanzen/kontingente/betraege');
    const pn = page.getByLabel('Bezeichnung');
    const pb = page.getByLabel('Betrag', { exact: true });
    await expect(pn).toHaveCount(4);
    const erwartet = [
      ['E2E Bier', '1,50'],
      ['E2E Wein', '3,50'],
      ['E2E Wasser', '1,00'],
      ['', '0,50'],
    ];
    for (const [i, [name, betrag]] of erwartet.entries()) {
      await expect(pn.nth(i)).toHaveValue(name ?? '');
      await expect(pb.nth(i)).toHaveValue(betrag ?? '');
    }
    await keinHorizontalScroll(page);
    await pruefeGroessen(page, [
      'Nach oben',
      'Nach unten',
      'Entfernen',
      'Betrag hinzufügen',
      'Speichern',
    ]);
    for (const feld of [pn.first(), pb.first()]) {
      expect((await feld.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(41.5);
    }
    expect(konsole()).toEqual([]);
  } finally {
    await desktop.context.close();
    await setzeBetraege(a, vorher);
  }
});

test('Kontingent Vorauszahlung: anlegen, abstreichen, stornieren, abschließen', async ({
  page,
  request,
}) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  await setzeBetraege(a, BETRAEGE);
  const titel = `E2E Nachweis ${suffix()}`;
  const eventId = await legeEventAn(a, titel);
  const konsole = beobachteConsole(page);
  const stand = standFeld(page);
  const rest = async (text: string) => expect(stand).toHaveText(text);
  try {
    await page.goto(`kalender/events/${eventId}`);
    await page.getByRole('button', { name: 'Kontingent anlegen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Kontingent anlegen' });
    await expect(dialog).toBeVisible();
    await dialog.getByText('Extern', { exact: true }).click();
    await dialog.getByLabel('Externer Name').fill('E2E Gastgeberin');
    await dialog.getByLabel('Einzahlung').fill('10,00');
    for (const name of [/^E2E Bier/, /^E2E Wein/, /^E2E Wasser/, /^Ohne Bezeichnung/]) {
      await dialog.getByRole('checkbox', { name }).click();
    }
    await dialog.getByRole('button', { name: 'Weiter' }).click();
    const bestaetigung = page.getByRole('dialog', { name: 'Kontingent anlegen?' });
    await expect(bestaetigung.getByText('10,00 € bar in die Eventkasse erhalten?')).toBeVisible();
    await expect(bestaetigung.getByText('4 Beträge gewählt.')).toBeVisible();
    await bestaetigung.getByRole('button', { name: 'Ja, erhalten' }).click();

    await expect(page).toHaveURL(/\/kontingente\/[\w-]+$/);
    await expect(page.getByRole('heading', { name: 'E2E Gastgeberin', level: 2 })).toBeVisible();
    await expect(page.getByText('Vorauszahlung', { exact: true })).toBeVisible();
    await rest('10,00 €');
    await expect(page.getByText('Eingezahlt 10,00 €')).toBeVisible();
    await expect(page.getByText('Abgestrichen 0,00 €')).toBeVisible();
    await expect(page.getByText('Einzahlung', { exact: true })).toBeVisible();

    const abgestrichen = page.getByText('Abgestrichen', { exact: true });
    const bier = taste(page, /E2E Bier/);
    await expect(bier).toBeVisible();
    expect((await bier.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(63.5);
    await bier.click();
    await bier.click();
    await bier.click();
    await rest('5,50 €');
    await expect(abgestrichen).toHaveCount(3);
    await expect(page.getByText('E2E Bier 1,50')).toHaveCount(3);
    await expect(page.getByText('Nicht abgestrichen')).toHaveCount(0);

    // Vierter Strich wird gleich wieder storniert: nur dieser Eintrag.
    await bier.click();
    await rest('4,00 €');
    await storniereNeuestenEintrag(page);
    await rest('5,50 €');
    await expect(page.getByText('Storno Abgestrichen')).toHaveCount(1);

    // Noch ein Strich storniert (vorbelegte Begründung): Rest steigt um 1,50 €.
    await storniereNeuestenEintrag(page);
    await rest('7,00 €');
    await expect(page.getByText('storniert', { exact: true })).toHaveCount(2);

    // Freie Eingabe mit der Rechentastatur (Touch).
    await page.getByLabel('Freie Eingabe').click();
    for (const k of ['2', 'Mal', '1', 'Komma', '2', '5'])
      await page.getByRole('button', { name: k, exact: true }).click();
    await expect(page.getByText('= 2,50 €')).toBeVisible();
    await page.getByRole('button', { name: 'Abstreichen', exact: true }).click();
    await rest('4,50 €');
    await expect(page.getByText('2×1,25')).toBeVisible();

    await taste(page, /E2E Wein/).click();
    await rest('1,00 €');
    for (const name of [/E2E Bier/, /E2E Wein/])
      await expect(taste(page, name)).toHaveAttribute('aria-disabled', 'true');
    for (const name of [/E2E Wasser/, /^0,50/])
      await expect(taste(page, name)).toHaveAttribute('aria-disabled', 'false');

    // Gesperrte Taste: Hinweis mit „Rest abstreichen“ und „Aufstocken“.
    await taste(page, /E2E Wein/).click({ force: true });
    const hinweis = page.getByRole('alert').filter({ hasText: 'Nur noch 1,00 € übrig' });
    await expect(hinweis).toBeVisible();
    await expect(hinweis.getByRole('button', { name: 'Rest abstreichen (1,00 €)' })).toBeVisible();
    await hinweis.getByRole('button', { name: 'Aufstocken' }).click();
    const aufstocken = page.getByRole('dialog', { name: 'Aufstocken' });
    await aufstocken.getByLabel('Weitere Einzahlung').fill('5,00');
    await aufstocken.getByRole('button', { name: 'Weiter' }).click();
    await expect(aufstocken.getByText('5,00 € bar in die Eventkasse erhalten?')).toBeVisible();
    await aufstocken.getByRole('button', { name: 'Ja, erhalten' }).click();
    await rest('6,00 €');
    await expect(page.getByText('Eingezahlt 15,00 €')).toBeVisible();

    // Abschließen: Rest zurückgeben.
    const abschliessen = async () => {
      await page.getByRole('button', { name: 'Abschließen', exact: true }).click();
      const dlg = page.getByRole('dialog', { name: 'Abschließen' });
      await expect(dlg.getByText('Rest zurückgeben: 6,00 €')).toBeVisible();
      await dlg.getByRole('button', { name: 'Weiter' }).click();
      await expect(
        dlg.getByText('6,00 € bar aus der Eventkasse an E2E Gastgeberin zurückgeben?'),
      ).toBeVisible();
      await dlg.getByRole('button', { name: 'Ja, zurückgegeben' }).click();
      await expect(dlg).toBeHidden();
    };
    await abschliessen();
    await expect(page.getByText('Rest ausgezahlt', { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'Rest ausgezahlt, 6,00 €. Du kannst das Kontingent wieder öffnen, indem du den Abschluss stornierst.',
      ),
    ).toBeVisible();
    await expect(taste(page, /E2E Bier/)).toHaveCount(0);
    await expect(page.getByLabel('Freie Eingabe')).toHaveCount(0);
    await expect(page.getByText('Abschluss: Rest ausgezahlt')).toBeVisible();

    // Abschluss stornieren: Kontingent ist wieder offen.
    await page.getByRole('button', { name: 'Abschluss-Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Abschluss stornieren' }).click();
    const storno = page.getByRole('dialog', { name: 'Abschluss stornieren' });
    await expect(
      storno.getByText('Abschluss „Rest ausgezahlt“ über 6,00 € stornieren?'),
    ).toBeVisible();
    await expect(storno.getByLabel('Begründung')).toHaveValue('Vertippt');
    await storno.getByRole('button', { name: 'Stornieren', exact: true }).click();
    await expect(storno).toBeHidden();
    for (const name of [/E2E Bier/, /E2E Wein/, /E2E Wasser/])
      await expect(taste(page, name)).toHaveAttribute('aria-disabled', 'false');
    await expect(page.getByRole('button', { name: 'Abschließen', exact: true })).toBeVisible();

    await abschliessen();
    await expect(page.getByText('Rest ausgezahlt', { exact: true })).toBeVisible();

    await keinHorizontalScroll(page);
    await page.getByRole('link', { name: 'Zurück zum Event' }).click();
    const karte = page.getByRole('link', { name: /E2E Gastgeberin/ });
    await expect(karte).toContainText('Vorauszahlung');
    await expect(karte).toContainText('Rest ausgezahlt');
    await expect(karte).toContainText('6,00 € ausgezahlt');
    await expect(page.getByText('Bar über die Kasse: +15,00 € / −6,00 €')).toBeVisible();
    await keinHorizontalScroll(page);
    await karte.click();
    await expect(page).toHaveURL(/\/kontingente\/[\w-]+$/);
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

test('Kontingent nachträglich, per Rechnung abschließen und Rechnungsentwurf anlegen', async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  await setzeBetraege(a, BETRAEGE);
  const titel = `E2E Nachweis ${suffix()}`;
  const eventId = await legeEventAn(a, titel);
  const heute = datumDe(datumIso());
  // Vorbedingung per API: ein Vorauszahlungs-Kontingent mit Bar über die Kasse +15,00 € / −6,00 €.
  const vorab = await legeKontingentAn(a, {
    eventId,
    art: 'vorauszahlung',
    externName: 'E2E Vorab',
    einzahlungCent: 1000,
  });
  await a.post(`/api/kontingente/${vorab}/eintraege`, {
    idempotenzSchluessel: crypto.randomUUID(),
    typ: 'einzahlung',
    betragCent: 500,
  });
  await a.post(`/api/kontingente/${vorab}/eintraege`, {
    idempotenzSchluessel: crypto.randomUUID(),
    typ: 'verbrauch',
    betragCent: 900,
  });
  await a.post(`/api/kontingente/${vorab}/abschluss`, {
    idempotenzSchluessel: crypto.randomUUID(),
    art: 'rest_ausgezahlt',
    erwartetCent: 600,
  });
  const desktop = await alsDesktop(browser, baseURL ?? '');
  const d = desktop.page;
  const konsole = beobachteConsole(page);
  const konsoleD = beobachteConsole(d);
  try {
    await page.goto(`kalender/events/${eventId}`);
    await page.getByRole('button', { name: 'Kontingent anlegen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Kontingent anlegen' });
    await dialog.getByText('Nachträglich', { exact: true }).click();
    await dialog.getByText('Mitglied', { exact: true }).first().click();
    const mitglied = dialog.getByRole('combobox', { name: 'Mitglied' });
    await mitglied.click();
    await mitglied.fill('Testuser3');
    await page.getByRole('option', { name: 'Testuser3 (Testuser Drei)' }).click();
    await expect(dialog.getByLabel('Einzahlung')).toHaveCount(0);
    for (const name of [/^E2E Wein/, /^E2E Wasser/])
      await dialog.getByRole('checkbox', { name }).click();
    await dialog.getByRole('button', { name: 'Weiter' }).click();
    const bestaetigung = page.getByRole('dialog', { name: 'Kontingent anlegen?' });
    await expect(
      bestaetigung.getByText('Kontingent „Nachträglich“ für Testuser3 anlegen?'),
    ).toBeVisible();
    await bestaetigung.getByRole('button', { name: 'Anlegen' }).click();

    await expect(page).toHaveURL(/\/kontingente\/[\w-]+$/);
    const kontingentUrl = page.url();
    const stand = standFeld(page);
    await expect(stand).toHaveText('0,00 €');
    await expect(page.getByRole('heading', { name: /Testuser3/, level: 2 })).toBeVisible();

    await taste(page, /E2E Wein/).click();
    await taste(page, /E2E Wein/).click();
    await taste(page, /E2E Wasser/).click();
    await expect(stand).toHaveText('8,00 €');
    for (const name of [/E2E Wein/, /E2E Wasser/])
      await expect(taste(page, name)).toHaveAttribute('aria-disabled', 'false');

    await page.getByRole('button', { name: 'Abschließen', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Abschließen' });
    await dlg.getByRole('button', { name: 'Weiter' }).click();
    await expect(dlg.getByText('8,00 € bar in die Eventkasse erhalten?')).toBeVisible();
    await dlg.getByRole('button', { name: 'Zurück' }).click();
    await dlg.getByText('Per Rechnung', { exact: true }).click();
    await dlg
      .getByLabel('Notiz für die Rechnung (optional, z. B. weitere Posten)')
      .fill('E2E plus Snacks');
    await dlg.getByRole('button', { name: 'Weiter' }).click();
    await expect(dlg.getByText('Per Rechnung über 8,00 € abschließen?')).toBeVisible();
    await dlg.getByRole('button', { name: 'Abschließen' }).click();
    await expect(dlg).toBeHidden();

    await expect(page.getByText('Per Rechnung', { exact: true })).toBeVisible();
    await expect(page.getByText('Per Rechnung, 8,00 €')).toBeVisible();
    await expect(page.getByText('Abschluss: Per Rechnung')).toBeVisible();
    await expect(page.getByText('E2E plus Snacks')).toBeVisible();
    await keinHorizontalScroll(page);

    // Ab hier Desktop: Übersicht der Finanzen.
    await d.goto('finanzen/kontingente');
    await expect(d.getByLabel('Kontingente werden geladen')).toHaveCount(0);
    await expect(d.getByText(titel)).toHaveCount(0); // „Offen“: das Kontingent ist nicht enthalten

    await d.getByText('Per Rechnung', { exact: true }).click();
    const zeile = d.getByRole('row').filter({ hasText: titel });
    await expect(zeile).toHaveCount(1);
    for (const text of [heute, 'Testuser3', 'Nachträglich', '8,00 €', 'Per Rechnung'])
      await expect(zeile).toContainText(text);
    await expect(zeile.getByRole('button', { name: 'Entwurf anlegen' })).toBeVisible();

    await d.getByText('Alle', { exact: true }).click();
    await expect(d.getByRole('row').filter({ hasText: titel })).toHaveCount(2);

    // Zeile öffnen, zurück zur Liste.
    await d
      .getByRole('row')
      .filter({ hasText: 'Testuser3' })
      .filter({ hasText: titel })
      .getByText(titel)
      .click();
    await expect(d).toHaveURL(/\/kontingente\/[\w-]+$/);
    await d.goto('finanzen/kontingente');
    await d.getByText('Per Rechnung', { exact: true }).click();
    await d
      .getByRole('row')
      .filter({ hasText: titel })
      .getByRole('button', { name: 'Entwurf anlegen' })
      .click();

    await expect(d).toHaveURL(/\/finanzen\/rechnungen\/entwurf\/[\w-]+$/);
    const entwurfUrl = d.url();
    await expect(d.getByText('Testuser3').first()).toBeVisible();
    await expect(d.getByLabel('Betreff')).toHaveValue(`Getränkekontingent ${titel}`);
    await expect(d.getByLabel('Einleitung (optional)')).toHaveValue('E2E plus Snacks');
    // Posten: Text, Anzahl 1, Einzelpreis 8,00, Steuer 19 %.
    await expect
      .poll(() =>
        d
          .locator('input, textarea')
          .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)),
      )
      .toEqual(expect.arrayContaining([`Getränkekontingent ${titel} (${heute})`, '8,00']));
    await expect(d.getByText('19').first()).toBeVisible();

    await d.goto('finanzen/kontingente');
    await d.getByText('Per Rechnung', { exact: true }).click();
    const zeile2 = d.getByRole('row').filter({ hasText: titel });
    const link = zeile2.getByRole('link', { name: 'Zum Entwurf' });
    await expect(link).toHaveAttribute(
      'href',
      new URL(entwurfUrl).pathname.replace(/^\/app/, '/app'),
    );
    await expect(zeile2.getByRole('button', { name: 'Entwurf anlegen' })).toHaveCount(0);

    await page.goto(kontingentUrl);
    await expect(page.getByText('Per Rechnung, 8,00 €')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abschluss-Aktionen' })).toHaveCount(0);

    await page.goto(`kalender/events/${eventId}`);
    await expect(page.getByText('Bar über die Kasse: +15,00 € / −6,00 €')).toBeVisible();

    // Aufräumen: Entwurf verwerfen.
    await d.goto(entwurfUrl);
    await d.getByRole('button', { name: 'Entwurf verwerfen' }).click();
    await d
      .getByRole('dialog', { name: 'Entwurf verwerfen?' })
      .getByRole('button', { name: 'Verwerfen' })
      .click();
    await expect(d).toHaveURL(/\/finanzen\/rechnungen/);
    expect(konsole()).toEqual([]);
    expect(konsoleD()).toEqual([]);
  } finally {
    await desktop.context.close();
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

test('Rechnungsentwurf verwerfen', async ({ page, request, browser, baseURL }) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  await setzeBetraege(a, BETRAEGE);
  const titel = `E2E Verwerfen ${suffix()}`;
  const eventId = await legeEventAn(a, titel);
  // Vorbedingung per API: Kontingent „Nachträglich“ (extern), 7,00 € verbraucht, per Rechnung abgeschlossen.
  const kontingentId = await legeKontingentAn(a, {
    eventId,
    art: 'nachtraeglich',
    externName: 'E2E Verworfen',
  });
  await a.post(`/api/kontingente/${kontingentId}/eintraege`, {
    idempotenzSchluessel: crypto.randomUUID(),
    typ: 'verbrauch',
    betragCent: 700,
  });
  await a.post(`/api/kontingente/${kontingentId}/abschluss`, {
    idempotenzSchluessel: crypto.randomUUID(),
    art: 'rechnung',
    erwartetCent: 700,
  });
  const desktop = await alsDesktop(browser, baseURL ?? '');
  const d = desktop.page;
  const konsole = beobachteConsole(page);
  const konsoleD = beobachteConsole(d);
  try {
    const zeile = () => d.getByRole('row').filter({ hasText: titel });
    const uebersicht = async () => {
      await d.goto('finanzen/kontingente');
      await expect(d.getByLabel('Kontingente werden geladen')).toHaveCount(0);
      await d.getByText('Per Rechnung', { exact: true }).click();
      await expect(zeile()).toHaveCount(1);
    };
    const entwurfAnlegenUndVerwerfen = async () => {
      await zeile().getByRole('button', { name: 'Entwurf anlegen' }).click();
      await expect(d).toHaveURL(/\/finanzen\/rechnungen\/entwurf\/[\w-]+$/);
      await d.getByRole('button', { name: 'Entwurf verwerfen' }).click();
      await d
        .getByRole('dialog', { name: 'Entwurf verwerfen?' })
        .getByRole('button', { name: 'Verwerfen' })
        .click();
      await expect(d).toHaveURL(/\/finanzen\/rechnungen/);
    };

    await uebersicht();
    await expect(zeile().getByRole('link', { name: 'Zum Entwurf' })).toHaveCount(0);
    await entwurfAnlegenUndVerwerfen();

    // Nach dem Verwerfen: kein Link, erneut ein Entwurf anlegbar (und wieder verwerfbar).
    await uebersicht();
    await expect(zeile().getByRole('link', { name: 'Zum Entwurf' })).toHaveCount(0);
    await expect(zeile().getByRole('button', { name: 'Entwurf anlegen' })).toBeVisible();
    await entwurfAnlegenUndVerwerfen();

    // Der Abschluss lässt sich stornieren.
    await page.goto(`kalender/events/${eventId}/kontingente/${kontingentId}`);
    await expect(page.getByText('Per Rechnung, 7,00 €')).toBeVisible();
    await page.getByRole('button', { name: 'Abschluss-Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Abschluss stornieren' }).click();
    const storno = page.getByRole('dialog', { name: 'Abschluss stornieren' });
    await storno.getByLabel('Begründung').fill('E2E Entwurf verworfen');
    await storno.getByRole('button', { name: 'Stornieren', exact: true }).click();
    await expect(storno).toBeHidden();
    await expect(page.getByRole('button', { name: 'Abschließen', exact: true })).toBeVisible();
    expect(konsole()).toEqual([]);
    expect(konsoleD()).toEqual([]);
  } finally {
    await desktop.context.close();
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

/** Legt Event und offene Vorauszahlung per API an (Tasten wie angegeben) und öffnet die Kontingent-Seite. */
async function offenesKontingent(
  page: Page,
  a: ReturnType<typeof api>,
  opts: { titel: string; einzahlungCent: number; tasten: Betrag[]; name?: string },
): Promise<{ eventId: string; kontingentId: string }> {
  // Die Tasten müssen in den Vorgaben der Finanzen stehen.
  await setzeBetraege(a, opts.tasten);
  const eventId = await legeEventAn(a, opts.titel);
  const kontingentId = await legeKontingentAn(a, {
    eventId,
    art: 'vorauszahlung',
    externName: opts.name ?? 'E2E Preis',
    einzahlungCent: opts.einzahlungCent,
    tasten: opts.tasten,
  });
  await page.goto(`kalender/events/${eventId}/kontingente/${kontingentId}`);
  await expect(standFeld(page)).toBeVisible();
  return { eventId, kontingentId };
}

const BIER_TASTEN: Betrag[] = [
  { bezeichnung: 'E2E Bier Mitglied', betragCent: 110 },
  { bezeichnung: 'E2E Bier extern', betragCent: 150 },
];

test('Kontingent mit Preisauswahl anlegen und Beträge anpassen', async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  await setzeBetraege(a, [{ bezeichnung: 'E2E Wasser', betragCent: 100 }]);
  const eventId = await legeEventAn(a, `E2E Preis-Event ${suffix()}`);
  const desktop = await alsDesktop(browser, baseURL ?? '');
  const d = desktop.page;
  const konsole = beobachteConsole(page);
  try {
    // Beträge ergänzen (Telefon).
    await page.goto('finanzen/kontingente/betraege');
    await page.getByRole('button', { name: 'Betrag hinzufügen' }).click();
    await page.getByLabel('Bezeichnung').nth(1).fill('E2E Bier Mitglied');
    await page.getByLabel('Betrag', { exact: true }).nth(1).fill('1,10');
    await page.getByRole('button', { name: 'Betrag hinzufügen' }).click();
    await page.getByLabel('Bezeichnung').nth(2).fill('E2E Bier extern');
    await page.getByLabel('Betrag', { exact: true }).nth(2).fill('1,50');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Die Beträge sind gespeichert.')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Bezeichnung')).toHaveCount(3);
    await expect(page.getByLabel('Bezeichnung').nth(1)).toHaveValue('E2E Bier Mitglied');
    await expect(page.getByLabel('Betrag', { exact: true }).nth(1)).toHaveValue('1,10');
    await expect(page.getByLabel('Bezeichnung').nth(2)).toHaveValue('E2E Bier extern');
    await expect(page.getByLabel('Betrag', { exact: true }).nth(2)).toHaveValue('1,50');

    // Kontingent anlegen: nichts vorgewählt, zwei Beträge antippen.
    await page.goto(`kalender/events/${eventId}`);
    await page.getByRole('button', { name: 'Kontingent anlegen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Kontingent anlegen' });
    await dialog.getByText('Extern', { exact: true }).click();
    await dialog.getByLabel('Externer Name').fill('E2E Preis');
    await dialog.getByLabel('Einzahlung').fill('10,00');
    const reihen = dialog.getByRole('checkbox');
    await expect(reihen).toHaveCount(3);
    for (const reihe of await reihen.all())
      await expect(reihe).toHaveAttribute('aria-checked', 'false');
    await dialog.getByRole('checkbox', { name: /^E2E Wasser/ }).click();
    await dialog.getByRole('checkbox', { name: /^E2E Bier Mitglied/ }).click();
    for (const name of [/^E2E Wasser/, /^E2E Bier Mitglied/]) {
      const reihe = dialog.getByRole('checkbox', { name });
      await expect(reihe).toHaveAttribute('aria-checked', 'true');
      const box = await reihe.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(41.5);
      expect(box?.width ?? 0).toBeGreaterThan(250);
    }
    await keinHorizontalScroll(page);
    await dialog.getByRole('button', { name: 'Weiter' }).click();
    const bestaetigung = page.getByRole('dialog', { name: 'Kontingent anlegen?' });
    await expect(bestaetigung.getByText('10,00 € bar in die Eventkasse erhalten?')).toBeVisible();
    await expect(bestaetigung.getByText('2 Beträge gewählt.')).toBeVisible();
    await bestaetigung.getByRole('button', { name: 'Ja, erhalten' }).click();

    await expect(page.getByRole('heading', { name: 'E2E Preis', level: 2 })).toBeVisible();
    await expect(standFeld(page)).toHaveText('10,00 €');
    const tasten = page.getByRole('button', { name: /\d,\d\d €/ });
    await expect(tasten).toHaveCount(2);
    await expect(tasten.nth(0)).toContainText('E2E Wasser');
    await expect(tasten.nth(1)).toContainText('E2E Bier Mitglied');

    // Beträge anpassen.
    await page.getByRole('button', { name: 'Beträge anpassen' }).click();
    const anpassen = page.getByRole('dialog', { name: 'Beträge anpassen' });
    await expect(anpassen.getByRole('checkbox', { name: /^E2E Wasser/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(anpassen.getByRole('checkbox', { name: /^E2E Bier Mitglied/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await anpassen.getByRole('checkbox', { name: /^E2E Bier extern/ }).click();
    await anpassen.getByRole('checkbox', { name: /^E2E Wasser/ }).click();
    await anpassen.getByRole('button', { name: 'Speichern' }).click();
    await expect(anpassen).toBeHidden();
    await expect(tasten).toHaveCount(2);
    await expect(tasten.nth(0)).toContainText('E2E Bier Mitglied');
    await expect(tasten.nth(1)).toContainText('E2E Bier extern');

    // Betragsliste ändern (Desktop): bestehende Kontingente behalten ihre Tasten.
    await d.goto('finanzen/kontingente/betraege');
    const namen = d.getByLabel('Bezeichnung');
    await expect(namen).toHaveCount(3);
    await expect(namen.nth(1)).toHaveValue('E2E Bier Mitglied');
    await d.getByLabel('Betrag', { exact: true }).nth(1).fill('1,20');
    await d.getByRole('button', { name: 'Speichern' }).click();
    await expect(d.getByText('Die Beträge sind gespeichert.')).toBeVisible();

    await page.reload();
    await expect(standFeld(page)).toBeVisible();
    await expect(tasten.nth(0)).toContainText('1,10 €');
    await expect(tasten.nth(0)).toContainText('E2E Bier Mitglied');
    await page.getByRole('button', { name: 'Beträge anpassen' }).click();
    const erneut = page.getByRole('dialog', { name: 'Beträge anpassen' });
    const neu = erneut.getByRole('checkbox', { name: /^E2E Bier Mitglied.*1,20/ });
    await expect(neu).toHaveAttribute('aria-checked', 'false');
    const alt = erneut.getByRole('checkbox', { name: /^E2E Bier Mitglied.*1,10/ });
    await expect(alt).toContainText('nicht mehr in den Vorgaben');
    await expect(alt).toHaveAttribute('aria-checked', 'true');
    await erneut.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(erneut).toBeHidden();
    expect(konsole()).toEqual([]);
  } finally {
    await desktop.context.close();
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

test('Abstreichen scheitert (Fehlerdialog)', async ({ page, request }) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  const { eventId } = await offenesKontingent(page, a, {
    titel: `E2E Fehler ${suffix()}`,
    einzahlungCent: 1000,
    tasten: BIER_TASTEN,
  });
  const bier = taste(page, /E2E Bier Mitglied/);
  const fehler = page.getByRole('dialog', { name: 'Nicht abgestrichen' });
  const nurPost = async (route: import('@playwright/test').Route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
      : route.continue();
  try {
    await page.route('**/api/kontingente/*/eintraege', nurPost);
    await bier.click();
    await expect(fehler).toBeVisible();
    await expect(fehler.getByText('1,10 € (E2E Bier Mitglied 1,10)')).toBeVisible();
    await expect(
      fehler.getByText('Das hat nicht geklappt. Bitte versuch es noch einmal.'),
    ).toBeVisible();
    await expect(standFeld(page)).toHaveText('10,00 €');
    // Der Dialog bleibt: nicht per Escape, nicht per Klick daneben.
    await page.keyboard.press('Escape');
    await page.mouse.click(2, 2);
    await expect(fehler).toBeVisible();
    await fehler.getByRole('button', { name: 'OK' }).click();
    await expect(fehler).toBeHidden();

    // Zwei Tasten kurz hintereinander: ein Dialog für beide.
    await page.evaluate(() => {
      const knoepfe = [...document.querySelectorAll<HTMLElement>('button')].filter((b) =>
        /E2E Bier (Mitglied|extern)/.test(b.textContent ?? ''),
      );
      for (const k of knoepfe) k.click();
    });
    await expect(fehler.getByText('2 Buchungen fehlgeschlagen')).toBeVisible();
    await fehler.getByRole('button', { name: 'OK' }).click();
    await expect(fehler).toBeHidden();
    await expect(standFeld(page)).toHaveText('10,00 €');

    // Ohne den Fehler klappt es, ohne Meldung und ohne dass das Layout darunter springt.
    await page.unroute('**/api/kontingente/*/eintraege', nurPost);
    const freie = page.getByLabel('Freie Eingabe');
    const vorher = await freie.boundingBox();
    await bier.click();
    await expect(standFeld(page)).toHaveText('8,90 €');
    await expect(fehler).toBeHidden();
    expect((await freie.boundingBox())?.y).toBe(vorher?.y);
    await storniereNeuestenEintrag(page);
    await expect(standFeld(page)).toHaveText('10,00 €');
    await expect(page.getByText('Storno Abgestrichen')).toHaveCount(1);
  } finally {
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

test('Freie Eingabe mit Rechentastatur (Touch)', async ({ page, request, browser, baseURL }) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  const { eventId, kontingentId } = await offenesKontingent(page, a, {
    titel: `E2E Tastatur ${suffix()}`,
    einzahlungCent: 1000,
    tasten: BIER_TASTEN,
  });
  const desktop = await alsDesktop(browser, baseURL ?? '');
  const feld = page.getByLabel('Freie Eingabe');
  const tastenfeld = page.locator('[data-rechentastatur]');
  const taster = (name: string) => page.getByRole('button', { name, exact: true });
  const tippe = async (...namen: string[]) => {
    for (const name of namen) await taster(name).click();
  };
  /** Langer Druck auf „Löschen“: Der Wert ist leer, sobald die Haltezeit um ist. */
  const langLoeschen = async () => {
    // Das Tastenfeld fährt ein: erst zielen, wenn die Taste still steht.
    let box = await taster('Löschen').boundingBox();
    await expect
      .poll(async () => {
        const neu = await taster('Löschen').boundingBox();
        const still =
          neu?.y === box?.y && !!neu && neu.y + neu.height <= (page.viewportSize()?.height ?? 0);
        box = neu;
        return still;
      })
      .toBe(true);
    if (!box) throw new Error('Löschen nicht sichtbar');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(feld).toHaveValue('');
    await page.mouse.up();
  };
  try {
    await expect(taster('Plus')).toHaveCount(0);
    await expect(feld).not.toBeFocused();
    const paddingVorher = await page.evaluate(() => getComputedStyle(document.body).paddingBottom);

    await feld.tap(); // Touch-Pfad: das Feld wird ohne Browser-Scroll fokussiert
    await expect(feld).toHaveAttribute('inputmode', 'none');
    await expect(tastenfeld).toBeVisible();
    for (const name of [
      'Klammer auf',
      'Klammer zu',
      'Löschen',
      'Geteilt',
      '7',
      '8',
      '9',
      'Mal',
      '4',
      '5',
      '6',
      'Minus',
      '1',
      '2',
      '3',
      'Plus',
      'Komma',
      '0',
      'Fertig',
    ]) {
      const box = await taster(name).boundingBox();
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(47.5);
    }
    // Animation abwarten: das Tastenfeld sitzt am unteren Rand.
    await expect
      .poll(async () => {
        const b = (await tastenfeld.boundingBox())!;
        return Math.round(b.y + b.height - (page.viewportSize()?.height ?? 0));
      })
      .toBe(0);
    const tastenBox = (await tastenfeld.boundingBox())!;
    const amRand = async () => {
      const b = (await tastenfeld.boundingBox())!;
      return Math.abs(b.y + b.height - (page.viewportSize()?.height ?? 0));
    };
    const abstreichen = page.getByRole('button', { name: 'Abstreichen', exact: true });
    const unten = async (el: typeof feld) => {
      const box = (await el.boundingBox())!;
      return box.y + box.height;
    };
    // Die Seite scrollt von selbst: Feld, Ergebniszeile und Abstreichen liegen über dem Tastenfeld.
    await expect.poll(() => unten(feld)).toBeLessThanOrEqual(tastenBox.y);
    await expect.poll(() => unten(abstreichen)).toBeLessThanOrEqual(tastenBox.y + 1);
    const padding = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.body).paddingBottom),
    );
    expect(padding).toBeGreaterThanOrEqual(tastenBox.height - 1);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const letzter = page.getByText('Einzahlung', { exact: true });
    await expect
      .poll(async () => (await letzter.boundingBox())!.y + (await letzter.boundingBox())!.height)
      .toBeLessThanOrEqual(tastenBox.y);
    await keinHorizontalScroll(page);
    // Auch nach einem Scroll der Seite bleibt das Tastenfeld am unteren Rand.
    await page.evaluate(() => window.scrollBy(0, -80));
    await expect.poll(amRand).toBeLessThanOrEqual(1);
    await page.evaluate(() => window.scrollBy(0, 80));

    await tippe('2', 'Komma', '5', 'Mal', '3');
    await expect(feld).toHaveValue('2,5×3');
    await expect(page.getByText('= 7,50 €')).toBeVisible();
    await expect.poll(() => unten(page.getByText('= 7,50 €'))).toBeLessThanOrEqual(tastenBox.y);
    await tippe('Löschen');
    await expect(feld).toHaveValue('2,5×');
    await langLoeschen();

    await tippe('Klammer auf', '1', 'Plus', '2', 'Klammer zu', 'Mal', '2');
    await expect(feld).toHaveValue('(1+2)×2');
    await expect(page.getByText('= 6,00 €')).toBeVisible();
    await tippe('Fertig');
    await expect(tastenfeld).toHaveCount(0);
    await expect(feld).toHaveValue('(1+2)×2');
    await expect(page.getByText('= 6,00 €')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).paddingBottom))
      .toBe(paddingVorher);

    // Feld weiter oben (oberes Drittel): Der Browser darf nicht selbst scrollen, das Tastenfeld bleibt unten.
    // Die Seite ist kurz: Platz unten schaffen, damit sich das Feld nach oben scrollen lässt.
    await feld.evaluate((el) => {
      document.body.style.paddingBottom = '700px';
      window.scrollBy(0, el.getBoundingClientRect().top - window.innerHeight / 4);
    });
    await expect
      .poll(async () => (await feld.boundingBox())!.y)
      .toBeLessThan((page.viewportSize()?.height ?? 0) / 2);
    await feld.tap();
    await expect(tastenfeld).toBeVisible();
    await expect.poll(amRand).toBeLessThanOrEqual(1);
    await tippe('Plus', '1');
    await expect(page.getByText('= 7,00 €')).toBeVisible();
    const tastenOben = (await tastenfeld.boundingBox())!;
    await expect.poll(() => unten(feld)).toBeLessThanOrEqual(tastenOben.y);
    await expect.poll(() => unten(page.getByText('= 7,00 €'))).toBeLessThanOrEqual(tastenOben.y);
    await expect.poll(() => unten(abstreichen)).toBeLessThanOrEqual(tastenOben.y + 1);
    await expect.poll(amRand).toBeLessThanOrEqual(1);
    await tippe('Fertig');
    await expect(tastenfeld).toHaveCount(0);
    await page.evaluate(() => {
      document.body.style.paddingBottom = '';
    });

    // Tipp daneben schließt das Tastenfeld, der Wert bleibt.
    await feld.click();
    await expect(tastenfeld).toBeVisible();
    await page.getByRole('heading', { name: 'Verlauf' }).click();
    await expect(tastenfeld).toHaveCount(0);
    await expect(feld).toHaveValue('(1+2)×2+1');

    // Abstreichen mit 2 × 0,1: schließt das Tastenfeld.
    await feld.click();
    await langLoeschen();
    await tippe('2', 'Mal', '0', 'Komma', '1');
    await expect(page.getByText('= 0,20 €')).toBeVisible();
    await expect.poll(() => unten(abstreichen)).toBeLessThanOrEqual(tastenBox.y + 1);
    await abstreichen.click();
    await expect(tastenfeld).toHaveCount(0);
    // Ein einziger Tipp schließt das Tastenfeld und bucht.
    await expect(standFeld(page)).toHaveText('9,80 €');
    await expect(page.getByText('2×0,1', { exact: true })).toBeVisible();
    await expect(feld).toHaveValue('');
    await storniereNeuestenEintrag(page);
    await expect(standFeld(page)).toHaveText('10,00 €');

    // Ohne Touch (Desktop): kein Tastenfeld, normale Tastatur.
    const d = desktop.page;
    // Auch ohne Touch meldet das Chromium dieser Testumgebung `(pointer: coarse)`: für den Desktop auf „fein“ setzen.
    await desktop.context.addInitScript(() => {
      const echt = window.matchMedia.bind(window);
      window.matchMedia = (abfrage: string) => {
        const treffer = echt(abfrage);
        if (abfrage.replace(/\s/g, '') !== '(pointer:coarse)') return treffer;
        return new Proxy(treffer, {
          get: (ziel, name) => {
            if (name === 'matches') return false;
            const wert = Reflect.get(ziel, name, ziel) as unknown;
            return typeof wert === 'function' ? wert.bind(ziel) : wert;
          },
        });
      };
    });
    await d.goto(`kalender/events/${eventId}/kontingente/${kontingentId}`);
    const dfeld = d.getByLabel('Freie Eingabe');
    await dfeld.click();
    await expect(d.locator('[data-rechentastatur]')).toHaveCount(0);
    await expect(dfeld).toHaveAttribute('inputmode', 'decimal');
    await d.keyboard.type('2*3');
    await expect(d.getByText('= 6,00 €')).toBeVisible();
  } finally {
    await desktop.context.close();
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

test('Mehrfachtipp-Zähler', async ({ page, request }) => {
  const a = api(request);
  const vorher = await holeBetraege(a);
  const { eventId } = await offenesKontingent(page, a, {
    titel: `E2E Serie ${suffix()}`,
    einzahlungCent: 1000,
    tasten: BIER_TASTEN,
  });
  const konsole = beobachteConsole(page);
  const mitglied = taste(page, /E2E Bier Mitglied/);
  const extern = taste(page, /E2E Bier extern/);
  const blasen = page.getByText(/^\d+×$/);
  const stornieren = async (anzahl: number, restNachher: string) => {
    for (let i = 0; i < anzahl; i++) await storniereNeuestenEintrag(page, 'E2E Test');
    await expect(standFeld(page)).toHaveText(restNachher);
  };
  try {
    // Layout-Maße (ohne Transformation): Das Aufpoppen der Blase skaliert die Taste, verschiebt sie aber nicht.
    const layout = () =>
      mitglied.evaluate((el: Element) => {
        const h = el as HTMLElement;
        return [h.offsetLeft, h.offsetTop, h.offsetWidth, h.offsetHeight];
      });
    const vorher = await layout();
    await mitglied.click();
    await mitglied.click();
    await mitglied.click();
    await expect(mitglied.getByText('3×')).toBeVisible();
    await expect(blasen).toHaveCount(1);
    expect(await layout()).toEqual(vorher);
    await expect(standFeld(page)).toHaveText('6,70 €');

    // Die Blase verschwindet nach der Pause.
    await expect(blasen).toHaveCount(0, { timeout: 5_000 });
    await stornieren(3, '10,00 €');

    await mitglied.click();
    await mitglied.click();
    await expect(mitglied.getByText('2×')).toBeVisible();
    await extern.click();
    await expect(blasen).toHaveCount(0);
    await expect(page.getByText('1×', { exact: true })).toHaveCount(0);
    await expect(standFeld(page)).toHaveText('6,30 €');
    await stornieren(3, '10,00 €');

    await expect(page.getByText('Nicht abgestrichen')).toHaveCount(0);
    await keinHorizontalScroll(page);
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

const ZWEI_GERAETE_TASTE = { bezeichnung: 'E2E Bier Mitglied', betragCent: 110 };

test('Zwei Geräte, ein Kontingent', async ({ browser, request, baseURL }) => {
  test.setTimeout(120_000);
  const a = api(request);
  const vorher = await holeBetraege(a);
  await setzeBetraege(a, [ZWEI_GERAETE_TASTE]);
  const eventId = await legeEventAn(a, `E2E Zwei Geräte ${suffix()}`);
  const kontingentId = await legeKontingentAn(a, {
    eventId,
    art: 'vorauszahlung',
    externName: 'E2E Zwei Geräte',
    einzahlungCent: 500,
    tasten: [ZWEI_GERAETE_TASTE],
  });
  const optionen = {
    baseURL: baseURL ?? '',
    storageState: '.auth/state.json',
    viewport: { width: 375, height: 812 },
  };
  const kontextA = await browser.newContext(optionen);
  const kontextB = await browser.newContext(optionen);
  try {
    const geraetA = await kontextA.newPage();
    const geraetB = await kontextB.newPage();
    // Abrufe des Kontingents durch Gerät B zählen (die Seite lädt alle 10 s und beim Fokus neu).
    let abrufeB = 0;
    geraetB.on('request', (r) => {
      if (r.method() === 'GET' && /\/api\/kontingente\/[0-9a-f-]+$/.test(r.url())) abrufeB++;
    });
    const pfad = `kalender/events/${eventId}/kontingente/${kontingentId}`;
    await geraetA.goto(pfad);
    await geraetB.goto(pfad);
    const standA = standFeld(geraetA);
    const standB = standFeld(geraetB);
    await expect(standA).toHaveText('5,00 €');
    await expect(standB).toHaveText('5,00 €');

    // Gerät A merkt sich jeden angezeigten Stand: Er darf beim Neuladen nie wieder steigen („zurückspringen“).
    await standA.evaluate((el) => {
      const werte = [el.textContent ?? ''];
      (window as unknown as { __werte: string[] }).__werte = werte;
      new MutationObserver(() => werte.push(el.textContent ?? '')).observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    const mitglied = taste(geraetA, /E2E Bier Mitglied/);
    for (let i = 0; i < 4; i++) await mitglied.click();
    await expect(standA).toHaveText('0,60 €');

    // Gerät B holt den Stand von selbst nach (ohne Eingabe), die Taste ist dann gesperrt (Rest unter 1,10 €).
    await expect(standB).toHaveText('0,60 €', { timeout: 25_000 });
    await expect(taste(geraetB, /E2E Bier Mitglied/)).toHaveAttribute('aria-disabled', 'true');

    // Gerät A lädt in der Zeit selbst neu und springt dabei nicht auf einen älteren Stand zurück.
    const abrufeVorher = abrufeB;
    await expect.poll(() => abrufeB - abrufeVorher, { timeout: 40_000 }).toBeGreaterThanOrEqual(2);
    const werte = (
      await geraetA.evaluate(() => (window as unknown as { __werte: string[] }).__werte)
    ).map(inCent);
    for (let i = 1; i < werte.length; i++) expect(werte[i]).toBeLessThanOrEqual(werte[i - 1] ?? 0);
  } finally {
    await kontextA.close();
    await kontextB.close();
    await raeumeEventAuf(a, eventId);
    await setzeBetraege(a, vorher);
  }
});

test('Kontingent per Rechnung: Entwurf, Stellen, Storno, neuer Entwurf', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const a = api(request);
  const s = suffix();
  const titel = `E2E Kontingent Rechnung ${s}`;
  const empfaenger = `E2E Empfänger Kontingent ${s}`;
  const vorher = await holeBetraege(a);
  await setzeBetraege(a, BETRAEGE);
  await legeEmpfaengerAn(a, { name: empfaenger });
  const eventId = await legeEventAn(a, titel);
  const konsole = beobachteConsole(page);
  const telefon = { width: 375, height: 812 };
  const desktop = { width: 1440, height: 900 };

  // Ab dem ersten Entwurf nur Links und Menü: ein Neuladen würde die Aktualisierung verdecken.
  const zurueck = () => page.getByRole('link', { name: 'Zurück', exact: true }).click();
  const filter = (name: string) =>
    page.getByRole('radiogroup').getByText(name, { exact: true }).click();
  const zeile = () => page.getByRole('row').filter({ hasText: titel });
  const zurUebersicht = async () => {
    await page
      .getByRole('navigation')
      .getByRole('link', { name: /^Finanzen/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/finanzen$/);
    await page
      .getByRole('main')
      .getByRole('link', { name: /^Kontingente/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/finanzen\/kontingente$/);
  };
  const stelle = async (): Promise<string> => {
    await zeile().getByRole('button', { name: 'Entwurf anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Rechnungs-Entwurf' })).toBeVisible();
    await waehleEmpfaenger(page, empfaenger);
    await erwarteEntwurfGespeichert(page);
    await page.getByRole('button', { name: 'Prüfen und stellen' }).click();
    const d = page.getByRole('dialog');
    await expect(d.getByRole('button', { name: 'Rechnung stellen' })).toBeVisible();
    for (const haken of await d.getByRole('checkbox').all()) await haken.check();
    await d.getByRole('button', { name: 'Rechnung stellen' }).click();
    const kopf = page.getByRole('heading', { level: 2, name: /^Rechnung \S+-\d{4}$/ });
    await expect(kopf).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Gestellt', { exact: true }).first()).toBeVisible();
    return ((await kopf.textContent()) ?? '').replace(/^Rechnung\s+/, '').trim();
  };
  const storniereRechnung = async () => {
    await page.getByRole('button', { name: 'Stornorechnung' }).click();
    const d = page.getByRole('dialog');
    await d.getByLabel('Begründung').fill('E2E Test');
    await d.getByRole('button', { name: 'Stornorechnung erstellen' }).click();
    await expect(page.getByRole('heading', { level: 2, name: /^Stornorechnung \d/ })).toBeVisible({
      timeout: 30_000,
    });
  };
  const pruefeAbschlussGesperrt = async (nummer: string) => {
    await filter('Alle');
    await page.getByRole('link', { name: titel }).click();
    await page.setViewportSize(telefon);
    await expect(
      page.getByText('Die Rechnung ist gestellt, der Abschluss lässt sich nicht mehr stornieren.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: `Zur Rechnung Nr. ${nummer}` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abschluss-Aktionen' })).toHaveCount(0);
  };

  try {
    await page.goto(`kalender/events/${eventId}`);
    await page.getByRole('button', { name: 'Kontingent anlegen' }).click();
    const anlegen = page.getByRole('dialog', { name: 'Kontingent anlegen' });
    await anlegen.getByText('Nachträglich', { exact: true }).click();
    await anlegen.getByText('Mitglied', { exact: true }).first().click();
    const mitglied = anlegen.getByRole('combobox', { name: 'Mitglied' });
    await mitglied.click();
    await mitglied.fill('Testuser3');
    await page.getByRole('option', { name: 'Testuser3 (Testuser Drei)' }).click();
    for (const name of [/^E2E Bier/, /^E2E Wein/])
      await anlegen.getByRole('checkbox', { name }).click();
    await anlegen.getByRole('button', { name: 'Weiter' }).click();
    await page
      .getByRole('dialog', { name: 'Kontingent anlegen?' })
      .getByRole('button', { name: 'Anlegen' })
      .click();
    await expect(page).toHaveURL(/\/kontingente\/[\w-]+$/);

    // Ohne Verbrauch geht „Per Rechnung“ nicht.
    const abschliessen = page.getByRole('button', { name: 'Abschließen', exact: true });
    const dlg = page.getByRole('dialog', { name: 'Abschließen' });
    await abschliessen.click();
    await expect(dlg.getByRole('radio', { name: 'Per Rechnung' })).toBeDisabled();
    await expect(
      dlg.getByText('Per Rechnung geht erst, wenn etwas abgestrichen ist.'),
    ).toBeVisible();
    await dlg.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dlg).toBeHidden();

    await taste(page, /E2E Bier/).click();
    await taste(page, /E2E Wein/).click();
    await expect(standFeld(page)).toHaveText('5,00 €');
    await abschliessen.click();
    await dlg.getByText('Per Rechnung', { exact: true }).click();
    await dlg.getByRole('button', { name: 'Weiter' }).click();
    await dlg.getByRole('button', { name: 'Abschließen', exact: true }).click();
    await expect(page.getByText('Per Rechnung, 5,00 €.')).toBeVisible();

    // Entwurf anlegen und verwerfen.
    await page.setViewportSize(desktop);
    await zurUebersicht();
    await filter('Per Rechnung');
    await zeile().getByRole('button', { name: 'Entwurf anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'Rechnungs-Entwurf' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: /^Steuersatz, .*Zeile 1$/ })).toHaveValue('19');
    await expect(page.getByText('5,00 €').filter({ visible: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Entwurf verwerfen' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Verwerfen', exact: true }).click();
    await expect(page).toHaveURL(/\/finanzen\/rechnungen$/);
    await zurueck();
    await filter('Per Rechnung');
    await expect(zeile().getByRole('button', { name: 'Entwurf anlegen' })).toBeVisible();

    // Stellen: Nummer am Kontingent, Abschluss gesperrt.
    const erste = await stelle();
    await zurueck();
    await filter('Alle');
    await zeile()
      .getByRole('link', { name: `Zur Rechnung Nr. ${erste}` })
      .click();
    await expect(page.getByRole('heading', { level: 2, name: `Rechnung ${erste}` })).toBeVisible();
    await zurueck();
    await pruefeAbschlussGesperrt(erste);

    // Storno: neuer Entwurf möglich, neue Nummer am Kontingent.
    await page.getByRole('link', { name: `Zur Rechnung Nr. ${erste}` }).click();
    await page.setViewportSize(desktop);
    await storniereRechnung();
    await zurUebersicht();
    await filter('Per Rechnung');
    const zweite = await stelle();
    expect(zweite).not.toBe(erste);
    await zurueck();
    await filter('Alle');
    await expect(zeile().getByRole('link', { name: `Zur Rechnung Nr. ${zweite}` })).toBeVisible();

    // Auch die zweite Rechnung stornieren, dann lässt sich der Abschluss aufheben.
    await pruefeAbschlussGesperrt(zweite);
    await page.getByRole('link', { name: `Zur Rechnung Nr. ${zweite}` }).click();
    await page.setViewportSize(desktop);
    await storniereRechnung();
    await zurUebersicht();
    await filter('Alle');
    await page.getByRole('link', { name: titel }).click();
    await page.setViewportSize(telefon);
    await page.getByRole('button', { name: 'Abschluss-Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Abschluss stornieren' }).click();
    const storno = page.getByRole('dialog', { name: 'Abschluss stornieren' });
    await storno.getByLabel('Begründung').fill('E2E Test');
    await storno.getByRole('button', { name: 'Stornieren', exact: true }).click();
    await expect(page.getByText('Abschluss aufgehoben')).toBeVisible();
    await expect(abschliessen).toBeVisible();
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeEventAuf(a, eventId);
    await archiviereEmpfaenger(a, empfaenger);
    await setzeBetraege(a, vorher);
  }
});

test('Kontingent Vorauszahlung ohne Rest: Abschließen ohne Rückfrage', async ({
  page,
  request,
}) => {
  const a = api(request);
  const eventId = await legeEventAn(a, `E2E Rest Null ${suffix()}`);
  const konsole = beobachteConsole(page);
  try {
    const id = await legeKontingentAn(a, {
      eventId,
      art: 'vorauszahlung',
      externName: 'E2E Leer',
      einzahlungCent: 150,
    });
    await a.post(`/api/kontingente/${id}/eintraege`, {
      idempotenzSchluessel: crypto.randomUUID(),
      typ: 'verbrauch',
      betragCent: 150,
    });
    await page.goto(`kalender/events/${eventId}/kontingente/${id}`);
    await page.getByRole('button', { name: 'Abschließen', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Abschließen' });
    await expect(dlg.getByText('Es ist kein Rest übrig.')).toBeVisible();
    await expect(dlg.getByRole('button', { name: 'Weiter' })).toHaveCount(0);
    await dlg.getByRole('button', { name: 'Abschließen', exact: true }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByRole('button', { name: 'Ja, zurückgegeben' })).toHaveCount(0);
    await expect(page.getByText('Rest ausgezahlt, 0,00 €.')).toBeVisible();
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeEventAuf(a, eventId);
  }
});

test('Kontingent Verlauf: nur die letzten 10 Einträge, Diagramm', async ({ page, request }) => {
  const a = api(request);
  const eventId = await legeEventAn(a, `E2E Verlauf ${suffix()}`);
  const konsole = beobachteConsole(page);
  try {
    const id = await legeKontingentAn(a, {
      eventId,
      art: 'vorauszahlung',
      externName: 'E2E Lang',
      einzahlungCent: 2000,
    });
    for (let i = 0; i < 11; i++)
      await a.post(`/api/kontingente/${id}/eintraege`, {
        idempotenzSchluessel: crypto.randomUUID(),
        typ: 'verbrauch',
        betragCent: 100,
      });
    await page.goto(`kalender/events/${eventId}/kontingente/${id}`);
    const eintraege = page.getByRole('button', { name: 'Eintrag-Aktionen' });
    await expect(eintraege).toHaveCount(10);
    await expect(page.getByRole('heading', { name: 'Abgestrichen über die Zeit' })).toBeVisible();
    await page.getByRole('button', { name: 'Alle 12 Einträge anzeigen' }).click();
    await expect(eintraege).toHaveCount(12);
    await page.getByRole('button', { name: 'Weniger anzeigen' }).click();
    await expect(eintraege).toHaveCount(10);
    await keinHorizontalScroll(page);
    expect(konsole()).toEqual([]);
  } finally {
    await raeumeEventAuf(a, eventId);
  }
});
