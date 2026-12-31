import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  api,
  datumIso,
  ich,
  legeSitzungAn,
  raeumeSitzungAuf,
  suffix,
  zugangstoken,
  type Api,
} from './helfer/api';
import { dialog, meldungenSchliessen } from './helfer/bedienung';

interface Knoten {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Knoten[];
}

const absatz = (): Knoten => ({ type: 'paragraph' });

/**
 * Ersetzt per API den Inhalt des Entwurfs durch ein Thema mit den Todos (zuständig nur Testuser2). Die Vorlage wird
 * geleert, damit keine Aktionen aus offenen Punkten früherer Sitzungen (echte Mitglieder) dazukommen.
 */
async function themaMitTodos(
  request: APIRequestContext,
  id: string,
  sub: string,
  titel: string[],
): Promise<void> {
  const kopf = { authorization: `Bearer ${zugangstoken()}`, 'x-tab-id': 'E2E-aktionen' };
  const sperre = await request.post(`/api/protokolle/${id}/sperre`, { headers: kopf });
  expect(sperre.ok(), `Sperre: ${sperre.status()}`).toBe(true);
  try {
    const p = await api(request).get<{
      version: number;
      kopf: unknown;
      inhalt: { content: Knoten[] };
    }>(`/api/protokolle/${id}`);
    for (const abschnitt of p.inhalt.content) abschnitt.content = [absatz()];
    const sonstiges = p.inhalt.content.find((k) => k.attrs?.['art'] === 'sonstiges')!;
    sonstiges.content = [
      {
        type: 'bausteinThema',
        attrs: { id: randomUUID(), daten: { titel: 'E2E Thema' } },
        content: [
          absatz(),
          ...titel.map((t) => ({
            type: 'bausteinTodo',
            attrs: {
              id: randomUUID(),
              daten: {
                titel: t,
                zustaendig: [{ art: 'person', sub }],
                faelligAm: datumIso(14),
                modus: 'einzeln',
                todoId: null,
              },
            },
            content: [absatz()],
          })),
        ],
      },
    ];
    const gespeichert = await request.put(`/api/protokolle/${id}`, {
      headers: kopf,
      data: { inhalt: p.inhalt, kopf: p.kopf, version: p.version },
    });
    expect(gespeichert.ok(), `Speichern: ${gespeichert.status()} ${await gespeichert.text()}`).toBe(
      true,
    );
  } finally {
    await request.delete(`/api/protokolle/${id}/sperre`, { headers: kopf });
  }
}

/** Todos aus Protokollen lassen sich nicht löschen: abhaken, damit sie nicht offen stehen bleiben. */
async function hakeTodosAb(a: Api, titel: string[]): Promise<void> {
  const liste = await a.get<{ id: string; titel: string }[]>('/api/me/todos');
  for (const t of liste.filter((x) => titel.includes(x.titel))) {
    await a.put(`/api/me/todos/${t.id}/erledigt`, { erledigt: true });
  }
}

test('Protokoll abschließen und Aktionen später ausführen', async ({ page, request }) => {
  const a = api(request);
  const s = suffix();
  const todos = [`E2E Todo A ${s}`, `E2E Todo B ${s}`];
  let eventId: string | undefined;

  try {
    eventId = await legeSitzungAn(a, `E2E Aktionen ${s}`);
    const { id } = await a.post<{ id: string }>('/api/protokolle', { eventId });
    await themaMitTodos(request, id, (await ich(a)).sub, todos);

    // 1
    await page.goto(`protokolle/${id}`);
    await meldungenSchliessen(page);
    await page.getByRole('button', { name: 'Abschließen', exact: true }).click();
    const modal = dialog(page, 'Protokoll abschließen');
    await expect(modal.getByRole('checkbox')).toHaveCount(2);
    for (const haken of await modal.getByRole('checkbox').all()) await haken.uncheck();
    await modal.getByRole('button', { name: 'Abschließen', exact: true }).click();
    await expect(modal).toBeHidden();

    const sprung = page.getByRole('button', { name: '2 Aktionen offen' });
    // Solange etwas offen ist, ist der Kartentitel eine reine Überschrift (nicht zuklappbar).
    const titel = page.getByRole('heading', { name: 'Aktionen (2)' });
    const karte = page.getByRole('button', { name: 'Aktionen (2)' });
    const ausfuehren = page.getByRole('button', { name: 'Ausführen', exact: true });
    await expect(sprung).toBeVisible();
    await expect(titel).toBeVisible();
    await expect(karte).toHaveCount(0);
    await expect(ausfuehren).toHaveCount(2);
    // Reihenfolge: Sprungknopf, Inhalt, Karte.
    const thema = page.getByText('E2E Thema').first();
    const y = async (l: typeof thema) => (await l.boundingBox())!.y;
    await expect(thema).toBeVisible();
    expect(await y(sprung)).toBeLessThan(await y(thema));
    expect(await y(thema)).toBeLessThan(await y(titel));

    // 2
    await meldungenSchliessen(page);
    await sprung.click();
    await expect(titel).toBeInViewport();

    // 3
    await ausfuehren.first().click();
    await expect(page.getByRole('button', { name: '1 Aktion offen' })).toBeVisible();
    await expect(page.getByText('Todo für 1 Person angelegt.').first()).toBeVisible();
    await expect(ausfuehren).toHaveCount(1);
    await meldungenSchliessen(page);

    // 4
    await ausfuehren.click();
    await expect(ausfuehren).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Aktion(en)? offen/ })).toHaveCount(0);
    await expect(karte).toHaveAttribute('aria-expanded', 'true');

    // 5
    await page.reload();
    await expect(karte).toHaveAttribute('aria-expanded', 'false');
    await meldungenSchliessen(page);
    await karte.click();
    await expect(karte).toHaveAttribute('aria-expanded', 'true');
    await karte.click();
    await expect(karte).toHaveAttribute('aria-expanded', 'false');
  } finally {
    await hakeTodosAb(a, todos);
    await raeumeSitzungAuf(a, eventId);
  }
});
