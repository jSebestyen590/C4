import { expect, test, type Page } from '@playwright/test';
import {
  api,
  beantworteOffene,
  datumDe,
  datumIso,
  ich,
  kategorieId,
  legeSchulungAn,
  legeTerminAn,
  mitgliedSub,
  postenListe,
  raeumeSchulungAuf,
  schliesseAb,
  suffix,
  terminId,
  type Api,
} from './helfer/api';
import {
  dialog,
  erwarteMeldung,
  leereMehrfachauswahl,
  waehle,
  waehleMitglied,
  zahlFeld,
} from './helfer/bedienung';

/** Knopf oder Link mit dem Namen (je nach Stelle rendert die App einen Button oder einen Link-Button). */
const knopf = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name }).or(page.getByRole('link', { name })).first();

test('Schulung anlegen + Zuständigkeit', async ({ page, request }) => {
  const a: Api = api(request);
  const name = `E2E Hygiene ${suffix()}`;
  const posten = await postenListe(a);
  const erster = posten.find((p) => p.name === 'Buchhaltung') ?? posten[0]!;
  const anderer = posten.find((p) => p.id !== erster.id);
  expect(anderer, 'Es braucht mindestens zwei Posten').toBeTruthy();
  const heute = datumIso();
  let id: string | undefined;
  try {
    await page.goto('schulungen');
    await expect(page.getByRole('heading', { name: 'Schulungen', exact: true })).toBeVisible();
    await expect(knopf(page, 'Schulung anlegen')).toBeVisible();
    await expect(knopf(page, 'Kette prüfen')).toBeVisible();
    await knopf(page, 'Schulung anlegen').click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Beschreibung').fill('Hygieneschulung für den Thekendienst');
    await zahlFeld(page, 'Gültigkeit in Monaten').erwarteWert(12);
    await page.getByRole('button', { name: 'Anlegen' }).click();

    await expect(page.getByRole('heading', { name })).toBeVisible();
    id = new URL(page.url()).pathname.split('/').pop();
    await expect(page.getByText('Gültigkeit: 12 Monate')).toBeVisible();
    await expect(page.getByText('Zuständig: kein Posten zugeordnet')).toBeVisible();
    for (const abschnitt of ['Fällig', 'Termine', 'Zuständigkeit']) {
      await expect(page.getByRole('heading', { name: abschnitt, exact: true })).toBeVisible();
    }
    await expect(page.getByText('Noch keine Termine.')).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Nur fällige anzeigen' })).toBeChecked();
    await expect(page.getByText('Nie geschult', { exact: true }).first()).toBeVisible();

    await page.getByRole('button', { name: 'Posten zuordnen' }).click();
    await waehle(page, 'Posten', new RegExp(`^${erster.name}$`));
    await dialog(page).getByLabel('Start', { exact: true }).fill(heute);
    await dialog(page).getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText(`Zuständig: ${erster.name}`)).toBeVisible();
    await expect(page.getByText(`${datumDe(heute)} – unbefristet`)).toBeVisible();
    await expect(knopf(page, 'Ändern')).toBeVisible();

    await page.getByRole('button', { name: 'Posten zuordnen' }).click();
    await waehle(page, 'Posten', new RegExp(`^${anderer!.name}$`));
    await dialog(page).getByLabel('Start', { exact: true }).fill(datumIso(7));
    await dialog(page).getByRole('button', { name: 'Speichern' }).click();
    await expect(
      dialog(page).getByText(
        'Die Zuständigkeit überschneidet sich mit einer anderen dieser Schulung.',
      ),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);

    await knopf(page, 'Bearbeiten').click();
    await zahlFeld(page, 'Gültigkeit in Monaten').erhoehen();
    await zahlFeld(page, 'Gültigkeit in Monaten').erwarteWert(13);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Gültigkeit: 13 Monate')).toBeVisible();

    await page.goto('schulungen/neu');
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Anlegen' }).click();
    await expect(page.getByText('Es gibt schon eine Schulung mit diesem Namen.')).toBeVisible();
    await expect(page).toHaveURL(/\/schulungen\/neu$/);
  } finally {
    if (id) await raeumeSchulungAuf(a, id);
  }
});

/** Eingetragene Person einer Mehrfachauswahl (Pille); die Optionen der geschlossenen Liste sind unsichtbar. */
const pille = (page: Page, text: RegExp) => page.getByText(text).filter({ visible: true });

/** Uhrzeit `HH:MM` (Berlin) jetzt plus `stunden`, begrenzt auf den heutigen Tag. */
const uhrzeit = (stunden: number): string => {
  const jetzt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
  const [h = 0, m = 0] = jetzt.split(':').map(Number);
  const minuten = Math.max(0, Math.min(23 * 60 + 59, (h + stunden) * 60 + m));
  return `${String(Math.floor(minuten / 60)).padStart(2, '0')}:${String(minuten % 60).padStart(2, '0')}`;
};

/** Heute plus 13 Monate als `TT.MM.JJJJ` (Gültigkeit der Testschulung). */
const gueltigBis = (monate = 13): string => {
  const [j = 0, m = 1, t = 1] = datumIso().split('-').map(Number);
  const d = new Date(Date.UTC(j, m - 1 + monate, t));
  return datumDe(d.toISOString().slice(0, 10));
};

test('Schulungstermin anlegen und Schulung abschließen', async ({ page, request }) => {
  const a = api(request);
  const sfx = suffix();
  const name = `E2E Hygiene ${sfx}`;
  const id = await legeSchulungAn(a, name, 13);
  try {
    await page.goto(`schulungen/${id}`);
    await knopf(page, 'Termin anlegen').click();
    await expect(page.getByRole('heading', { name: 'Schulungstermin anlegen' })).toBeVisible();
    await expect(page.getByText(`Dieses Event ist ein Termin der Schulung ${name}.`)).toBeVisible();
    const monate = zahlFeld(page, 'Einladen, wenn die Gültigkeit innerhalb von … Monaten abläuft');
    await monate.erwarteWert(4);

    // Die Liste enthält nur Kategorien mit Teilnahme.
    await page.getByRole('combobox', { name: 'Kategorie', exact: true }).click();
    const optionen = page.getByRole('option');
    await expect(optionen.first()).toBeVisible();
    for (const text of await optionen.allTextContents()) expect(text).toMatch(/· Teilnahme$/);
    await optionen.filter({ hasText: /^Sitzung · Teilnahme$/ }).click();

    const einladen = page.getByRole('combobox', { name: 'Einzelne Personen einladen' });
    const leer = page.getByPlaceholder('Personen wählen');
    await expect(einladen).toBeVisible();
    await expect(leer).toHaveCount(0); // Vorschlag ist eingetragen
    await monate.erhoehen();
    await monate.erwarteWert(5);
    await monate.verringern();
    await monate.erwarteWert(4);
    await expect(leer).toHaveCount(0);

    const em = page.getByRole('checkbox', { name: 'Auch EMs mit ablaufender Schulung einladen' });
    await em.check();
    await expect(em).toBeChecked();
    await expect(leer).toHaveCount(0);
    await em.uncheck();

    await page.getByLabel('Titel (optional)').fill('E2E Hygieneschulung');
    await page.getByLabel('Beginn', { exact: true }).fill(uhrzeit(-1));
    await page.getByLabel('Ende', { exact: true }).fill(uhrzeit(1));
    await page.getByRole('checkbox', { name: 'Bilder-Ordner in OneDrive anlegen' }).uncheck();

    // Schutz vor Push an echte Mitglieder: Vorschlag verwerfen, nur das Testkonto einladen.
    await leereMehrfachauswahl(einladen, 'Personen wählen');
    await waehleMitglied(page, einladen, /^Testuser2/, 'Testuser2');

    await page.getByRole('button', { name: 'Event anlegen' }).click();
    await expect(page.getByRole('heading', { name: 'E2E Hygieneschulung' })).toBeVisible();
    await expect(page.getByRole('heading', { name: `Schulung: ${name}` })).toBeVisible();
    await expect(page.getByText('Noch nicht abgeschlossen.')).toBeVisible();

    await page.getByRole('button', { name: 'Schulung abschließen' }).click();
    const abschluss = dialog(page);
    await expect(abschluss.getByText(/Kann nicht rückgängig gemacht werden/)).toBeVisible();
    await abschluss.getByRole('checkbox', { name: /^Testuser2/ }).check();
    await expect(abschluss.getByRole('checkbox', { checked: true })).toHaveCount(1);
    await abschluss.getByRole('button', { name: 'Schulung abschließen' }).click();

    await erwarteMeldung(page, 'Die Schulung ist abgeschlossen.');
    await expect(page.getByText(`Abgeschlossen, gültig bis ${gueltigBis()}.`)).toBeVisible();
    await expect(page.getByText('Teilnehmende (1)')).toBeVisible();
    await expect(page.getByText('Offen', { exact: true })).toHaveCount(1);
    await expect(
      page.getByText('Das Event kann nicht mehr gelöscht, abgesagt oder verschoben werden.'),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Die Schulung ist abgeschlossen, die Teilnahme kann nicht mehr geändert werden.',
      ),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Event-Aktionen' }).click();
    await expect(page.getByRole('menuitem')).toHaveCount(1);
    await expect(page.getByRole('menuitem', { name: 'Bearbeiten' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Nachtragen: zweites Konto ist das Testkonto `Testuser`, kein echtes Mitglied.
    await page.getByRole('button', { name: 'Teilnehmende nachtragen' }).click();
    await waehleMitglied(
      page,
      dialog(page).getByRole('combobox', { name: 'Weitere Mitglieder' }),
      /^Testuser(?!2)/,
      'Testuser',
    );
    await dialog(page).getByRole('button', { name: 'Nachtragen' }).click();
    await erwarteMeldung(page, 'Die Teilnehmenden wurden nachgetragen.');
    await expect(page.getByText('Teilnehmende (2)')).toBeVisible();
    await expect(page.getByText('Offen', { exact: true })).toHaveCount(2);

    await page.getByRole('button', { name: 'Event-Aktionen' }).click();
    await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
    await expect(
      page.getByText(
        'Die Schulung ist abgeschlossen: Datum und Kategorie können nicht mehr geändert werden.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Kategorie', exact: true })).toBeDisabled();
    await expect(page.getByLabel('Datum', { exact: true })).toBeDisabled();
    await expect(page.getByLabel('Titel (optional)')).toBeEnabled();

    await page.goto(`schulungen/${id}`);
    const termin = page.getByRole('link', { name: /E2E Hygieneschulung/ });
    await expect(termin).toContainText('Abgeschlossen');
    await expect(termin).toContainText('0 bestätigt / 0 abgelehnt / 2 offen');
  } finally {
    await beantworteOffene(a); // Testuser2 stand als „offen“ unter den Teilnehmenden
    await raeumeSchulungAuf(a, id);
  }
});

test('Teilnahme bestätigen auf dem Handy', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Hygiene ${suffix()}`;
  const id = await legeSchulungAn(a, name, 13);
  const testuser = await mitgliedSub(a, 'Testuser');
  try {
    // Vorbedingung per API: abgeschlossener Termin, nur mit dem zweiten Testkonto als Teilnehmendem.
    await beantworteOffene(a);
    const eventId = await legeTerminAn(a, {
      schulungId: id,
      kategorie: await kategorieId(a, 'Sitzung'),
      titel: 'E2E Hygieneschulung',
      eingeladen: [testuser],
    });
    await schliesseAb(a, await terminId(a, id, eventId), [testuser]);

    await page.goto(`kalender/events/${eventId}`);
    await page.getByRole('button', { name: 'Teilnehmende nachtragen' }).click();
    await waehleMitglied(
      page,
      dialog(page).getByRole('combobox', { name: 'Weitere Mitglieder' }),
      /^Testuser2/,
      'Testuser2',
    );
    await dialog(page).getByRole('button', { name: 'Nachtragen' }).click();
    await expect(page.getByText('Teilnehmende (2)')).toBeVisible();
    await expect(page.getByText('Testuser2', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Offen', { exact: true })).toHaveCount(2);
    await expect(page.getByText('Bitte bestätige deine Teilnahme.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ich habe teilgenommen' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ich war nicht dabei' })).toBeVisible();

    await page.goto('schulungen');
    await expect(page.getByText('Bitte bestätigen', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ich war nicht dabei' })).toBeVisible();
    await page.getByRole('button', { name: 'Ich habe teilgenommen' }).click();
    await expect(dialog(page, 'Teilnahme bestätigen?')).toBeVisible();
    await expect(
      dialog(page).getByText(
        'Deine Antwort gilt einmalig und endgültig und kann nicht geändert werden.',
      ),
    ).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Ich habe teilgenommen' }).click();

    await expect(page.getByText('Bitte bestätigen', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
    await expect(page.getByText(`gültig bis ${gueltigBis()}`).first()).toBeVisible();
    await expect(page.getByText('Gültig', { exact: true }).first()).toBeVisible();

    await page.goto(`kalender/events/${eventId}`);
    await expect(page.getByText('Deine Antwort:')).toBeVisible();
    await expect(page.getByText('Bestätigt', { exact: true })).toHaveCount(2); // Deine Antwort + Teilnehmende

    await page.goto(`schulungen/${id}`);
    await expect(page.getByRole('link', { name: /E2E Hygieneschulung/ })).toContainText(
      '1 bestätigt / 0 abgelehnt / 1 offen',
    );
    // EMs zählen nicht als fällig: Testuser2 steht nicht in der Liste.
    await expect(page.getByRole('main').getByText('Testuser2')).toHaveCount(0);
  } finally {
    await beantworteOffene(a);
    await raeumeSchulungAuf(a, id);
  }
});

test('Einladungsvorschlag mit EMs', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Hygiene ${suffix()}`;
  const id = await legeSchulungAn(a, name, 13);
  const testuser2 = (await ich(a)).sub;
  try {
    // Vorbedingung per API: Testuser2 (EM) hat einen bestätigten Nachweis für heute + 13 Monate.
    await beantworteOffene(a);
    const eventId = await legeTerminAn(a, {
      schulungId: id,
      kategorie: await kategorieId(a, 'Sitzung'),
      titel: 'E2E Hygieneschulung',
      eingeladen: [testuser2],
    });
    const termin = await terminId(a, id, eventId);
    await schliesseAb(a, termin, [testuser2]);
    await a.put(`/api/schulungen/termine/${termin}/antwort`, { teilgenommen: true });

    // Andere EMs mit Username: sie dürfen in keinem Schritt vorgeschlagen werden (kein Nachweis).
    const mitglieder =
      await a.get<{ username: string | null; status: string }[]>('/api/mitglieder');
    const andereEms = mitglieder
      .filter((m) => m.status === 'em' && m.username && m.username !== 'Testuser2')
      .map((m) => m.username as string);

    await page.goto(`schulungen/${id}`);
    await knopf(page, 'Termin anlegen').click();
    await waehle(page, 'Kategorie', 'Sitzung · Teilnahme');
    const em = page.getByRole('checkbox', { name: 'Auch EMs mit ablaufender Schulung einladen' });
    const einladen = page.getByRole('combobox', { name: 'Einzelne Personen einladen' });
    await expect(einladen).toBeVisible();
    await expect(page.getByPlaceholder('Personen wählen')).toHaveCount(0); // Vorschlag ist da
    await expect(em).not.toBeChecked();
    await expect(pille(page, /^Testuser2 /)).toHaveCount(0);

    await em.check();
    const monate = zahlFeld(page, 'Einladen, wenn die Gültigkeit innerhalb von … Monaten abläuft');
    for (let i = 4; i < 13; i++) await monate.erhoehen();
    await monate.erwarteWert(13);
    await page.getByLabel('Datum', { exact: true }).fill(datumIso(7));
    await expect(pille(page, /^Testuser2 /)).toHaveCount(1);
    for (const username of andereEms) {
      await expect(pille(page, new RegExp(`^${username} `))).toHaveCount(0);
    }

    await em.uncheck();
    await expect(pille(page, /^Testuser2 /)).toHaveCount(0);
    for (const username of andereEms) {
      await expect(pille(page, new RegExp(`^${username} `))).toHaveCount(0);
    }
    await knopf(page, 'Abbrechen').click(); // nicht speichern
    await knopf(page, 'Verwerfen').click(); // geänderte Eingaben: „Eingabe verwerfen?“
    await expect(page).toHaveURL(/\/kalender/); // Abbrechen führt in den Kalender, es wurde nichts angelegt
  } finally {
    await beantworteOffene(a);
    await raeumeSchulungAuf(a, id);
  }
});

test('Schulungstermin bearbeiten und absagen', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Hygiene ${suffix()}`;
  const id = await legeSchulungAn(a, name, 13);
  const testuser2 = (await ich(a)).sub;
  let eventId: string | undefined;
  try {
    // Vorbedingung per API: Termin in einer Woche, 19:00–21:00 Uhr, nur Testuser2 eingeladen.
    eventId = await legeTerminAn(a, {
      schulungId: id,
      kategorie: await kategorieId(a, 'Sitzung'),
      titel: 'E2E Hygiene Terminfindung',
      eingeladen: [testuser2],
      tage: 7,
    });
    await page.goto(`kalender/events/${eventId}`);
    await expect(page.getByText('19:00–21:00 Uhr')).toBeVisible();
    await expect(page.getByText('1 nimmt teil')).toBeVisible();

    const aktionen = page.getByRole('button', { name: 'Event-Aktionen' });
    await aktionen.click();
    for (const eintrag of ['Bearbeiten', 'Absagen', 'Löschen']) {
      await expect(page.getByRole('menuitem', { name: eintrag })).toBeVisible();
    }
    await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();

    await expect(page.getByRole('link', { name })).toHaveAttribute(
      'href',
      new RegExp(`/schulungen/${id}$`),
    );
    await expect(page.getByText('Die Schulung lässt sich nicht ändern')).toBeVisible();
    await expect(page.getByText('Auch EMs mit ablaufender Schulung einladen')).toHaveCount(0);
    await expect(page.getByText('Einladen, wenn die Gültigkeit', { exact: false })).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Kategorie', exact: true }).click();
    const optionen = page.getByRole('option');
    await expect(optionen.first()).toBeVisible();
    for (const text of await optionen.allTextContents()) expect(text).toMatch(/· Teilnahme$/);
    await page.keyboard.press('Escape');

    await page.getByLabel('Beschreibung').fill('E2E bearbeitet');
    await page.getByLabel('Ende', { exact: true }).fill('21:30');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await erwarteMeldung(page, 'Das Event wurde gespeichert.');
    await expect(page.getByText('19:00–21:30 Uhr')).toBeVisible();
    await expect(page.getByText('E2E bearbeitet')).toBeVisible();
    await expect(page.getByRole('heading', { name: `Schulung: ${name}` })).toBeVisible();
    await expect(page.getByText('Noch nicht abgeschlossen.')).toBeVisible();

    await aktionen.click();
    await page.getByRole('menuitem', { name: 'Absagen' }).click();
    await expect(dialog(page, 'Event absagen')).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Absagen' }).click();
    await expect(page.getByText('Abgesagt', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Dieses Event findet nicht statt.')).toBeVisible();
    await aktionen.click();
    for (const eintrag of ['Bearbeiten', 'Wieder aufnehmen', 'Löschen']) {
      await expect(page.getByRole('menuitem', { name: eintrag })).toBeVisible();
    }
    await page.getByRole('menuitem', { name: 'Wieder aufnehmen' }).click();
    await expect(page.getByText('Abgesagt', { exact: true })).toHaveCount(0);
    await expect(page.getByText('1 nimmt teil')).toBeVisible();
  } finally {
    if (eventId) await a.loesche(`/api/kalender/events/${eventId}`);
    await raeumeSchulungAuf(a, id);
  }
});

test('Terminfindung für eine Schulung → Event', async ({ page, request }) => {
  const a = api(request);
  const name = `E2E Hygiene ${suffix()}`;
  const id = await legeSchulungAn(a, name, 13);
  const testuser2 = (await ich(a)).sub;
  const tag1 = datumIso(7);
  const tag2 = datumIso(8);
  let umfrageId: string | undefined;
  let eventId: string | undefined;
  try {
    // Vorbedingung per API: Testuser2 (EM) hat einen bestätigten Nachweis für heute + 13 Monate.
    await beantworteOffene(a);
    const nachweis = await legeTerminAn(a, {
      schulungId: id,
      kategorie: await kategorieId(a, 'Sitzung'),
      titel: 'E2E Nachweis',
      eingeladen: [testuser2],
    });
    const nachweisTermin = await terminId(a, id, nachweis);
    await schliesseAb(a, nachweisTermin, [testuser2]);
    await a.put(`/api/schulungen/termine/${nachweisTermin}/antwort`, { teilgenommen: true });

    await page.goto(`schulungen/${id}`);
    await expect(knopf(page, 'Termin anlegen')).toBeVisible();
    await knopf(page, 'Terminfindung starten').click();
    await expect(page.getByRole('heading', { name: 'Terminfindung für Schulung' })).toBeVisible();
    await expect(page.getByLabel('Titel', { exact: true })).toHaveValue(name);
    await expect(page.getByRole('heading', { name: 'Schulung', exact: true })).toBeVisible();
    await waehle(page, 'Kategorie des Events', 'Sitzung (Teilnahme)');

    // Zwei Termine eintragen (spätere Termine, damit der EM-Vorschlag mit dem Nachweis rechnet).
    await knopf(page, 'Termin hinzufügen').click(); // das Formular beginnt mit einem Termin
    await page.getByLabel('Termin 1', { exact: true }).fill(tag1);
    await page.getByLabel('Termin 2', { exact: true }).fill(tag2);

    const muessen = page.getByRole('combobox', { name: 'Einzelne Personen' }).first();
    const em = page.getByRole('checkbox', { name: 'Auch EMs mit ablaufender Schulung einladen' });
    await em.check();
    await expect(pille(page, /^Testuser2 /)).toHaveCount(0);
    const monate = zahlFeld(page, 'Einladen, wenn die Gültigkeit innerhalb von … Monaten abläuft');
    for (let i = 4; i < 13; i++) await monate.erhoehen();
    await monate.erwarteWert(13);
    await expect(pille(page, /^Testuser2 /)).toHaveCount(1);

    await page.getByLabel('Titel', { exact: true }).fill('E2E Hygiene Terminfindung');
    // Schutz vor Push an echte Mitglieder: „Müssen abstimmen“ nur mit dem Testkonto.
    await leereMehrfachauswahl(muessen, 'Personen wählen');
    await waehleMitglied(page, muessen, /^Testuser2/, 'Testuser2');
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'E2E Hygiene Terminfindung' })).toBeVisible();
    umfrageId = new URL(page.url()).pathname.split('/').pop();
    await expect(page.getByText('Pflicht', { exact: true })).toBeVisible();
    await expect(page.getByText('Terminfindung', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(`Terminfindung für die Schulung ${name}.`)).toBeVisible();
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();

    await page.goto(`schulungen/${id}`);
    const karte = page.getByRole('link', { name: /E2E Hygiene Terminfindung/ });
    await expect(karte).toContainText('Terminfindung');
    await expect(karte).toContainText('läuft bis');

    await karte.click();
    await page.getByRole('checkbox', { name: new RegExp(datumDe(tag1)) }).check();
    await page.getByRole('button', { name: 'Abstimmen' }).click();
    await expect(page.getByText('1 von 1 abgestimmt')).toBeVisible();
    await expect(page.getByText('Abgestimmt (1)')).toBeVisible();

    await page.getByRole('button', { name: 'Aktionen zur Umfrage' }).click();
    await page.getByRole('menuitem', { name: 'Vorzeitig beenden' }).click();
    await dialog(page).getByRole('button', { name: 'Beenden' }).click();
    await expect(page.getByText('Beendet', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Als Termin festlegen' })).toHaveCount(2);

    await page.getByRole('button', { name: 'Als Termin festlegen' }).first().click();
    await dialog(page).getByRole('button', { name: 'Event anlegen' }).click();
    await page.waitForURL(/\/kalender\/events\/[0-9a-f-]+$/);
    eventId = new URL(page.url()).pathname.split('/').pop();

    await expect(page.getByRole('heading', { name: 'E2E Hygiene Terminfindung' })).toBeVisible();
    await expect(page.getByText('19:00–21:00 Uhr')).toBeVisible();
    await expect(page.getByRole('heading', { name: `Schulung: ${name}` })).toBeVisible();
    await expect(page.getByText('Nehmen teil (1)')).toBeVisible();

    await page.goto(`schulungen/${id}`);
    const termin = page.getByRole('link', { name: /E2E Hygiene Terminfindung/ });
    await expect(termin).toContainText('Nicht abgeschlossen');
    await expect(termin).not.toContainText('läuft bis');
  } finally {
    if (eventId) await a.loesche(`/api/kalender/events/${eventId}`);
    if (umfrageId) await a.loesche(`/api/umfragen/${umfrageId}`);
    await beantworteOffene(a);
    await raeumeSchulungAuf(a, id);
  }
});
