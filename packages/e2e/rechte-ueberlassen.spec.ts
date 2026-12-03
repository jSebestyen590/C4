import { expect, test, type APIRequestContext } from '@playwright/test';
import { api, datumDe, datumIso } from './helfer/api';
import {
  bestaetigen,
  keinHorizontalScroll,
  meldungenSchliessen,
  mitgliedWaehlen,
} from './helfer/bedienung';
import { beobachteConsole } from './pruefungen';

/** Heute plus `tage` als ISO und als Anzeige `TT.MM.JJJJ`. */
function datum(tage = 0): { iso: string; anzeige: string } {
  const iso = datumIso(tage);
  return { iso, anzeige: datumDe(iso) };
}

interface Mitglied {
  sub: string;
  username: string | null;
}
interface Posten {
  id: string;
  name: string;
  archiviert: boolean;
  besetzungen: { id: string }[];
}
interface Ueberlassung {
  id: string;
}

// Gemeinsame Testdaten (ein Posten, ein Empfänger); die Abläufe laufen nacheinander, nur im Telefon-Projekt.
test.describe.configure({ mode: 'serial' });
test.setTimeout(60_000);
test.use({ actionTimeout: 10_000 });
test.skip(({ isMobile }) => !isMobile, 'Prüfablauf gilt für Telefonbreite');

async function mitglied(request: APIRequestContext, username: string): Promise<Mitglied> {
  const liste = await api(request).get<Mitglied[]>('/api/mitglieder');
  const m = liste.find((e) => e.username === username);
  if (!m) throw new Error(`Mitglied ${username} nicht gefunden`);
  return m;
}

/** Beendet alle Überlassungen an das Mitglied, damit Läufe unabhängig voneinander sind. */
async function ueberlassungenLoeschen(request: APIRequestContext, sub: string): Promise<void> {
  const liste = await api(request).get<Ueberlassung[]>(
    `/api/rechte-ueberlassungen?mitglied=${encodeURIComponent(sub)}`,
  );
  for (const u of liste) await api(request).loesche(`/api/rechte-ueberlassungen/${u.id}`);
}

test('Postenüberlassung anlegen, ändern und beenden', async ({ page, request }) => {
  const ich = await mitglied(request, 'Testuser2');
  const leon = await mitglied(request, 'Leon');
  await ueberlassungenLoeschen(request, leon.sub);

  // Vorbedingung per API: Posten mit Rechten, Testuser2 ab heute besetzt.
  const { id } = await api(request).post<{ id: string }>('/api/posten', {
    name: 'E2E Rechte',
    bezeichnungMaennlich: 'Tester',
    bezeichnungWeiblich: 'Testerin',
    bezeichnungNeutral: 'Tester:in',
  });
  await api(request).put(`/api/admin/posten/${id}/rechte`, {
    rechte: ['waren:verwalten', 'inventar:verwalten'],
  });
  await api(request).post(`/api/posten/${id}/besetzungen`, {
    mitgliedSub: ich.sub,
    start: datum().iso,
  });

  const konsole = beobachteConsole(page);
  try {
    const heute = datum();
    const ende = datum(30);
    await page.goto(`posten/${id}`);
    await page.getByRole('button', { name: 'Rechte überlassen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Rechte überlassen' });
    await mitgliedWaehlen(dialog, 'Leon', 'Leon (Leon Pinker)');
    await dialog.getByRole('checkbox', { name: 'Waren verwalten' }).check();
    await expect(dialog.getByLabel('Start')).toHaveValue(heute.iso);
    await dialog.getByLabel('Ende (optional)').fill(ende.iso);
    await dialog.getByRole('button', { name: 'Überlassen' }).click();

    await expect(page.getByText('Die Rechte wurden überlassen.')).toBeVisible();
    const karte = page.getByRole('button', { name: /^Leon/ });
    await expect(karte).toContainText(`seit ${heute.anzeige}, bis ${ende.anzeige}`);
    await expect(karte).toContainText('von Testuser2 als Tester:in');

    // Karte öffnen (Klick auf den Zeitraumtext, nicht auf den Namenslink).
    await karte.getByText(`seit ${heute.anzeige}`).click();
    const aendern = page.getByRole('dialog', { name: 'Überlassung ändern' });
    await expect(aendern.getByText('Für Leon')).toBeVisible();
    await aendern.getByRole('checkbox', { name: 'Inventar verwalten' }).check();
    await aendern.getByLabel('Ende (optional)').fill('');
    await aendern.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Die Überlassung wurde gespeichert.')).toBeVisible();
    await expect(karte).toContainText('Inventar verwalten');
    await expect(karte).toContainText('Waren verwalten');
    await expect(karte).toContainText(`seit ${heute.anzeige}, unbefristet`);

    // Ende vor dem Start wird abgelehnt.
    await karte.getByText(`seit ${heute.anzeige}`).click();
    const erneut = page.getByRole('dialog', { name: 'Überlassung ändern' });
    await erneut.getByLabel('Ende (optional)').fill(datum(-1).iso);
    await erneut.getByRole('button', { name: 'Speichern' }).click();
    await expect(erneut.getByText('Das Ende darf nicht vor dem Start liegen.')).toBeVisible();

    await erneut.getByRole('button', { name: 'Überlassung beenden' }).click();
    await bestaetigen(page, 'Überlassung beenden?', 'Beenden');
    await expect(page.getByText('Die Überlassung wurde beendet.')).toBeVisible();
    await expect(page.getByText('Es sind keine Rechte überlassen.')).toBeVisible();

    await keinHorizontalScroll(page);
    expect(konsole()).toEqual([]);

    await meldungenSchliessen(page);
    await page.getByRole('button', { name: 'Archivieren' }).click();
    await expect(page.getByRole('button', { name: 'Rechte überlassen' })).toHaveCount(0);
  } finally {
    // Aufräumen auch bei Fehlern: Überlassungen weg, Besetzung gelöscht, Posten archiviert.
    await ueberlassungenLoeschen(request, leon.sub);
    const posten = await api(request).get<Posten>(`/api/posten/${id}`);
    for (const b of posten.besetzungen) {
      await api(request).loesche(`/api/posten/${id}/besetzungen/${b.id}`);
    }
    if (!posten.archiviert) {
      await api(request).put(`/api/posten/${id}/archiv`, { archiviert: true });
    }
  }
});

test('Direkte Vergabe (Mitgliedsseite)', async ({ page, request }) => {
  const leon = await mitglied(request, 'Leon');
  await ueberlassungenLoeschen(request, leon.sub);

  const konsole = beobachteConsole(page);
  try {
    const heute = datum();
    const ende = datum(7);
    const ende2 = datum(8);
    await page.goto('mitglieder/Leon');
    await expect(page.getByText('Diesem Mitglied sind keine Rechte überlassen.')).toBeVisible();
    await page.getByRole('button', { name: 'Rechte vergeben' }).click();
    const dialog = page.getByRole('dialog', { name: 'Rechte vergeben' });
    await expect(dialog.getByLabel('Mitglied')).toBeDisabled();
    await expect(dialog.getByLabel('Mitglied')).toHaveValue('Leon (Leon Pinker)');
    await expect(dialog.getByLabel('Start')).toHaveValue(heute.iso);
    await dialog.getByRole('checkbox', { name: 'Waren verwalten' }).check();
    await dialog.getByLabel('Ende (optional)').fill(ende.iso);
    await dialog.getByRole('button', { name: 'Vergeben' }).click();

    await expect(page.getByText('Die Rechte wurden überlassen.')).toBeVisible();
    await expect(dialog).toBeHidden();
    const karte = page.getByRole('button', { name: 'Waren verwalten' });
    await expect(karte).toContainText(`seit ${heute.anzeige}, bis ${ende.anzeige}`);
    await expect(karte).toContainText('direkt von Testuser2');

    await karte.getByText(`seit ${heute.anzeige}`).click();
    const aendern = page.getByRole('dialog', { name: 'Überlassung ändern' });
    await expect(aendern.getByText('Für Leon')).toBeVisible();
    await aendern.getByLabel('Ende (optional)').fill(ende2.iso);
    await aendern.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByText('Die Überlassung wurde gespeichert.')).toBeVisible();
    await expect(karte).toContainText(`seit ${heute.anzeige}, bis ${ende2.anzeige}`);

    await karte.getByText(`seit ${heute.anzeige}`).click();
    await page
      .getByRole('dialog', { name: 'Überlassung ändern' })
      .getByRole('button', { name: 'Überlassung beenden' })
      .click();
    await bestaetigen(page, 'Überlassung beenden?', 'Beenden');
    await expect(page.getByText('Die Überlassung wurde beendet.')).toBeVisible();
    await expect(page.getByText('Diesem Mitglied sind keine Rechte überlassen.')).toBeVisible();

    await page.goto('mitglieder/Testuser2');
    await expect(page.getByRole('heading', { name: 'Mein Profil' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rechte vergeben' })).toHaveCount(0);
    await keinHorizontalScroll(page);
    expect(konsole()).toEqual([]);
  } finally {
    await ueberlassungenLoeschen(request, leon.sub);
  }
});
