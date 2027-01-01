import { expect, test, type Page } from '@playwright/test';
import { api, datumIso, suffix, type Api } from './helfer/api';
import { bestaetigen, dialog, meldungenSchliessen, waehle, zahlFeld } from './helfer/bedienung';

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

interface Bestand {
  ids: Parameters<typeof aufraeumen>[1];
  orte: string[];
  /** Ein Platz je Gegenstand (der erste Ort). */
  gegenstaende: Record<string, string>;
}

/** Legt Lagerort, Kategorie und je Name einen Gegenstand mit der Anzahl an einem Platz an. */
async function legeGegenstaendeAn(
  a: Api,
  s: string,
  anzahlen: Record<string, number>,
): Promise<Bestand> {
  const ort = `E2E Ort ${s}`;
  const b: Bestand = {
    ids: { kommentar: `E2E Ausleihe ${s}`, orte: [] },
    orte: [ort],
    gegenstaende: {},
  };
  const { id: ortId } = await a.post<Angelegt>('/api/lagerorte', { name: ort, parentId: null });
  b.ids.orte.push(ortId);
  b.ids.kategorie = (
    await a.post<Angelegt>('/api/inventar/kategorien', { name: `E2E Kategorie ${s}` })
  ).id;
  for (const [name, anzahl] of Object.entries(anzahlen)) {
    const { id } = await a.post<Angelegt>('/api/inventar/gegenstaende', {
      name,
      kategorieId: b.ids.kategorie,
      teilVon: null,
      anzahl,
      grund: 'gekauft',
      datum: datumIso(),
    });
    b.gegenstaende[name] = id;
    await a.put(`/api/inventar/gegenstaende/${id}/plaetze`, {
      plaetze: [{ lagerortId: ortId, ifcoId: null, anzahl }],
    });
  }
  return b;
}

/** Löscht alle Ausleihen dieses Laufs (auch die ohne Kommentar, am Empfänger erkannt) und dann den Bestand. */
async function raeumeBestandAuf(a: Api, b: Bestand | undefined, an: string): Promise<void> {
  if (!b) return;
  const liste = await a.get<{ id: string; an: string }[]>('/api/inventar/ausleihen');
  for (const x of liste.filter((l) => l.an === an)) {
    await a.loesche(`/api/inventar/ausleihen/${x.id}`);
  }
  const ids = Object.values(b.gegenstaende);
  // `aufraeumen` kennt nur einen Gegenstand: die übrigen vorher löschen.
  for (const id of ids.slice(1)) {
    await a.put(`/api/inventar/gegenstaende/${id}/plaetze`, { plaetze: [] });
    await a.loesche(`/api/inventar/gegenstaende/${id}`);
  }
  await aufraeumen(a, { ...b.ids, gegenstand: ids[0] });
}

const rueckgabeFeld = (page: Page) => page.getByLabel(/^Geplante Rückgabe/);

async function verleihenBestaetigen(page: Page): Promise<void> {
  // Prefilled once the Mitglieder are loaded; submitting earlier fails the validation.
  await expect(page.getByRole('combobox', { name: 'Organisiert von' })).toHaveValue(/\S/);
  await page.getByRole('button', { name: 'Verleihen', exact: true }).click();
  await bestaetigen(page, 'Verleihen bestätigen', 'Verleihen');
}

test('Verleihen mit Vormerkung', async ({ page, request }) => {
  const a = api(request);
  const s = suffix();
  const zelt = `E2E Zelt ${s}`;
  const lampe = `E2E Lampe ${s}`;
  const an = `E2E Test ${s}`;
  let b: Bestand | undefined;

  try {
    b = await legeGegenstaendeAn(a, s, { [zelt]: 2, [lampe]: 1 });
    const ort = b.orte[0]!;
    // Vormerkung: Ausleihe mit Beginn in der Zukunft.
    await a.post('/api/inventar/ausleihen', {
      an,
      organisiertVon: (await a.get<{ sub: string }>('/api/me')).sub,
      ausgeliehenAm: `${datumIso(10)}T10:00:00.000Z`,
      rueckgabeGeplant: datumIso(12),
      kommentar: b.ids.kommentar,
      positionen: [
        {
          gegenstandId: b.gegenstaende[lampe],
          lagerortId: b.ids.orte[0],
          ifcoId: null,
          anzahl: 1,
        },
      ],
    });

    // 1
    await page.goto('inventar/ausleihen/neu');
    await expect(page.getByRole('heading', { name: 'Verleihen', exact: true })).toBeVisible();
    await meldungenSchliessen(page);
    await waehle(page, 'Gegenstand hinzufügen', lampe);
    const haken = page.getByRole('checkbox', { name: `Verleihen aus ${ort}` });
    await expect(haken).toBeEnabled();
    await expect(haken).toBeChecked();

    // 2
    const hinweis = page.getByText(
      `Im gewählten Zeitraum nicht verfügbar und deshalb nicht dabei: ${lampe}.`,
    );
    await rueckgabeFeld(page).fill(datumIso(11));
    await expect(haken).toBeDisabled();
    await expect(hinweis).toBeVisible();

    // 3
    await rueckgabeFeld(page).fill(datumIso(5));
    await expect(hinweis).toHaveCount(0);
    await expect(haken).toBeEnabled();

    // 4
    await page.getByLabel('An wen?').fill(an);
    await rueckgabeFeld(page).fill('');
    await page.getByRole('button', { name: 'Verleihen', exact: true }).click();
    await expect(page.getByText('Bitte gib an, wann es zurückkommt.')).toBeVisible();
    await expect(rueckgabeFeld(page)).toBeFocused();
    await expect(rueckgabeFeld(page)).toBeInViewport();

    // 5
    await page.getByRole('link', { name: 'Alle Ausleihen' }).click();
    await dialog(page, 'Eingabe verwerfen?')
      .getByRole('button', { name: 'Weiter bearbeiten' })
      .click();
    await expect(page.getByLabel('An wen?')).toHaveValue(an);
    await expect(haken).toBeVisible();

    // 6
    await page.getByRole('button', { name: `${lampe} entfernen` }).click();
    await waehle(page, 'Gegenstand hinzufügen', zelt);
    const menge = zahlFeld(page, `Aus ${ort}`);
    await menge.eingabe.fill('1');
    await menge.erwarteWert(1);
    await rueckgabeFeld(page).fill(datumIso(5));
    await verleihenBestaetigen(page);
    await expect(page.getByRole('heading', { name: `Verliehen an ${an}` })).toBeVisible();
    await page.goto('inventar');
    await page.getByRole('textbox', { name: /such/i }).fill(zelt);
    await expect(page.getByRole('link', { name: new RegExp(zelt) })).toContainText(
      '1 von 2 verliehen',
    );

    // 7
    await page.goto('inventar/ausleihen/neu');
    await meldungenSchliessen(page);
    await waehle(page, 'Gegenstand hinzufügen', zelt);
    await menge.eingabe.fill('2');
    await rueckgabeFeld(page).fill(datumIso(5));
    await expect(page.getByText('Nur 1 verfügbar')).toBeVisible();
    await expect(page.getByText(/zu viel eingetragen\. Prüf die Mengen oben\./)).toBeVisible();
  } finally {
    await raeumeBestandAuf(a, b, an);
  }
});

test('Zurück nach dem Verleihen', async ({ page, request }) => {
  const a = api(request);
  const s = suffix();
  const name = `E2E Kabeltrommel ${s}`;
  const an = `E2E Test ${s}`;
  let b: Bestand | undefined;

  try {
    b = await legeGegenstaendeAn(a, s, { [name]: 3 });
    const ort = b.orte[0]!;
    const liste = page.getByRole('heading', { name: 'Verleih', exact: true });
    const verwerfen = page.getByRole('dialog', { name: 'Eingabe verwerfen?' });

    const verleihen = async () => {
      await page.getByRole('link', { name: 'Verleihen', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Verleihen', exact: true })).toBeVisible();
      await meldungenSchliessen(page);
      await waehle(page, 'Gegenstand hinzufügen', name);
      const menge = zahlFeld(page, `Aus ${ort}`);
      await menge.eingabe.fill('1');
      await menge.erwarteWert(1);
      await page.getByLabel('An wen?').fill(an);
      await rueckgabeFeld(page).fill(datumIso(3));
      await verleihenBestaetigen(page);
      await expect(page.getByRole('heading', { name: `Verliehen an ${an}` })).toBeVisible();
    };
    const zurListe = async () => {
      await page.getByRole('link', { name: 'Alle Ausleihen' }).click();
      await expect(liste).toBeVisible();
      await expect(page).toHaveURL(/\/inventar\?ansicht=verliehen$/);
      await expect(verwerfen).toHaveCount(0);
    };

    // 1-2
    await page.goto('inventar?ansicht=verliehen');
    await expect(liste).toBeVisible();
    await verleihen();
    await meldungenSchliessen(page);
    await zurListe();

    // 3
    await page.getByRole('link', { name: new RegExp(an) }).click();
    await expect(page.getByRole('heading', { name: `Verliehen an ${an}` })).toBeVisible();
    await page.getByRole('link', { name: 'Bearbeiten', exact: true }).click();
    await page.getByLabel('Kommentar (optional)').fill(b.ids.kommentar);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await bestaetigen(page, 'Änderungen speichern', 'Speichern');
    await expect(page.getByRole('heading', { name: `Verliehen an ${an}` })).toBeVisible();
    await expect(page.getByText(b.ids.kommentar)).toBeVisible();
    await meldungenSchliessen(page);
    await zurListe();

    // 4
    await verleihen();
    await page.goBack();
    await expect(liste).toBeVisible();
    await expect(page).toHaveURL(/\/inventar\?ansicht=verliehen$/);
    await expect(verwerfen).toHaveCount(0);
  } finally {
    await raeumeBestandAuf(a, b, an);
  }
});
