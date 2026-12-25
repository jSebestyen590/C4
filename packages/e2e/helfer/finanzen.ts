import { expect, type Page } from '@playwright/test';
import { datumIso, type Api } from './api';
import { dialog } from './bedienung';
import { testbildDatei } from './testbild';

/** Lädt über „Datei wählen“ ein PNG hoch und übernimmt es im Zuschnitt-Dialog. */
export async function ladeBelegbildHoch(page: Page, name: string): Promise<void> {
  await page.getByLabel('Datei wählen').setInputFiles(testbildDatei(600, 800, name));
  await dialog(page, 'Abschnitt zuschneiden').getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.getByText(name.replace('.png', ''), { exact: false }).first()).toBeVisible();
}

/** Storniert eine Buchung per API, falls sie noch nicht storniert ist (Aufräumen). */
export async function storniere(a: Api, buchungId: string): Promise<void> {
  const b = await a.get<{ storniertDurch: unknown }>(`/api/finanzen/buchungen/${buchungId}`);
  if (b.storniertDurch) return;
  await a.post(`/api/finanzen/buchungen/${buchungId}/storno`, {
    idempotenzSchluessel: crypto.randomUUID(),
    datum: datumIso(),
    text: 'E2E Aufräumen',
  });
}
