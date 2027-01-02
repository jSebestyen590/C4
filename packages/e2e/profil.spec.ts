import { expect, test, type Page } from '@playwright/test';
import { api, ich, mitgliedSub, suffix, type Api } from './helfer/api';
import { dialog, meldungenSchliessen } from './helfer/bedienung';

interface MeinProfil {
  ueberMich: string | null;
}

/** Setzt „Über mich“ zurück, ohne andere Felder zu verändern (die PUT-Route ersetzt das ganze Profil). */
async function ueberMichZuruecksetzen(a: Api, wert: string | null): Promise<void> {
  const aktuell = await a.get<MeinProfil>('/api/me/mitglied');
  if (aktuell.ueberMich === wert) return;
  await a.put('/api/me/mitglied', { ...aktuell, ueberMich: wert });
}

const speichern = (page: Page) =>
  page.getByRole('button', { name: 'Speichern', exact: true }).click();

test('Profil: Benutzername vergeben', async ({ page, request }) => {
  const a = api(request);
  const ichSelbst = await ich(a);
  expect(ichSelbst.username).toBe('Testuser2');
  // Vorbedingung: Testuser3 existiert, sonst würde der Name wirklich vergeben.
  await mitgliedSub(a, 'Testuser3');
  const vorher = (await a.get<MeinProfil>('/api/me/mitglied')).ueberMich;
  const text = `E2E Über mich ${suffix()}`;

  // Sicherung: außer dem vergebenen Namen „Testuser3“ geht nie ein Namenswechsel an den Server.
  await page.route('**/api/me/username', async (route) => {
    const body = route.request().postDataJSON() as { username?: string } | null;
    if (body?.username === 'Testuser3') await route.continue();
    else await route.abort();
  });

  try {
    await page.goto('profil');
    const benutzername = page.getByLabel('Benutzername');
    const ueberMich = page.getByLabel('Über mich');
    await expect(benutzername).toHaveValue('Testuser2');
    await meldungenSchliessen(page);

    await benutzername.fill('Testuser3');
    await ueberMich.fill(text);
    await speichern(page);
    await expect(page.getByText('Dieser Benutzername ist bereits vergeben.')).toBeVisible();
    await expect(page.getByText('Das Profil konnte nicht gespeichert werden.')).toHaveCount(0);
    await expect(benutzername).toHaveValue('Testuser3');

    await page.getByRole('button', { name: 'Menü', exact: true }).click();
    await page.getByRole('link', { name: 'Historie', exact: true }).click();
    const verwerfen = dialog(page, 'Änderungen verwerfen?');
    await expect(verwerfen).toBeVisible();
    await verwerfen.getByRole('button', { name: 'Verwerfen' }).click();
    await expect(page).toHaveURL(/\/historie$/);

    await page.goto('profil');
    await expect(benutzername).toHaveValue('Testuser2');
    await expect(ueberMich).toHaveValue(text);

    await ueberMich.fill('');
    await speichern(page);
    await expect(page.getByText('Dein Profil wurde gespeichert.')).toBeVisible();
    await page.reload();
    await expect(benutzername).toHaveValue('Testuser2');
    await expect(ueberMich).toHaveValue('');
  } finally {
    await ueberMichZuruecksetzen(a, vorher);
    expect((await ich(a)).username).toBe('Testuser2');
  }
});
