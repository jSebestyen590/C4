import { expect, test, type Locator, type Page } from '@playwright/test';
import { api, datumDe, datumIso, ich, suffix, type Api } from './helfer/api';
import { dialog, waehle } from './helfer/bedienung';
import { ladeBelegbildHoch, storniere } from './helfer/finanzen';

/**
 * Finanzer-Abläufe aus `docs/plans/finanzen-korrektheit-pruefablaeufe.md` (Desktop): Auslage erstatten und
 * stornieren, Konto mit Saldo archivieren, SumUp-Tag, zwei Kassenabrechnungen für ein Event. Buchungen bleiben
 * (GoBD); jeder Test storniert seine Buchungen und archiviert Rechnungssteller, Konten und Kassen wieder.
 */
test.use({
  viewport: { width: 1440, height: 900 },
  isMobile: false,
  hasTouch: false,
  deviceScaleFactor: 1,
});

/** Event der Kassen-Spec. Zählungen machen ein Event unlöschbar, deshalb wird es wiederverwendet. */
const KASSEN_EVENT = 'E2E Kassenabrechnung';

interface Konto {
  id: string;
  name: string;
  archiviert: boolean;
}

const konto = async (a: Api, name: string) =>
  (await a.get<Konto[]>('/api/finanzen/konten')).find((k) => k.name === name);

/** Buchungen auf einem Konto, neueste zuerst. */
const buchungenAuf = async (a: Api, kontoId: string) =>
  (
    await a.get<{ buchungen: { id: string; seq: number }[] }>('/api/finanzen/buchungen', {
      kontoId,
    })
  ).buchungen;

/** Storniert alle Buchungen eines eigenen Test-Kontos (neueste zuerst) und archiviert es. */
async function raeumeKontoAuf(a: Api, name: string): Promise<void> {
  const k = await konto(a, name);
  if (!k || k.archiviert) return;
  const alle = await buchungenAuf(a, k.id);
  for (const b of alle) {
    const d = await a.get<{ stornoVon: unknown }>(`/api/finanzen/buchungen/${b.id}`);
    if (!d.stornoVon) await storniere(a, b.id);
  }
  await a.put(`/api/finanzen/konten/${k.id}/archiv`, { archiviert: true });
}

/**
 * Setzt alle Häkchen im Dialog (Warnungen und Bestätigung) und klickt den Knopf. Warnungen zu Kontoständen können
 * erst nach dem Laden der Konten erscheinen, deshalb wird beides zusammen wiederholt.
 */
async function bestaetigeUndKlicke(d: Locator, knopf: Locator): Promise<void> {
  await expect(async () => {
    for (const box of await d.getByRole('checkbox').all()) await box.check({ timeout: 1_000 });
    await knopf.click({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
}

/** Füllt den Storno-Dialog der geöffneten Buchung aus und klickt „Stornieren“. */
async function stornoBestaetigen(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Stornieren', exact: true }).click();
  const d = dialog(page, /^Buchung Nr\. \d+ stornieren$/);
  await d.getByRole('textbox', { name: 'Begründung' }).fill('E2E Storno');
  const knopf = d.getByRole('button', { name: 'Stornieren', exact: true });
  await bestaetigeUndKlicke(d, knopf);
  return d;
}

/** Storniert im Journal und wartet, bis die App zur Gegenbuchung gewechselt ist. */
async function storniereImJournal(page: Page, buchungId: string): Promise<void> {
  await page.goto(`finanzen/journal/${buchungId}`);
  const d = await stornoBestaetigen(page);
  await expect(d).toBeHidden();
  await expect(page).not.toHaveURL(new RegExp(buchungId));
}

async function waehlePlatzhalter(page: Page, platzhalter: string, option: string): Promise<void> {
  await page.getByPlaceholder(platzhalter, { exact: true }).click();
  await page.getByRole('option', { name: option }).first().click();
}

test('Erstatteten Auslagen-Beleg stornieren', async ({ page, request }) => {
  const a = api(request);
  const lauf = suffix();
  const laden = `E2E Laden ${lauf}`;
  const testuser = await ich(a);
  let belegId = '';
  interface Beleg {
    nummer: string;
    buchung: { id: string; seq: number };
    erstattung: { buchung: { id: string; seq: number } } | null;
  }
  const beleg = () => a.get<Beleg>(`/api/finanzen/belege/${belegId}`);
  try {
    await page.goto('finanzen/belege/neu');
    await ladeBelegbildHoch(page, `E2E-auslage-${lauf}.png`);
    const steller = page.getByPlaceholder('Rechnungssteller suchen');
    await steller.fill(laden);
    await page.getByRole('option', { name: new RegExp(laden) }).click();
    await expect(steller).toHaveValue(laden);
    const belegdatum = page.getByRole('textbox', { name: 'Belegdatum' });
    await belegdatum.fill(datumDe(datumIso()));
    await belegdatum.blur();
    await page.getByRole('textbox', { name: 'Belegsumme (brutto)' }).fill('1,00');
    await page
      .getByRole('combobox', { name: 'Artikel, Kategorien, neue Zeile' })
      .fill('E2E Artikel');
    // Mit dem Artikel rutscht die neue Zeile nach Zeile 1; ein Klick währenddessen öffnet die Liste nicht.
    await expect(async () => {
      await page.getByRole('combobox', { name: 'Kategorie, Kategorien, Zeile 1' }).click();
      await page
        .getByRole('option', { name: 'Einkauf', exact: true })
        .filter({ visible: true })
        .click({ timeout: 2_000 });
    }).toPass({ timeout: 10_000 });
    await page.getByRole('textbox', { name: 'Anzahl, Kategorien, Zeile 1' }).fill('1');
    await page.getByRole('textbox', { name: 'Preis, Kategorien, Zeile 1' }).fill('1,00');
    await waehlePlatzhalter(page, 'Zahlweg wählen', 'Auslage eines Mitglieds');
    const mitglied = page.getByRole('combobox', { name: /Mitglied \(hat bezahlt\)/ });
    await mitglied.fill(testuser.username);
    await page.getByRole('option', { name: new RegExp(testuser.username) }).click();
    await page.getByRole('button', { name: 'Prüfen und buchen', exact: true }).click();
    const pruefen = dialog(page, 'Beleg prüfen und buchen');
    const buchen = pruefen.getByRole('button', { name: 'Buchen', exact: true });
    // „Weiteren Beleg erfassen“ lässt die Seite auf einem leeren Beleg, die Id kommt aus der Antwort.
    const gebucht = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/buchen'),
    );
    await bestaetigeUndKlicke(pruefen, buchen);
    belegId = ((await (await gebucht).json()) as { id: string }).id;
    await expect(pruefen).toBeHidden();
    const { nummer, buchung } = await beleg();

    await page.goto('finanzen/auslagen');
    await page.getByRole('checkbox', { name: `Beleg ${nummer} wählen` }).check();
    await page.getByRole('button', { name: '1 erstatten (1,00 €)' }).click();
    const erstatten = dialog(page, 'Auslagen erstatten');
    await erstatten.getByRole('button', { name: 'Erstattung buchen' }).click();
    await expect(erstatten).toBeHidden();
    await expect(page.getByRole('checkbox', { name: `Beleg ${nummer} wählen` })).toHaveCount(0);
    const erstattung = (await beleg()).erstattung!.buchung;

    await page.goto(`finanzen/journal/${buchung.id}`);
    const abgelehnt = await stornoBestaetigen(page);
    await expect(abgelehnt).toContainText(
      `Der Beleg ist schon erstattet. Storniere zuerst die Erstattung Nr. ${erstattung.seq}, dann den Beleg.`,
    );

    await storniereImJournal(page, erstattung.id);
    await storniereImJournal(page, buchung.id);
    await page.goto(`finanzen/belege/${belegId}`);
    await expect(page.getByRole('heading', { name: `Beleg ${nummer}` })).toBeVisible();
    await expect(page.getByText('Storniert', { exact: true })).toBeVisible();
  } finally {
    if (belegId) {
      const b = await beleg();
      if (b.erstattung) await storniere(a, b.erstattung.buchung.id);
      await storniere(a, b.buchung.id);
    }
    const entwurf = /\/entwurf\/([^/]+)$/.exec(page.url())?.[1];
    if (entwurf) await a.loesche(`/api/finanzen/beleg-entwuerfe/${entwurf}`);
    const liste = await a.get<{ id: string; name: string }[]>('/api/finanzen/rechnungssteller');
    for (const r of liste.filter((x) => x.name === laden))
      await a.patch(`/api/finanzen/rechnungssteller/${r.id}`, { archiviert: true });
  }
});

test('Konto mit Saldo archivieren', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Fach ${suffix()}`;
  try {
    await page.goto('finanzen/konten');
    await page.getByRole('button', { name: 'Konto anlegen' }).click();
    const anlegen = dialog(page, 'Konto anlegen');
    await anlegen.getByRole('textbox', { name: 'Name' }).fill(name);
    await anlegen.getByRole('combobox', { name: /^Art/ }).click();
    await page.getByRole('option', { name: 'Bargeld' }).click();
    await anlegen.getByRole('combobox', { name: /Übergeordnetes Konto/ }).click();
    await page.getByRole('option', { name: 'Safe', exact: true }).click();
    await anlegen.getByRole('button', { name: 'Anlegen' }).click();
    await expect(anlegen).toBeHidden();

    await page.goto('finanzen/buchen');
    await page.getByRole('textbox', { name: 'Buchungstext' }).fill(name);
    await waehle(page, 'Von', 'Bank (Fyrst)');
    await waehle(page, 'Nach', name);
    await page.getByRole('textbox', { name: 'Betrag' }).fill('1,00');
    await page.getByRole('button', { name: 'Prüfen und buchen', exact: true }).click();
    const pruefen = dialog(page, 'Buchung prüfen');
    const buchen = pruefen.getByRole('button', { name: 'Jetzt buchen' });
    await bestaetigeUndKlicke(pruefen, buchen);
    await expect(pruefen).toBeHidden();
    const id = (await konto(a, name))!.id;
    const [umbuchung] = await buchungenAuf(a, id);

    const archivieren = async () => {
      await page.getByRole('button', { name: `Aktionen für ${name}` }).click();
      await page.getByRole('menuitem', { name: 'Archivieren' }).click();
    };
    await page.goto('finanzen/konten');
    await archivieren();
    await expect(
      page.getByText(`Das Konto „${name}“ hat noch einen Saldo von 1,00 €. Buche ihn zuerst um.`),
    ).toBeVisible();

    await storniereImJournal(page, umbuchung!.id);
    await page.goto('finanzen/konten');
    await archivieren();
    await expect(page.getByRole('button', { name: `Aktionen für ${name}` })).toHaveCount(0);
    await page.getByRole('button', { name: 'Aktionen für Safe', exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Bearbeiten' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Archivieren' })).toHaveCount(0);
  } finally {
    await raeumeKontoAuf(a, name);
  }
});

test('SumUp-Tag buchen und stornieren', async ({ page, request }) => {
  const a = api(request);
  interface Gruppe {
    key: string;
    anzahl: number;
    summeCent: number;
    eventId: string | null;
    eventTitel: string | null;
  }
  const uebersicht = () => a.get<{ gruppen: Gruppe[]; saldoCent: number }>('/api/finanzen/sumup');
  const vorher = await uebersicht();
  const gruppe = vorher.gruppen
    .filter((g) => g.eventTitel === 'E2E Nachweis' && g.summeCent > 0)
    .at(-1);
  test.skip(!gruppe, 'Auf dev gibt es keinen offenen, buchbaren SumUp-Tag eines E2E-Events.');
  const { key, summeCent, eventId } = gruppe!;
  const { sumupCent: amEventVorher } = await a.get<{ sumupCent: number | null }>(
    '/api/kassen/zaehlungen',
    { eventId: eventId! },
  );
  const euro = (cent: number) =>
    new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(cent / 100);
  let buchungId = '';
  try {
    await page.goto('finanzen/sumup');
    const saldo = page.getByText('Saldo SumUp-Guthaben:');
    await expect(saldo).toContainText(euro(vorher.saldoCent));
    const knopf = page.locator(`[data-sumup-buchen="${key}"]`);
    await knopf.click();
    const d = dialog(page, 'SumUp-Zahlungen buchen');
    const antwort = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/api/finanzen/sumup/buchen'),
    );
    await d.getByRole('button', { name: 'Jetzt buchen' }).click();
    const { seq } = (await (await antwort).json()) as { seq: number };
    const { buchungen } = await a.get<{ buchungen: { id: string; seq: number }[] }>(
      '/api/finanzen/buchungen',
    );
    buchungId = buchungen.find((b) => b.seq === seq)!.id;
    await expect(d).toBeHidden();
    await expect(knopf).toHaveCount(0);
    await expect(saldo).toContainText(euro(vorher.saldoCent + summeCent));

    await page.goto(`kalender/events/${eventId}`);
    await expect(
      page.locator('.mantine-Paper-root').filter({ hasText: 'SumUp (Karte)' }),
    ).toContainText(euro((amEventVorher ?? 0) + summeCent));

    await storniereImJournal(page, buchungId);
    await page.goto('finanzen/sumup');
    await expect(knopf).toBeEnabled();
    await expect(saldo).toContainText(euro(vorher.saldoCent));
  } finally {
    if (buchungId) await storniere(a, buchungId);
  }
});

/** Das Event der Kassen-Spec (ein Sonderevent), bei Bedarf neu angelegt. */
async function kassenEvent(a: Api, titel = KASSEN_EVENT, stundenHer = 1): Promise<string> {
  const events = await a.get<{ id: string; titel: string | null; abgesagt: boolean }[]>(
    '/api/kalender/events',
    // A Kasse can only be counted until a week after the event.
    { von: datumIso(-6), bis: datumIso(30) },
  );
  const da = events.find((e) => e.titel === titel && !e.abgesagt);
  if (da) return da.id;
  const kategorien = await a.get<{ id: string; name: string }[]>('/api/kalender/kategorien');
  const { id } = await a.post<{ id: string }>('/api/kalender/events', {
    titel,
    beschreibung: '',
    kategorieId: kategorien.find((k) => k.name === 'Sonderevent')!.id,
    beginn: new Date(Date.now() - stundenHer * 3_600_000).toISOString(),
    ende: new Date(Date.now() + 3_600_000).toISOString(),
    schichten: [],
    teilnahmeStatus: null,
    eingeladen: [],
    bilderOrdner: false,
  });
  return id;
}

test('Zwei Kassenabrechnungen für ein Event', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Kasse ${suffix()}`;
  const eventId = await kassenEvent(a);
  const buchungen: string[] = [];
  try {
    await page.goto('finanzen/kassen');
    await page.getByRole('button', { name: 'Kasse anlegen' }).click();
    const anlegen = dialog(page, 'Kasse anlegen');
    await anlegen.getByRole('textbox', { name: 'Name' }).fill(name);
    await anlegen.getByPlaceholder('Erlöskonto suchen').click();
    await page.getByRole('option', { name: 'Erlöse Test' }).click();
    await anlegen.getByPlaceholder('Fach suchen').click();
    await page.getByRole('option', { name: 'Safeinhalt' }).click();
    // The Kasse goes out with one 5 € note, so the first settling moves nothing.
    await anlegen.getByRole('textbox', { name: 'Anzahl 5,00 €' }).fill('1');
    await anlegen.getByRole('button', { name: 'Anlegen' }).click();
    await expect(anlegen).toBeHidden();
    const kontoId = (await konto(a, name))!.id;

    // Die Zeile der Kasse auf der Event-Seite (das Event kann Zählungen früherer Läufe tragen).
    const zeile = page
      .locator('.mantine-Paper-root')
      .filter({ has: page.getByText(name, { exact: true }) })
      .filter({ hasText: /vorläufig|abgerechnet/ });
    const abgerechnet = zeile.getByRole('row').filter({ hasText: 'Finanzer:in' });

    /** Zählt am Event: je ein Stück der Nennwerte. */
    const zaehle = async (nennwerte: string[], summe: string) => {
      await page.goto(`kalender/events/${eventId}`);
      await page.getByRole('button', { name: 'Kasse zählen', exact: true }).click();
      const d = dialog(page, /Kasse zählen|Zählung speichern\?/);
      await d.getByRole('combobox', { name: 'Kasse', exact: true }).selectOption({ label: name });
      for (const n of nennwerte) await d.getByRole('textbox', { name: `Anzahl ${n}` }).fill('1');
      await d.getByRole('button', { name: 'Weiter' }).click();
      await expect(d).toContainText(`Zählung über ${summe}`);
      await d.getByRole('button', { name: 'Speichern' }).click();
      await expect(d).toBeHidden();
    };

    const rechneAb = async (istWerte: string[]) => {
      await page.goto(`finanzen/kassen/${kontoId}/abrechnen`);
      for (const n of istWerte) {
        await page.getByRole('textbox', { name: `Ist ${n}` }).fill('1');
      }
      await page.getByRole('button', { name: 'Prüfen und abrechnen' }).click();
      const d = dialog(page, 'Abrechnung prüfen');
      const knopf = d.getByRole('button', { name: 'Abrechnen und buchen' });
      await bestaetigeUndKlicke(d, knopf);
      await expect(page).toHaveURL(/\/finanzen\/kassen\/abrechnungen\/[^/]+$/);
      const neu = (await buchungenAuf(a, kontoId)).filter((b) => !buchungen.includes(b.id));
      expect(neu).toHaveLength(1);
      buchungen.push(neu[0]!.id);
    };

    await zaehle(['5,00 €'], '5,00 €');
    await expect(zeile.getByText('vorläufig', { exact: true })).toBeVisible();
    await rechneAb(['5,00 €']);
    await zaehle(['5,00 €', '2,00 €', '1,00 €'], '8,00 €');
    await rechneAb(['5,00 €', '2,00 €', '1,00 €']);

    await page.goto(`kalender/events/${eventId}`);
    await expect(abgerechnet).toContainText('8,00 €');
    await expect(zeile.getByText('abgerechnet', { exact: true })).toBeVisible();

    // Zweite Abrechnung stornieren, alles innerhalb der App: ein Neuladen würde den Cache verwerfen,
    // um dessen Aktualisierung es hier geht.
    await page.evaluate(() => Object.assign(window, { e2eOhneNeuladen: true }));
    const gesehen = Date.now();
    const navigation = page.getByRole('navigation');
    await navigation.locator('a[href$="/finanzen"]').click();
    await page.getByRole('main').locator('a[href$="/finanzen/journal"]').click();
    const zweite = (await buchungenAuf(a, kontoId)).find((b) => b.id === buchungen[1])!;
    await page
      .getByRole('main')
      .locator(`a[href$="/finanzen/journal/${zweite.id}"]`)
      .filter({ visible: true })
      .first()
      .click();
    const d = await stornoBestaetigen(page);
    await expect(d).toBeHidden();
    await expect(page).not.toHaveURL(new RegExp(zweite.id));
    await expect(async () => {
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`/kalender/events/${eventId}$`), { timeout: 1_000 });
    }).toPass();
    await expect(abgerechnet).toContainText('5,00 €');
    expect(await page.evaluate(() => 'e2eOhneNeuladen' in window)).toBe(true);
    expect(Date.now() - gesehen, 'zurück am Event innerhalb von 30 s').toBeLessThan(30_000);

    await storniereImJournal(page, buchungen[0]!);
    await page.goto(`kalender/events/${eventId}`);
    await expect(zeile.getByText('vorläufig', { exact: true })).toBeVisible();

    await page.goto('finanzen/konten');
    await page.getByRole('button', { name: `Aktionen für ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Archivieren' }).click();
    await expect(page.getByRole('button', { name: `Aktionen für ${name}` })).toHaveCount(0);
  } finally {
    await raeumeKontoAuf(a, name);
  }
});

/** Legt per API eine Kasse mit leerem Grundbestand an (Bestand 0, nichts gebucht). */
async function legeKasseAn(a: Api, name: string): Promise<string> {
  const konten = await a.get<Konto[]>('/api/finanzen/konten');
  const id = (konto: string) => konten.find((k) => k.name === konto && !k.archiviert)!.id;
  const { kontoId } = await a.post<{ kontoId: string }>('/api/finanzen/kassen', {
    name,
    grundbestand: [],
    standardErloesKontoId: id('Erlöse Test'),
    standardZielFachId: id('Safeinhalt'),
  });
  return kontoId;
}

const archiviere = (a: Api, kontoId: string) =>
  a.put(`/api/finanzen/konten/${kontoId}/archiv`, { archiviert: true });

test('Rückfrage bei leerer Kasse', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Kasse leer ${suffix()}`;
  const eventId = await kassenEvent(a);
  let kontoId = '';
  try {
    kontoId = await legeKasseAn(a, name);
    await a.post('/api/kassen/zaehlungen', {
      idempotenzSchluessel: crypto.randomUUID(),
      kontoId,
      eventId,
      ist: [],
    });

    await page.goto('finanzen/kassen');
    await page
      .getByRole('row')
      .filter({ hasText: name })
      .getByRole('link', { name: 'Abrechnen' })
      .click();
    const erstesFeld = page.getByRole('textbox', { name: 'Ist 0,01 €' });
    await expect(erstesFeld).toBeFocused();

    const pruefen = page.getByRole('button', { name: 'Prüfen und abrechnen' });
    const leer = dialog(page, 'Ist die Kasse wirklich leer?');
    const zusammenfassung = dialog(page, 'Abrechnung prüfen');
    await pruefen.click();
    await expect(leer).toBeVisible();
    await leer.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await pruefen.click();
    await expect(leer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await expect(erstesFeld).toBeFocused();
    await page.keyboard.press('Control+Enter');
    await leer.getByRole('button', { name: 'Ja, Kasse ist leer' }).click();
    await expect(zusammenfassung).toBeVisible();
    await zusammenfassung.getByRole('button', { name: 'Zurück zur Eingabe' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await erstesFeld.fill('0');
    await pruefen.click();
    await expect(zusammenfassung).toBeVisible();
    await expect(leer).toHaveCount(0);
  } finally {
    if (kontoId) await archiviere(a, kontoId);
  }
});

test.describe('am Telefon', () => {
  test.use({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });

  test('Kasse am Event erneut zählen', async ({ page, request }, testInfo) => {
    const a = api(request);
    const lauf = suffix();
    const namen = { a: `E2E Kasse A ${lauf}`, b: `E2E Kasse B ${lauf}` };
    // Die Kassen-Festlegung gehört dem ganzen Event: parallele Läufe brauchen je ein eigenes.
    const eventId = await kassenEvent(a, `E2E Kassenzählung ${testInfo.parallelIndex}`);
    const konten: string[] = [];
    try {
      konten.push(await legeKasseAn(a, namen.a));
      konten.push(await legeKasseAn(a, namen.b));
      await a.put(`/api/finanzen/events/${eventId}/kassen`, { kontoIds: konten });

      const d = dialog(page, /Kasse zählen|Zählung speichern\?/);
      const kasse = d.getByRole('combobox', { name: 'Kasse', exact: true });
      const gewaehlt = kasse.locator('option:checked');
      const felder = d.getByRole('textbox', { name: /^Anzahl / });
      const einEuro = d.getByRole('textbox', { name: 'Anzahl 1,00 €' });
      const hinweis = d.getByText(/Die Werte der letzten Zählung von .* sind vorausgefüllt\./);
      const oeffnen = () => page.getByRole('button', { name: 'Kasse zählen', exact: true }).click();
      const erwarteLeer = async () => {
        await expect(einEuro).toHaveValue('');
        for (const f of await felder.all()) await expect(f).toHaveValue('');
        await expect(hinweis).toHaveCount(0);
      };
      const waehleKasse = async (name: string) => {
        await kasse.selectOption({ label: name });
        await expect(gewaehlt).toHaveText(name);
      };

      await page.goto(`kalender/events/${eventId}`);
      await oeffnen();
      await expect(gewaehlt).toHaveText(namen.a);
      await erwarteLeer();

      await einEuro.fill('4');
      await d.getByRole('button', { name: 'Weiter' }).click();
      await expect(d).toContainText('Zählung über 4,00 €');
      await d.getByRole('button', { name: 'Speichern' }).click();
      await expect(d).toBeHidden();

      await oeffnen();
      await expect(gewaehlt).toHaveText(namen.b);
      await erwarteLeer();

      await waehleKasse(namen.a);
      await expect(hinweis).toBeVisible();
      await expect(einEuro).toHaveValue('4');
      // Nur das eine Feld ist gefüllt.
      expect(
        (await felder.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).filter(
          Boolean,
        ),
      ).toEqual(['4']);

      await waehleKasse(namen.b);
      await erwarteLeer();
    } finally {
      await a.loesche(`/api/finanzen/events/${eventId}/kassen`);
      for (const id of konten) await archiviere(a, id);
    }
  });

  test('Kasse nur am spätesten Event zählbar', async ({ page, request }, testInfo) => {
    const a = api(request);
    const lauf = suffix();
    const namen = { a: `E2E Kasse A ${lauf}`, b: `E2E Kasse B ${lauf}` };
    const ids = [
      await kassenEvent(a, `E2E Kassensperre A ${testInfo.parallelIndex}`, 3),
      await kassenEvent(a, `E2E Kassensperre B ${testInfo.parallelIndex}`, 2),
    ];
    // Wiederverwendete Events: Die Reihenfolge ergibt sich aus dem Beginn, nicht aus dem Titel.
    const alle = await a.get<{ id: string; beginn: string }[]>('/api/kalender/events', {
      von: datumIso(-7),
      bis: datumIso(30),
    });
    const [frueh, spaet] = alle
      .filter((e) => ids.includes(e.id))
      .sort((x, y) => Date.parse(x.beginn) - Date.parse(y.beginn))
      .map((e) => e.id);
    const zaehle = (eventId: string, kontoId: string, anzahl: number) =>
      a.post('/api/kassen/zaehlungen', {
        idempotenzSchluessel: crypto.randomUUID(),
        kontoId,
        eventId,
        ist: [{ nennwertCent: 1000, anzahl }],
      });
    const konten: string[] = [];
    try {
      konten.push(await legeKasseAn(a, namen.a));
      konten.push(await legeKasseAn(a, namen.b));
      await a.put(`/api/finanzen/events/${frueh}/kassen`, { kontoIds: konten });

      await zaehle(frueh!, konten[0]!, 9);
      await zaehle(spaet!, konten[0]!, 11);
      // Der Server lehnt das frühere Event ab, das späteste bleibt zählbar.
      await expect(zaehle(frueh!, konten[0]!, 8)).rejects.toThrow(/400/);
      await zaehle(spaet!, konten[0]!, 12);

      await page.goto(`kalender/events/${frueh}`);
      await expect(page.getByText(/^Schon bei einem späteren Event gezählt/)).toHaveCount(1);
      await page.getByRole('button', { name: 'Kasse zählen', exact: true }).click();
      const kasse = dialog(page, 'Kasse zählen').getByRole('combobox', {
        name: 'Kasse',
        exact: true,
      });
      await expect(kasse.locator('option:checked')).toHaveText(namen.b);
      await expect(kasse.locator('option', { hasText: namen.a })).toBeDisabled();
    } finally {
      await a.loesche(`/api/finanzen/events/${frueh}/kassen`);
      for (const id of konten) await archiviere(a, id);
    }
  });
});
