import { expect, test, type Page } from '@playwright/test';
import { api, datumIso, suffix, type Api } from './helfer/api';
import { berlinZeit, dialog, setzeFeld, waehle } from './helfer/bedienung';

interface Kategorie {
  id: string;
  name: string;
  art: string;
  dauer: string;
  archiviert: boolean;
}

interface Dienstform {
  id: string;
  name: string;
  archiviert: boolean;
}

/** Eintägige Dienste-Kategorie, möglichst „Barabend“. */
async function diensteKategorie(a: Api): Promise<Kategorie> {
  const alle = await a.get<Kategorie[]>('/api/kalender/kategorien');
  const passend = alle.filter(
    (k) => k.art === 'dienste' && k.dauer === 'eintaegig' && !k.archiviert,
  );
  const treffer = passend.find((k) => k.name === 'Barabend') ?? passend[0];
  if (!treffer) throw new Error('Keine eintägige Dienste-Kategorie');
  return treffer;
}

/** Aktive Dienstform, möglichst „Bar“. */
async function dienstform(a: Api): Promise<Dienstform> {
  const alle = await a.get<Dienstform[]>('/api/kalender/dienstformen');
  const aktiv = alle.filter((d) => !d.archiviert);
  const treffer = aktiv.find((d) => d.name === 'Bar') ?? aktiv[0];
  if (!treffer) throw new Error('Keine Dienstform');
  return treffer;
}

/**
 * Event 18:00–21:00 am Tag `tage` relativ zu heute mit Aufbau (Minimum 1, Wunsch 2) davor und, wenn `betrieb` gesetzt
 * ist, einer Betriebs-Schicht (Minimum 2, Wunsch 3).
 */
async function legeDiensteEventAn(
  a: Api,
  titel: string,
  tage: number,
  betrieb?: Dienstform,
): Promise<string> {
  const tag = datumIso(tage);
  const beginn = berlinZeit(tag, '18:00');
  const ende = berlinZeit(tag, '21:00');
  const { id } = await a.post<{ id: string }>('/api/kalender/events', {
    titel,
    beschreibung: '',
    kategorieId: (await diensteKategorie(a)).id,
    beginn,
    ende,
    schichten: [
      { art: 'aufbau', beginn: berlinZeit(tag, '16:00'), ende: beginn, minimum: 1, wunsch: 2 },
      ...(betrieb
        ? [
            {
              art: 'betrieb',
              beginn,
              ende,
              bedarfe: [{ dienstformId: betrieb.id, minimum: 2, wunsch: 3 }],
            },
          ]
        : []),
    ],
    teilnahmeStatus: null,
    eingeladen: [],
    bilderOrdner: false,
  });
  return id;
}

/** Räumt ein Event auf: erst alle Dienste löschen, dann das Event. */
async function raeumeKalenderEventAuf(a: Api, id: string | undefined): Promise<void> {
  if (!id) return;
  const event = await a.get<{ schichten: { dienste: { id: string }[] }[] }>(
    `/api/kalender/events/${id}`,
  );
  for (const d of event.schichten.flatMap((s) => s.dienste)) {
    await a.loesche(`/api/kalender/dienste/${d.id}`);
  }
  const antwort = await a.loesche(`/api/kalender/events/${id}`);
  expect(antwort.ok(), `Event ${id} löschen: ${antwort.status()}`).toBe(true);
}

/** IDs der Events mit diesem Titel am Tag `datum` (`YYYY-MM-DD`). */
async function eventsMitTitel(a: Api, datum: string, titel: string): Promise<string[]> {
  const liste = await a.get<{ id: string; titel: string }[]>('/api/kalender/events', {
    von: datum,
    bis: datum,
  });
  return liste.filter((e) => e.titel === titel).map((e) => e.id);
}

/** Knopf „Eintragen“ der n-ten Schicht (Aufbau vor Betrieb). */
const eintragen = (page: Page, n = 0) =>
  page.getByRole('button', { name: 'Eintragen', exact: true }).nth(n);

async function trageMichEin(page: Page): Promise<void> {
  await eintragen(page).click();
  await dialog(page).getByRole('button', { name: 'Eintragen', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
}

test('Event: Eintragen und Andere eintragen', async ({ page, request }) => {
  const a = api(request);
  const form = await dienstform(a);
  let id: string | undefined;
  try {
    id = await legeDiensteEventAn(a, `E2E Schichten ${suffix()}`, 1, form);
    await page.goto(`kalender/events/${id}`);
    await expect(page.getByText('Es fehlt noch 1 Person')).toBeVisible();
    await expect(page.getByText(`Es fehlen noch 2 Personen (${form.name})`)).toBeVisible();

    await page.getByRole('button', { name: 'Andere eintragen' }).first().click();
    await page.getByRole('menuitem', { name: 'Mitglied eintragen' }).click();
    const mitglied = dialog(page, 'Mitglied eintragen');
    await expect(mitglied.getByRole('combobox', { name: 'Mitglieder' })).toBeVisible();
    await mitglied.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog(page)).toHaveCount(0);

    await trageMichEin(page);
    await expect(page.getByText('1 weitere Person wäre gut')).toBeVisible();
    await expect(page.getByText('Du bist in dieser Schicht schon eingetragen.')).toBeVisible();
    await expect(eintragen(page)).toBeDisabled();
    await expect(eintragen(page, 1)).toBeEnabled();
  } finally {
    await raeumeKalenderEventAuf(a, id);
  }
});

test('Event: abgesagt und beendet', async ({ page, request }) => {
  const a = api(request);
  const sfx = suffix();
  let abgesagt: string | undefined;
  let beendet: string | undefined;
  try {
    abgesagt = await legeDiensteEventAn(a, `E2E Abgesagt ${sfx}`, 1, await dienstform(a));
    await a.put(`/api/kalender/events/${abgesagt}/absage`, { abgesagt: true });
    beendet = await legeDiensteEventAn(a, `E2E Beendet ${sfx}`, -1);

    await page.goto(`kalender/events/${abgesagt}`);
    await expect(
      page.getByText('Das Event ist abgesagt, daher kann man sich nicht eintragen.').first(),
    ).toBeVisible();
    for (const n of [0, 1]) {
      await expect(eintragen(page, n)).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Andere eintragen' }).nth(n)).toBeDisabled();
    }

    await page.goto(`kalender/events/${beendet}`);
    await trageMichEin(page);
    await expect(page.getByText('Du bist in dieser Schicht schon eingetragen.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Austragen' })).toBeVisible();
  } finally {
    await raeumeKalenderEventAuf(a, abgesagt);
    await raeumeKalenderEventAuf(a, beendet);
  }
});

test('Event anlegen und Verwerfen-Dialog', async ({ page, request }) => {
  const a = api(request);
  const kategorie = await diensteKategorie(a);
  const titel = `E2E Anlegen ${suffix()}`;
  const datum = datumIso(15);
  const schritt2 = page.getByText('Schritt 2 von 2: Details');
  const titelFeld = page.getByRole('textbox', { name: 'Titel (optional)' });
  const zurueck = page.getByRole('link', { name: /^Zurück/ });

  /** Datum setzen und weiter; die Frage nach dem Serien-Event kommt nur an manchen Tagen. */
  const bisSchritt2 = async () => {
    await setzeFeld(page, 'Datum', datum);
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    const zusaetzlich = page.getByRole('button', { name: 'Zusätzlich anlegen' });
    await expect(schritt2.or(zusaetzlich)).toBeVisible();
    if (await zusaetzlich.isVisible()) await zusaetzlich.click();
    await expect(schritt2).toBeVisible();
  };

  try {
    await page.goto('kalender/events/neu');
    await expect(page.getByText('Schritt 1 von 2: Vorlage und Datum')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Vorlage' })).toHaveValue('Ohne Vorlage');

    await setzeFeld(page, 'Datum', '');
    await expect(page.getByRole('button', { name: 'Weiter', exact: true })).toBeDisabled();
    await expect(page.getByText('Wähle zuerst ein Datum.')).toBeVisible();

    await bisSchritt2();
    await page.getByRole('link', { name: 'Abbrechen' }).click();
    await expect(page).not.toHaveURL(/\/events\/neu/);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.goto('kalender/events/neu');
    await bisSchritt2();
    await titelFeld.fill(titel);
    await zurueck.click();
    const verwerfen = dialog(page, 'Eingabe verwerfen?');
    await verwerfen.getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(verwerfen).toHaveCount(0);
    await expect(titelFeld).toHaveValue(titel);
    await zurueck.click();
    await verwerfen.getByRole('button', { name: 'Verwerfen' }).click();
    await expect(page).not.toHaveURL(/\/events\/neu/);
    expect(await eventsMitTitel(a, datum, titel)).toEqual([]);

    await page.goto('kalender/events/neu');
    await bisSchritt2();
    await titelFeld.fill(titel);
    await waehle(page, 'Kategorie', new RegExp(`^${kategorie.name} ·`));
    await page.getByRole('button', { name: 'Event anlegen' }).click();
    await expect(page).toHaveURL(/\/kalender\/events\/(?!neu)[^/?]+$/);
    await expect(page.getByRole('heading', { name: titel })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    for (const id of await eventsMitTitel(a, datum, titel)) await raeumeKalenderEventAuf(a, id);
  }
});
