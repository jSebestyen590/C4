import { expect, test, type Page, type Request } from '@playwright/test';
import { api, legeSitzungAn, raeumeSitzungAuf, suffix, zugangstoken } from './helfer/api';
import { alsDesktop } from './helfer/bedienung';
import { beobachteConsole } from './pruefungen';

/**
 * Protokoll bearbeiten: Autosave beim Verlassen und gesperrtes Abschließen (Abläufe aus
 * `docs/plans/protokoll-autosave-fehlerseiten.md`). Die Abläufe legen je eine eigene E2E-Sitzung samt Entwurf an
 * und räumen sie wieder auf; fremde Protokolle werden nie verändert. Läuft als Desktop (Seitenleiste mit „Kalender“).
 */

interface ProtokollDto {
  id: string;
  version: number;
  inhalt: unknown;
}

/** Legt Sitzung und Entwurf per API an. */
async function entwurfAnlegen(
  a: ReturnType<typeof api>,
  titel: string,
): Promise<{ eventId: string; id: string }> {
  const eventId = await legeSitzungAn(a, titel);
  const { id } = await a.post<{ id: string }>('/api/protokolle', { eventId });
  return { eventId, id };
}

const inhaltText = async (a: ReturnType<typeof api>, id: string): Promise<string> =>
  JSON.stringify((await a.get<ProtokollDto>(`/api/protokolle/${id}`)).inhalt);

/** Der Editor des Dokuments (bearbeitbar, solange die Sperre gehalten wird). */
const editor = (page: Page) =>
  page.getByRole('textbox').filter({ has: page.getByRole('heading', { name: 'Vergangenes' }) });

async function kalenderLink(page: Page): Promise<void> {
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /^Kalender/ })
    .first()
    .click();
}

test('Protokoll-Autosave beim Verlassen', async ({ browser, request, baseURL }) => {
  const a = api(request);
  const { context, page } = await alsDesktop(browser, baseURL!);
  const konsole = beobachteConsole(page);
  const titel = `E2E Autosave ${suffix()}`;
  let eventId: string | undefined;
  try {
    const angelegt = await entwurfAnlegen(a, titel);
    eventId = angelegt.eventId;
    const id = angelegt.id;
    const speichern = (m: string) => (r: Request) =>
      r.method() === m && new URL(r.url()).pathname.endsWith(`/api/protokolle/${id}`);
    const sperreFrei = (r: Request) =>
      r.method() === 'DELETE' && new URL(r.url()).pathname.endsWith(`/api/protokolle/${id}/sperre`);

    /** Tippt am Textende, geht sofort auf „Kalender“ und prüft, dass das PUT vor dem Freigeben ankam. */
    async function tippenUndVerlassen(text: string): Promise<void> {
      const ereignisse: string[] = [];
      const status: number[] = [];
      page.on('request', (r) => {
        if (speichern('PUT')(r)) ereignisse.push('PUT');
        if (sperreFrei(r)) ereignisse.push('DELETE');
      });
      page.on('response', (r) => {
        if (speichern('PUT')(r.request())) status.push(r.status());
      });
      // Der letzte Absatz liegt in „Sonstiges“ (außerhalb der Bausteine), dort wird am Ende getippt.
      await editor(page).getByRole('paragraph').last().click();
      await page.keyboard.press('End');
      await page.keyboard.type(text);
      await expect(page.getByText(text.trim()).first()).toBeVisible();
      await kalenderLink(page);
      await expect(page).toHaveURL(/\/kalender/);
      await expect.poll(() => status.length, { timeout: 15_000 }).toBeGreaterThan(0);
      expect(status.every((s) => s === 200)).toBe(true);
      expect(ereignisse.indexOf('PUT')).toBeGreaterThanOrEqual(0);
      const del = ereignisse.indexOf('DELETE');
      if (del >= 0) expect(ereignisse.indexOf('PUT')).toBeLessThan(del);
      page.removeAllListeners('request');
      page.removeAllListeners('response');
    }

    // 1-2: öffnen, tippen, sofort verlassen
    await page.goto(`protokolle/${id}`);
    await expect(page.getByRole('radio', { name: 'Bearbeiten' })).toBeChecked();
    await expect(editor(page)).toBeEditable();
    await tippenUndVerlassen('E2E Autosave eins');
    await expect.poll(() => inhaltText(a, id), { timeout: 15_000 }).toContain('E2E Autosave eins');

    // 3: erneut öffnen, Text da, bearbeitbar, kein Konflikt
    await page.goto(`protokolle/${id}`);
    await expect(page.getByText('E2E Autosave eins')).toBeVisible();
    await expect(editor(page)).toBeEditable();
    await expect(page.getByText(/inzwischen geändert/)).toHaveCount(0);

    // 4: „zwei“ anhängen, sofort verlassen, Browser zurück
    await tippenUndVerlassen(' zwei');
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/protokolle/${id}$`));
    await expect(page.getByText('E2E Autosave eins zwei')).toBeVisible();
    await expect(editor(page)).toBeEditable();
    await expect(page.getByText(/inzwischen geändert/)).toHaveCount(0);
    expect(await inhaltText(a, id)).toContain('E2E Autosave eins zwei');

    expect(konsole().filter((m) => !m.includes('404') && !m.includes('409'))).toEqual([]);
  } finally {
    await context.close();
    await raeumeSitzungAuf(a, eventId);
  }
});

test('Abschließen gesperrt', async ({ browser, request, baseURL }) => {
  const a = api(request);
  const { context, page } = await alsDesktop(browser, baseURL!);
  const titel = `E2E Gesperrt ${suffix()}`;
  const fremd = { 'x-tab-id': 'E2E-fremd' };
  const token = zugangstoken();
  const kopf = { authorization: `Bearer ${token}`, ...fremd };
  let eventId: string | undefined;
  let id: string | undefined;
  try {
    const angelegt = await entwurfAnlegen(a, titel);
    eventId = angelegt.eventId;
    id = angelegt.id;

    // 1: fremde Sperre
    const sperre = await request.post(`/api/protokolle/${id}/sperre`, { headers: kopf });
    expect(sperre.ok(), `Sperre: ${sperre.status()}`).toBe(true);
    await page.goto(`protokolle/${id}`);
    await expect(
      page.getByText('Abschließen geht erst, wenn das Protokoll wieder frei ist.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abschließen' })).toBeDisabled();
    await request.delete(`/api/protokolle/${id}/sperre`, { headers: kopf });

    // 2: künftige Sitzung (Beginn der Sitzung in der GET-Antwort verschoben)
    await page.route(`**/api/protokolle/${id}`, async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const antwort = await route.fetch();
      const body = (await antwort.json()) as { sitzung: { beginn: string } };
      body.sitzung.beginn = new Date(Date.now() + 7 * 86_400_000).toISOString();
      return route.fulfill({ response: antwort, json: body });
    });
    await page.goto(`protokolle/${id}`);
    await expect(page.getByText('Abschließen geht ab Beginn der Sitzung.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abschließen' })).toBeDisabled();
  } finally {
    if (id)
      await request
        .delete(`/api/protokolle/${id}/sperre`, { headers: kopf })
        .catch(() => undefined);
    await context.close();
    await raeumeSitzungAuf(a, eventId);
  }
});
