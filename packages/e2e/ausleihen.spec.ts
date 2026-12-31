import { expect, test, type Page } from '@playwright/test';
import { api, datumIso, suffix, type Api } from './helfer/api';
import { dialog, meldungenSchliessen, waehle, zahlFeld } from './helfer/bedienung';

interface Angelegt {
  id: string;
}

/** Räumt Ausleihen (am Kommentar erkannt), Gegenstand, Kategorie und Lagerorte dieses Laufs auf. */
async function aufraeumen(
  a: Api,
  ids: { kommentar: string; gegenstand?: string; kategorie?: string; orte: string[] },
): Promise<void> {
  const liste = await a.get<{ id: string; kommentar: string | null }[]>('/api/inventar/ausleihen');
  for (const x of liste.filter((l) => l.kommentar === ids.kommentar)) {
    await a.loesche(`/api/inventar/ausleihen/${x.id}`);
  }
  if (ids.gegenstand) {
    await a.put(`/api/inventar/gegenstaende/${ids.gegenstand}/plaetze`, { plaetze: [] });
    const antwort = await a.loesche(`/api/inventar/gegenstaende/${ids.gegenstand}`);
    expect(antwort.ok(), `Gegenstand löschen: ${antwort.status()}`).toBe(true);
  }
  if (ids.kategorie) await a.loesche(`/api/inventar/kategorien/${ids.kategorie}`);
  for (const ort of ids.orte) await a.loesche(`/api/lagerorte/${ort}`);
}

const zurueckgeben = async (page: Page, name: string, anzahl: number) => {
  await page
    .getByRole('checkbox', { name: `${name} zurückgeben` })
    .first()
    .check();
  await page.getByRole('button', { name: `Zurückgeben (${anzahl})` }).click();
};

test('Ausleihe: Beginn nach Rückgabe', async ({ page, request }) => {
  const a = api(request);
  const s = suffix();
  const name = `E2E Bierbank ${s}`;
  const kommentar = `E2E Ausleihe ${s}`;
  const ids: Parameters<typeof aufraeumen>[1] = { kommentar, orte: [] };

  try {
    const orte = [`E2E Ort A ${s}`, `E2E Ort B ${s}`];
    for (const ort of orte) {
      const { id } = await a.post<Angelegt>('/api/lagerorte', { name: ort, parentId: null });
      ids.orte.push(id);
    }
    ids.kategorie = (
      await a.post<Angelegt>('/api/inventar/kategorien', { name: `E2E Kategorie ${s}` })
    ).id;
    ids.gegenstand = (
      await a.post<Angelegt>('/api/inventar/gegenstaende', {
        name,
        kategorieId: ids.kategorie,
        teilVon: null,
        anzahl: 4,
        grund: 'gekauft',
        datum: datumIso(),
      })
    ).id;
    await a.put(`/api/inventar/gegenstaende/${ids.gegenstand}/plaetze`, {
      plaetze: ids.orte.map((lagerortId) => ({ lagerortId, ifcoId: null, anzahl: 2 })),
    });

    await page.goto('inventar/ausleihen/neu');
    await expect(page.getByRole('heading', { name: 'Verleihen', exact: true })).toBeVisible();
    await meldungenSchliessen(page);
    await page.getByLabel('An wen?').fill('Testuser2');
    await page.getByLabel(/^Geplante Rückgabe/).fill(datumIso(7));
    await page.getByLabel('Kommentar (optional)').fill(kommentar);
    await waehle(page, 'Gegenstand hinzufügen', name);
    for (const ort of orte) {
      const feld = zahlFeld(page, `Aus ${ort}`);
      await feld.eingabe.fill('1');
      await feld.erwarteWert(1);
    }
    await page.getByRole('button', { name: 'Verleihen', exact: true }).click();
    await dialog(page, 'Verleihen bestätigen')
      .getByRole('button', { name: 'Verleihen', exact: true })
      .click();

    await expect(page.getByRole('heading', { name: 'Verliehen an Testuser2' })).toBeVisible();
    const haken = page.getByRole('checkbox', { name: `${name} zurückgeben` });
    await expect(haken).toHaveCount(2);

    await zurueckgeben(page, name, 1);
    await expect(page.getByText(/^Zurück am /)).toHaveCount(1);
    await expect(haken).toHaveCount(1);

    await page.getByRole('link', { name: 'Bearbeiten', exact: true }).click();
    // Solange etwas offen ist, öffnet „Bearbeiten“ die ganze Seite (mit Bestätigung).
    await expect(page.getByRole('heading', { name: 'Ausleihe bearbeiten' })).toBeVisible();
    await page.getByLabel('Zeitpunkt').fill(`${datumIso(1)}T10:00`);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await dialog(page, 'Änderungen speichern')
      .getByRole('button', { name: 'Speichern', exact: true })
      .click();
    await expect(
      page.getByText('Der Beginn kann nicht nach einer erfassten Rückgabe liegen.'),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/inventar\/ausleihen\/[^/]+\/bearbeiten$/);
    // Die Seite lässt sich verlassen, ohne gespeichert zu haben.
    const offen = page.getByRole('dialog', { name: 'Änderungen speichern' });
    if (await offen.isVisible()) await offen.getByRole('button', { name: 'Abbrechen' }).click();
    await page.getByRole('link', { name: 'Abbrechen' }).click();
    await dialog(page, 'Eingabe verwerfen?').getByRole('button', { name: 'Verwerfen' }).click();
    await expect(page.getByRole('heading', { name: 'Verliehen an Testuser2' })).toBeVisible();

    await zurueckgeben(page, name, 1);
    await expect(page.getByText(/^Zurück am /)).toHaveCount(2);

    await page.getByRole('button', { name: /^Aktionen für die Ausleihe/ }).click();
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
    await dialog(page, 'Ausleihe löschen')
      .getByRole('button', { name: 'Löschen', exact: true })
      .click();
    await expect(page).toHaveURL(/\/inventar\?ansicht=verliehen$/);
    await expect(page.getByRole('heading', { name: 'Verleih' })).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    await expect(page.getByText(kommentar)).toHaveCount(0);
    await expect(page.getByText(name)).toHaveCount(0);
  } finally {
    await aufraeumen(a, ids);
  }
});
