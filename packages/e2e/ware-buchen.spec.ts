import { expect, test } from '@playwright/test';
import { api, suffix, type Api } from './helfer/api';
import { dialog, meldungenSchliessen, waehle, zahlFeld } from './helfer/bedienung';

interface Gebinde {
  id: string;
  verpackungseinheit: string;
  archiviert: boolean;
}

interface Angelegt {
  ort?: string;
  warengruppe?: string;
  ware?: string;
  gebinde?: string;
  /** Selbst angelegtes Gebinde (sonst wird ein vorhandener Kasten mitbenutzt und bleibt). */
  eigenesGebinde?: boolean;
}

/** Löscht die Buchungen und dann (sonst archiviert) Ware, Warengruppe, Gebinde und Lagerort. */
async function aufraeumen(a: Api, x: Angelegt): Promise<void> {
  if (x.ware) {
    // Ohne Vorgänge (neueste zuerst gelöscht) lassen sich Ware und Lagerort ganz löschen.
    const vorgaenge = await a.get<{ id: string }[]>(`/api/waren/${x.ware}/vorgaenge`);
    for (const v of vorgaenge) await a.loesche(`/api/bestand/vorgaenge/${v.id}`);
  }
  const weg = async (pfad: string) => {
    const antwort = await a.loesche(pfad);
    if (!antwort.ok()) await a.put(`${pfad}/archiv`, { archiviert: true }).catch(() => undefined);
  };
  if (x.ware) await weg(`/api/waren/${x.ware}`);
  if (x.warengruppe) await weg(`/api/warengruppen/${x.warengruppe}`);
  if (x.gebinde && x.eigenesGebinde) await weg(`/api/gebinde/${x.gebinde}`);
  if (x.ort) await weg(`/api/lagerorte/${x.ort}`);
}

test('Ware einlagern und entnehmen', async ({ page, request }) => {
  const a = api(request);
  const s = suffix();
  const name = `E2E Bier ${s}`;
  const ort = `E2E Lager ${s}`;
  const x: Angelegt = {};

  try {
    const vorhanden = (await a.get<Gebinde[]>('/api/gebinde')).find(
      (g) => g.verpackungseinheit === 'kasten' && !g.archiviert,
    );
    x.gebinde = vorhanden?.id;
    if (!x.gebinde) {
      x.gebinde = (
        await a.post<{ id: string }>('/api/gebinde', { verpackungseinheit: 'kasten' })
      ).id;
      x.eigenesGebinde = true;
    }
    x.ort = (await a.post<{ id: string }>('/api/lagerorte', { name: ort, parentId: null })).id;
    x.warengruppe = (
      await a.post<{ id: string }>('/api/warengruppen', { name: `${name} Gruppe`, parentId: null })
    ).id;
    x.ware = (
      await a.post<{ id: string }>('/api/waren', {
        name,
        warengruppeId: x.warengruppe,
        mhdArt: 'keins',
        gebindeIds: [x.gebinde],
        aliase: [],
        standardGebindeId: x.gebinde,
      })
    ).id;

    const modal = dialog(page);
    const gebindeFeld = modal.getByRole('combobox', { name: 'Gebinde', exact: true });
    const gebindeWaehlen = async () => {
      // Die Ware hat neben dem Kasten auch dessen Einzelflasche; der Kasten heißt „<Anzahl> x …“.
      await gebindeFeld.click();
      const kasten = page.getByRole('option', { name: /^\d+ x / });
      await kasten.click();
      await expect(gebindeFeld).toHaveValue(/^\d+ x /);
    };
    const anzahl = zahlFeld(page, 'Anzahl');

    // 1
    await page.goto(`waren/${x.ware}`);
    await expect(page.getByRole('heading', { name })).toBeVisible();
    await meldungenSchliessen(page);
    await page.getByRole('button', { name: 'Einlagern', exact: true }).click();
    await waehle(page, 'Lagerort', ort);
    await expect(modal.getByText('Hier ist nichts vorhanden.')).toBeVisible();

    // 2
    await gebindeWaehlen();
    await anzahl.eingabe.fill('2');
    await anzahl.erwarteWert(2);
    await modal.getByRole('button', { name: 'Einlagern', exact: true }).click();
    await expect(page.getByText('Die Einlagerung wurde gebucht.')).toBeVisible();
    await expect(page.getByText('Gesamt: 2 Kästen')).toBeVisible();
    await meldungenSchliessen(page);

    // 3
    await page.getByRole('button', { name: 'Entnehmen', exact: true }).click();
    await expect(modal.getByRole('combobox', { name: 'Lagerort', exact: true })).toHaveValue(ort);
    await expect(modal.getByText('Hier vorhanden: 2 Kästen')).toBeVisible();
    await expect(modal.getByText(/^Entnommen wird das Älteste zuerst/)).toBeVisible();

    // 4
    await gebindeWaehlen();
    await anzahl.eingabe.fill('1');
    await anzahl.erwarteWert(1);
    await modal.getByRole('button', { name: 'Entnehmen', exact: true }).click();
    await expect(page.getByText('Gesamt: 1 Kasten')).toBeVisible();

    // 5
    await page.goto(`lager/${x.ort}/einlagern`);
    await meldungenSchliessen(page);
    await page.getByRole('button', { name: '+ Ware' }).click();
    const hinzufuegen = dialog(page, 'Ware hinzufügen');
    await waehle(page, 'Ware', name);
    await hinzufuegen.getByRole('button', { name: 'Hinzufügen' }).click();
    await expect(page.getByText('vorhanden: 1 Kasten')).toBeVisible();
  } finally {
    await aufraeumen(api(request), x);
  }
});
