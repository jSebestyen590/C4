import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';
import {
  api,
  datumIso,
  legeSchulungAn,
  legeSitzungAn,
  legeThemaAn,
  raeumeSchulungAuf,
  raeumeSitzungAuf,
  raeumeThemenAuf,
  suffix,
  zugangstoken,
  type Api,
} from './helfer/api';
import { alsBenutzer, zustandsDatei } from './helfer/benutzer';
import { bestaetigen, dialog, meldungenSchliessen } from './helfer/bedienung';
import { inAppOeffnen, startseiteOeffnen } from './helfer/inApp';
import { warteBisGeladen } from './pruefungen';

/**
 * Schutz vor Eingabeverlust (`useVerwerfenWarnung`) in den Formularen, Erfolgsmeldungen nach Speichern/Löschen,
 * Sperrgrund unter gesperrten Knöpfen und die globale Meldung bei Ladefehlern (`QueryCache.onError`).
 * Umfrage und Ausleihe werden nie abgesendet, ein Protokoll nie angelegt: Es gehen weder Mails noch Pushs raus.
 */

let anfragen: APIRequestContext;
let a: Api;
/** Daten für die Tabelle, per API angelegt (Präfix E2E) und in `afterAll` entfernt. */
const daten: {
  schulungId?: string;
  personId?: string;
  partyId?: string;
  themaId?: string;
  feedbackId?: string;
  sitzungen: string[];
  gegenstand?: { id: string; name: string };
  sitzungenFehler?: string;
} = { sitzungen: [] };

const ZEIT = suffix();
const PARTY_ANLASS = `E2E Anlass ${ZEIT}`;
const SCHULUNG_NAME = `E2E Schulung Eingabe ${ZEIT}`;
const THEMA_TITEL = `E2E Thema Eingabe ${ZEIT}`;
const FEEDBACK_TITEL = `E2E Feedback Eingabe ${ZEIT}`;

test.beforeAll(async ({ playwright, baseURL }) => {
  anfragen = await playwright.request.newContext({ baseURL });
  a = api(anfragen);
  daten.schulungId = await legeSchulungAn(a, SCHULUNG_NAME);
  daten.themaId = await legeThemaAn(a, THEMA_TITEL, 'E2E Beschreibung');
  const person = await a.post<{ id: string }>('/api/privatpartys/personen', {
    name: `E2E Person ${ZEIT}`,
  });
  daten.personId = person.id;
  const party = await a.post<{ id: string }>('/api/privatpartys', {
    personId: person.id,
    anlass: PARTY_ANLASS,
    notizen: '',
    termine: [{ datum: datumIso(60), beginn: '19:00', ende: '23:00', stufe: 'bevorzugt' }],
  });
  daten.partyId = party.id;
  const feedback = await api(anfragen, zustandsDatei('Testuser3')).post<{ id: string }>(
    '/api/feedback',
    { art: 'problem', titel: FEEDBACK_TITEL, text: 'Automatischer Test.' },
  );
  daten.feedbackId = feedback.id;
  // Zwei Sitzungen ohne Protokoll, damit es neben der vorgewählten eine zweite zur Auswahl gibt.
  try {
    daten.sitzungen.push(await legeSitzungAn(a, `E2E Sitzung A ${ZEIT}`));
    daten.sitzungen.push(await legeSitzungAn(a, `E2E Sitzung B ${ZEIT}`));
  } catch (e) {
    daten.sitzungenFehler = e instanceof Error ? e.message : String(e);
  }
  // Ein einfacher verleihbarer Gegenstand (kein Teil, keine Gruppe) für `?gegenstand=`.
  const gegenstaende = await a.get<
    {
      id: string;
      name: string;
      archiviert: boolean;
      virtuell: boolean;
      teilVon: string | null;
      plaetze: unknown[];
    }[]
  >('/api/inventar/gegenstaende', { archiv: '1' });
  const treffer = gegenstaende.find(
    (g) =>
      !g.archiviert &&
      !g.virtuell &&
      g.teilVon === null &&
      g.plaetze.length > 0 &&
      !gegenstaende.some((x) => x.teilVon === g.id),
  );
  if (treffer) daten.gegenstand = { id: treffer.id, name: treffer.name };
});

test.afterAll(async () => {
  const admin = api(anfragen);
  if (daten.feedbackId) await raeumeFeedbackAuf(anfragen, daten.feedbackId);
  if (daten.partyId) await admin.loesche(`/api/privatpartys/${daten.partyId}`);
  if (daten.personId) await admin.loesche(`/api/privatpartys/personen/${daten.personId}`);
  await raeumeThemenAuf(admin, [daten.themaId]);
  if (daten.schulungId) await raeumeSchulungAuf(admin, daten.schulungId);
  for (const id of daten.sitzungen) await raeumeSitzungAuf(admin, id);
  await anfragen.dispose();
});

/** Löschen geht nur als Ersteller:in und solange offen: erst wieder öffnen (Testuser2), dann löschen (Testuser3). */
async function raeumeFeedbackAuf(request: APIRequestContext, id: string): Promise<void> {
  const antwort = await request.get(`/api/feedback/${id}`, {
    headers: { authorization: `Bearer ${zugangstoken()}` },
  });
  if (!antwort.ok()) return;
  if (((await antwort.json()) as { status: string }).status === 'abgeschlossen') {
    await api(request)
      .post(`/api/feedback/${id}/status`, { status: 'offen' })
      .catch(() => undefined);
  }
  await api(request, zustandsDatei('Testuser3')).loesche(`/api/feedback/${id}`);
}

const verwerfenDialog = (page: Page): Locator => dialog(page, 'Eingabe verwerfen?');

/** Texteingabe: ändern, zurückändern und prüfen, dass die Änderung nach „Weiter bearbeiten“ noch da ist. */
function textFeld(label: string, exact = false) {
  let alt = '';
  const feld = (page: Page) => page.getByLabel(label, { exact });
  return {
    aendern: async (page: Page) => {
      alt = await feld(page).inputValue();
      await feld(page).fill(`${alt} E2E-Änderung`);
    },
    zurueck: async (page: Page) => {
      await feld(page).fill(alt);
    },
    erwarteBehalten: (page: Page) => expect(feld(page)).toHaveValue(`${alt} E2E-Änderung`),
  };
}

interface Fall {
  name: string;
  benutzer?: 'Testuser3';
  /** Grund, falls die Vorbedingung auf dev fehlt (dann `test.skip`). */
  fehlt?: () => string | undefined;
  /** Öffnet das Formular per In-App-Navigation und wartet, bis alle Vorbelegungen da sind. */
  oeffnen: (page: Page) => Promise<void>;
  aendern: (page: Page) => Promise<void>;
  zurueck: (page: Page) => Promise<void>;
  erwarteBehalten: (page: Page) => Promise<void>;
}

/** Formular mit einem Textfeld, das nach dem Öffnen (`bereit`) befüllt ist oder leer bleibt. */
function textFall(
  name: string,
  pfad: () => string,
  label: string,
  bereit: (page: Page) => Promise<void>,
  optionen: { benutzer?: 'Testuser3'; exact?: boolean; fehlt?: () => string | undefined } = {},
): Fall {
  const feld = textFeld(label, optionen.exact);
  return {
    name,
    benutzer: optionen.benutzer,
    fehlt: optionen.fehlt,
    oeffnen: async (page) => {
      await inAppOeffnen(page, pfad());
      await bereit(page);
      expect(await warteBisGeladen(page)).toBeNull();
    },
    ...feld,
  };
}

const ueberschrift = (name: string) => async (page: Page) =>
  expect(page.getByRole('heading', { name, exact: true })).toBeVisible();

const ohneSitzungen = () =>
  daten.sitzungenFehler ? `Keine Sitzung anlegbar: ${daten.sitzungenFehler}` : undefined;

/** Sitzungsauswahl von „Protokoll neu“: Eingabe ist eine andere Sitzung als die vorgewählte. */
function protokollFall(): Fall {
  // Die Sitzungen sind die einzigen Radios der Seite (die Gruppe selbst trägt keinen Rollennamen).
  const gruppe = (page: Page) => page.locator('main');
  let vorgewaehlt = 0;
  let gewaehlt = 0;
  return {
    name: 'Protokoll neu',
    fehlt: ohneSitzungen,
    oeffnen: async (page) => {
      await inAppOeffnen(page, 'protokolle/neu');
      await expect(gruppe(page).getByRole('radio', { checked: true })).toHaveCount(1);
      expect(await warteBisGeladen(page)).toBeNull();
    },
    aendern: async (page) => {
      const radios = gruppe(page).getByRole('radio');
      const anzahl = await radios.count();
      expect(anzahl, 'mindestens zwei Sitzungen').toBeGreaterThan(1);
      for (let i = 0; i < anzahl; i++) {
        if (await radios.nth(i).isChecked()) vorgewaehlt = i;
      }
      gewaehlt = vorgewaehlt === 0 ? 1 : 0;
      await radios.nth(gewaehlt).check();
    },
    zurueck: async (page) => {
      await gruppe(page).getByRole('radio').nth(vorgewaehlt).check();
    },
    erwarteBehalten: (page) => expect(gruppe(page).getByRole('radio').nth(gewaehlt)).toBeChecked(),
  };
}

/** Umfrage neu: erst den Typ „Frage oder Fragen“ wählen, dann Titel ändern. */
function umfrageNeuFall(): Fall {
  const feld = textFeld('Titel');
  return {
    name: 'Umfrage neu',
    oeffnen: async (page) => {
      await inAppOeffnen(page, 'umfragen/neu');
      await page.getByText('Frage oder Fragen', { exact: true }).click();
      await expect(page.getByLabel('Titel')).toBeVisible();
      expect(await warteBisGeladen(page)).toBeNull();
    },
    ...feld,
  };
}

/** Ausleihe neu: leer oder mit Gegenstand aus der URL; ändern = „An wen?“. */
function ausleiheFall(name: string, mitGegenstand: boolean): Fall {
  const feld = textFeld('An wen?');
  return {
    name,
    fehlt: () =>
      mitGegenstand && !daten.gegenstand ? 'Kein verleihbarer Gegenstand auf dev' : undefined,
    oeffnen: async (page) => {
      const ziel = mitGegenstand
        ? `inventar/ausleihen/neu?gegenstand=${daten.gegenstand!.id}`
        : 'inventar/ausleihen/neu';
      await inAppOeffnen(page, ziel);
      // Der Organisator (eingeloggt) wird erst nach den Mitgliedern vorbelegt.
      await expect(page.getByRole('combobox', { name: 'Organisiert von' })).toHaveValue(/\S/);
      if (mitGegenstand) {
        await expect(
          page.getByRole('button', { name: `${daten.gegenstand!.name} entfernen` }),
        ).toBeVisible();
      }
      expect(await warteBisGeladen(page)).toBeNull();
    },
    ...feld,
  };
}

const faelle: Fall[] = [
  umfrageNeuFall(),
  {
    ...textFall(
      'Umfrage neu für eine Schulung (?schulung=)',
      () => `umfragen/neu?schulung=${daten.schulungId}`,
      'Titel',
      async (page) => {
        await expect(page.getByText('Diese Terminfindung ist für die Schulung')).toBeVisible();
        await expect(page.getByLabel('Titel')).toHaveValue(SCHULUNG_NAME);
      },
    ),
  },
  ausleiheFall('Ausleihe neu', false),
  ausleiheFall('Ausleihe neu mit Gegenstand (?gegenstand=)', true),
  textFall(
    'Privatparty neu',
    () => 'privatpartys/neu',
    'Anlass',
    ueberschrift('Privatparty anlegen'),
  ),
  textFall(
    'Privatparty bearbeiten',
    () => `privatpartys/${daten.partyId}/bearbeiten`,
    'Anlass',
    async (page) => {
      await expect(page.getByRole('heading', { name: 'Privatparty bearbeiten' })).toBeVisible();
      await expect(page.getByLabel('Anlass')).toHaveValue(PARTY_ANLASS);
      await expect(page.getByLabel('Datum')).toHaveValue(/\d{4}-\d{2}-\d{2}/);
    },
  ),
  textFall('Schulung neu', () => 'schulungen/neu', 'Name', ueberschrift('Schulung anlegen'), {
    exact: true,
  }),
  textFall(
    'Schulung bearbeiten',
    () => `schulungen/${daten.schulungId}/bearbeiten`,
    'Name',
    async (page) =>
      await expect(page.getByLabel('Name', { exact: true })).toHaveValue(SCHULUNG_NAME),
    { exact: true },
  ),
  textFall('Feedback neu', () => 'feedback/neu', 'Titel', ueberschrift('Feedback geben'), {
    benutzer: 'Testuser3',
  }),
  textFall(
    'Feedback bearbeiten',
    () => `feedback/${daten.feedbackId}/bearbeiten`,
    'Titel',
    async (page) => await expect(page.getByLabel('Titel')).toHaveValue(FEEDBACK_TITEL),
    { benutzer: 'Testuser3' },
  ),
  textFall('Anleitung neu', () => 'anleitungen/neu', 'Titel', ueberschrift('Anleitung anlegen')),
  protokollFall(),
  textFall(
    'Thema neu',
    () => 'themen/neu',
    'Titel',
    async (page) => {
      await expect(page.getByLabel('Titel')).toBeVisible();
    },
  ),
  textFall(
    'Thema bearbeiten',
    () => `themen/${daten.themaId}/bearbeiten`,
    'Titel',
    async (page) => await expect(page.getByLabel('Titel')).toHaveValue(THEMA_TITEL),
  ),
];

/** Eigener Browser-Kontext als Testuser3, sonst die Seite des Tests (Testuser2). */
async function seiteFuer(
  fall: Fall,
  browser: Browser,
  baseURL: string,
  standard: Page,
): Promise<{ page: Page; schliessen: () => Promise<void> }> {
  if (!fall.benutzer) return { page: standard, schliessen: async () => undefined };
  const { context, page } = await alsBenutzer(browser, fall.benutzer, baseURL);
  return { page, schliessen: () => context.close() };
}

test.describe('Eingabe verwerfen?', () => {
  for (const fall of faelle) {
    test.describe(fall.name, () => {
      /** Öffnet das Formular so, dass `goBack()` zur Ausgangsseite führt. Gibt deren URL zurück. */
      async function vorbereiten(page: Page): Promise<string> {
        const start = await startseiteOeffnen(page);
        await meldungenSchliessen(page);
        await fall.oeffnen(page);
        return start;
      }

      test('unverändert verlassen: kein Dialog', async ({ page, browser, baseURL }) => {
        test.skip(!!fall.fehlt?.(), fall.fehlt?.());
        const s = await seiteFuer(fall, browser, baseURL!, page);
        try {
          const start = await vorbereiten(s.page);
          await s.page.goBack();
          await expect(s.page).toHaveURL(start);
          await expect(verwerfenDialog(s.page)).toHaveCount(0);
        } finally {
          await s.schliessen();
        }
      });

      test('ändern und zurückändern: kein Dialog', async ({ page, browser, baseURL }) => {
        test.skip(!!fall.fehlt?.(), fall.fehlt?.());
        const s = await seiteFuer(fall, browser, baseURL!, page);
        try {
          const start = await vorbereiten(s.page);
          await fall.aendern(s.page);
          await fall.zurueck(s.page);
          await s.page.goBack();
          await expect(s.page).toHaveURL(start);
          await expect(verwerfenDialog(s.page)).toHaveCount(0);
        } finally {
          await s.schliessen();
        }
      });

      test('ändern, Zurück: Dialog, weiter bearbeiten, verwerfen', async ({
        page,
        browser,
        baseURL,
      }) => {
        test.skip(!!fall.fehlt?.(), fall.fehlt?.());
        const s = await seiteFuer(fall, browser, baseURL!, page);
        try {
          const start = await vorbereiten(s.page);
          const formular = s.page.url();
          await fall.aendern(s.page);
          await s.page.goBack();
          const meldung = verwerfenDialog(s.page);
          await expect(meldung).toBeVisible();
          await meldung.getByRole('button', { name: 'Weiter bearbeiten' }).click();
          await expect(meldung).toHaveCount(0);
          await expect(s.page).toHaveURL(formular);
          await fall.erwarteBehalten(s.page);

          await s.page.goBack();
          await expect(meldung).toBeVisible();
          await meldung.getByRole('button', { name: 'Verwerfen' }).click();
          await expect(s.page).toHaveURL(start);
          await expect(meldung).toHaveCount(0);
        } finally {
          await s.schliessen();
        }
      });
    });
  }

  test('Ausleihe neu: Gegenstand an- und abwählen gilt als unverändert', async ({ page }) => {
    test.skip(!daten.gegenstand, 'Kein verleihbarer Gegenstand auf dev');
    const start = await startseiteOeffnen(page);
    await meldungenSchliessen(page);
    await inAppOeffnen(page, 'inventar/ausleihen/neu');
    await expect(page.getByRole('combobox', { name: 'Organisiert von' })).toHaveValue(/\S/);
    const name = daten.gegenstand!.name;
    const auswahl = page.getByRole('combobox', { name: 'Gegenstand hinzufügen' });
    await auswahl.click();
    await auswahl.fill(name);
    await page.getByRole('option', { name }).first().click();
    const entfernen = page.getByRole('button', { name: `${name} entfernen` });
    await expect(entfernen).toBeVisible();
    await entfernen.click();
    await expect(entfernen).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(start);
    await expect(verwerfenDialog(page)).toHaveCount(0);
  });

  test('Ausleihe neu: gewählter Gegenstand gilt als Eingabe', async ({ page }) => {
    test.skip(!daten.gegenstand, 'Kein verleihbarer Gegenstand auf dev');
    await startseiteOeffnen(page);
    await meldungenSchliessen(page);
    await inAppOeffnen(page, 'inventar/ausleihen/neu');
    await expect(page.getByRole('combobox', { name: 'Organisiert von' })).toHaveValue(/\S/);
    const name = daten.gegenstand!.name;
    const auswahl = page.getByRole('combobox', { name: 'Gegenstand hinzufügen' });
    await auswahl.click();
    await auswahl.fill(name);
    await page.getByRole('option', { name }).first().click();
    await expect(page.getByRole('button', { name: `${name} entfernen` })).toBeVisible();
    await page.goBack();
    await expect(verwerfenDialog(page)).toBeVisible();
  });
});

/** Meldung (Mantine-Notification) mit dem Text, grün eingefärbt. */
async function erwarteGrueneMeldung(page: Page, text: string): Promise<void> {
  const meldung = page.getByRole('alert').filter({ hasText: text });
  await expect(meldung).toBeVisible();
  const farbe = await meldung.evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--notification-color'),
  );
  // Mantine green[6], die Farbe der Erfolgsmeldungen (rot wäre #fa5252).
  expect(farbe.trim().toLowerCase(), `Meldung „${text}“ ist nicht grün`).toBe('#40c057');
}

/** Detailseite eines Bereichs (`/bereich/<id>`), nicht das Formular `/bereich/neu`. */
const detailUrl = (bereich: string): RegExp => new RegExp(`/${bereich}/(?!neu$)[^/]+$`);

const idAus = (page: Page, bereich: string): string => {
  const m = new RegExp(`/${bereich}/([^/?]+)`).exec(new URL(page.url()).pathname);
  if (!m) throw new Error(`Keine ID in ${page.url()}`);
  return m[1]!;
};

test.describe('Speichern und Löschen ohne Dialog, mit Erfolgsmeldung', () => {
  test('Thema einreichen, speichern, löschen', async ({ page }) => {
    const titel = `E2E Thema Meldung ${suffix()}`;
    let id: string | undefined;
    try {
      await startseiteOeffnen(page);
      await inAppOeffnen(page, 'themen/neu');
      await page.getByLabel('Titel').fill(titel);
      await page.getByRole('button', { name: 'Thema einreichen' }).click();
      await expect(page).toHaveURL(detailUrl('themen'));
      id = idAus(page, 'themen');
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Das Thema wurde eingereicht.');
      await meldungenSchliessen(page);

      await page.getByRole('button', { name: 'Bearbeiten' }).click();
      await page.getByLabel('Titel').fill(`${titel} geändert`);
      await page.getByRole('button', { name: 'Speichern' }).click();
      await expect(page).toHaveURL(new RegExp(`/themen/${id}$`));
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Das Thema wurde gespeichert.');
      await meldungenSchliessen(page);

      await page.getByRole('button', { name: 'Löschen', exact: true }).click();
      await bestaetigen(page, 'Thema löschen', 'Löschen');
      await expect(page).toHaveURL(/\/themen$/);
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Das Thema wurde gelöscht.');
      id = undefined;
    } finally {
      await raeumeThemenAuf(a, [id]);
    }
  });

  test('Schulung anlegen, speichern, löschen', async ({ page }) => {
    const name = `E2E Schulung Meldung ${suffix()}`;
    let id: string | undefined;
    try {
      await startseiteOeffnen(page);
      await inAppOeffnen(page, 'schulungen/neu');
      await page.getByLabel('Name', { exact: true }).fill(name);
      await page.getByRole('button', { name: 'Anlegen' }).click();
      await expect(page).toHaveURL(detailUrl('schulungen'));
      id = idAus(page, 'schulungen');
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Die Schulung wurde angelegt.');
      await meldungenSchliessen(page);

      await inAppOeffnen(page, `schulungen/${id}/bearbeiten`);
      await page.getByLabel('Beschreibung').fill('E2E Beschreibung geändert');
      await page.getByRole('button', { name: 'Speichern' }).click();
      await expect(page).toHaveURL(new RegExp(`/schulungen/${id}$`));
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Die Schulung wurde gespeichert.');
      await meldungenSchliessen(page);

      await inAppOeffnen(page, `schulungen/${id}/bearbeiten`);
      await page.getByRole('button', { name: 'Löschen', exact: true }).click();
      await dialog(page, 'Schulung löschen?').getByRole('button', { name: 'Löschen' }).click();
      await expect(page).toHaveURL(/\/schulungen$/);
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Die Schulung wurde gelöscht.');
      id = undefined;
    } finally {
      if (id) await raeumeSchulungAuf(a, id);
    }
  });

  test('Privatparty anlegen, speichern, löschen', async ({ page }) => {
    let id: string | undefined;
    try {
      await startseiteOeffnen(page);
      await inAppOeffnen(page, 'privatpartys/neu');
      await page.getByRole('combobox', { name: /^Person/ }).click();
      await page.getByRole('option', { name: new RegExp(`E2E Person ${ZEIT}`) }).click();
      await page.getByLabel('Anlass').fill(`E2E Anlass Meldung ${ZEIT}`);
      await page.getByLabel('Datum').fill(datumIso(70));
      await page.getByRole('button', { name: 'Anlegen' }).click();
      await expect(page).toHaveURL(detailUrl('privatpartys'));
      id = idAus(page, 'privatpartys');
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Die Privatparty wurde angelegt.');
      await meldungenSchliessen(page);

      await inAppOeffnen(page, `privatpartys/${id}/bearbeiten`);
      await page.getByLabel('Notizen').fill('E2E Notiz');
      await page.getByRole('button', { name: 'Speichern' }).click();
      await expect(page).toHaveURL(new RegExp(`/privatpartys/${id}$`));
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Die Privatparty wurde gespeichert.');
      await meldungenSchliessen(page);

      await page.getByRole('button', { name: 'Privatparty-Aktionen' }).click();
      await page.getByRole('menuitem', { name: 'Löschen' }).click();
      await bestaetigen(page, 'Privatparty löschen?', 'Löschen');
      await expect(page).toHaveURL(/\/privatpartys$/);
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Die Privatparty wurde gelöscht.');
      id = undefined;
    } finally {
      if (id) await a.loesche(`/api/privatpartys/${id}`);
    }
  });

  test('Feedback absenden, speichern, löschen', async ({ browser, baseURL }) => {
    const titel = `E2E Feedback Meldung ${suffix()}`;
    const { context, page } = await alsBenutzer(browser, 'Testuser3', baseURL!);
    let id: string | undefined;
    try {
      await startseiteOeffnen(page);
      await inAppOeffnen(page, 'feedback/neu');
      await page.getByLabel('Titel').fill(titel);
      await page.getByLabel('Beschreibung').fill('Automatischer Test.');
      await page.getByRole('button', { name: 'Absenden' }).click();
      await expect(page).toHaveURL(detailUrl('feedback'));
      id = idAus(page, 'feedback');
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Das Feedback wurde gesendet.');
      await meldungenSchliessen(page);

      await page.getByRole('button', { name: 'Feedback-Aktionen' }).first().click();
      await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
      await page.getByLabel('Titel').fill(`${titel} geändert`);
      await page.getByRole('button', { name: 'Speichern' }).click();
      await expect(page).toHaveURL(new RegExp(`/feedback/${id}$`));
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Das Feedback wurde gespeichert.');
      await meldungenSchliessen(page);

      await page.getByRole('button', { name: 'Feedback-Aktionen' }).first().click();
      await page.getByRole('menuitem', { name: 'Löschen' }).click();
      await bestaetigen(page, 'Feedback löschen?', 'Löschen');
      await expect(page).toHaveURL(/\/feedback$/);
      await expect(verwerfenDialog(page)).toHaveCount(0);
      await erwarteGrueneMeldung(page, 'Das Feedback wurde gelöscht.');
      id = undefined;
    } finally {
      await context.close();
      if (id) await raeumeFeedbackAuf(anfragen, id);
    }
  });
});

test.describe('Privatparty ohne Wunschtermin', () => {
  const HINWEIS = 'Zum Zusagen oder Umfrage anlegen fehlt ein Wunschtermin.';

  test('Hinweis sichtbar, Zusagen und Umfrage anlegen gesperrt', async ({ page }) => {
    const muster = new RegExp(`/api/privatpartys/${daten.partyId}$`);
    await page.route(muster, async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const antwort = await route.fetch();
      const json = (await antwort.json()) as object;
      return route.fulfill({ response: antwort, json: { ...json, termine: [], terminId: null } });
    });
    await page.goto(`privatpartys/${daten.partyId}`);
    await expect(page.getByRole('heading', { name: 'Wunschtermine' })).toBeVisible();
    await expect(page.getByText('Noch keine Wunschtermine.')).toBeVisible();
    const hinweis = page.getByText(new RegExp(`^${HINWEIS}`));
    await expect(hinweis).toBeVisible();
    for (const name of ['Zusagen', 'Umfrage anlegen']) {
      const knopf = page.getByRole('button', { name, exact: true });
      await expect(knopf).toBeDisabled();
      await expect(knopf).toHaveAttribute('aria-describedby', 'privatparty-ohne-termine');
    }
  });

  test('mit Wunschtermin: kein Hinweis, Knöpfe nutzbar', async ({ page }) => {
    await page.goto(`privatpartys/${daten.partyId}`);
    await expect(page.getByRole('heading', { name: 'Wunschtermine' })).toBeVisible();
    await expect(page.getByText(/fehlt ein Wunschtermin/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Zusagen', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Umfrage anlegen' })).toBeEnabled();
  });
});

test.describe('Ladefehler', () => {
  const MELDUNG = 'Nicht alles konnte geladen werden';
  const fehler = (status: number) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'E2E' }),
  });

  test('Nebenabfrage mit 500: genau eine globale Meldung', async ({ page }) => {
    await page.route(/\/api\/inventar\/ausleihen\?status=offen$/, (route) =>
      route.fulfill(fehler(500)),
    );
    await page.goto('inventar/ausleihen/neu');
    await expect(page.getByLabel('An wen?')).toBeVisible();
    await expect(page.getByText(MELDUNG)).toHaveCount(1);
    expect(await warteBisGeladen(page)).toBeNull();
    await expect(page.getByText(MELDUNG)).toHaveCount(1);
  });

  test('Nebenabfrage mit 403: keine Meldung', async ({ page }) => {
    await page.route(/\/api\/inventar\/ausleihen\?status=offen$/, (route) =>
      route.fulfill(fehler(403)),
    );
    await page.goto('inventar/ausleihen/neu');
    await expect(page.getByLabel('An wen?')).toBeVisible();
    expect(await warteBisGeladen(page)).toBeNull();
    await expect(page.getByText(MELDUNG)).toHaveCount(0);
  });

  test('Mitglieder mit 500: Anzeige im Feld, keine globale Meldung', async ({ page }) => {
    await page.route(/\/api\/mitglieder$/, (route) => route.fulfill(fehler(500)));
    await page.goto('inventar/ausleihen/neu');
    await expect(page.getByText('Die Mitglieder konnten nicht geladen werden.')).toBeVisible();
    expect(await warteBisGeladen(page)).toBeNull();
    await expect(page.getByText(MELDUNG)).toHaveCount(0);
  });

  test('Hauptabfrage mit eigener Anzeige und 500: Alert, keine globale Meldung', async ({
    page,
  }) => {
    await page.route(new RegExp(`/api/privatpartys/${daten.partyId}$`), (route) =>
      route.fulfill(fehler(500)),
    );
    await page.goto(`privatpartys/${daten.partyId}`);
    await expect(page.getByText('Die Privatparty konnte nicht geladen werden.')).toBeVisible();
    expect(await warteBisGeladen(page)).toBeNull();
    await expect(page.getByText(MELDUNG)).toHaveCount(0);
  });
});
