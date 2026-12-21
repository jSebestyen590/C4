import { expect, type Page } from '@playwright/test';
import type { Api } from './api';

/** Dev-Postfach: einzige Adresse, an die Specs Rechnungs-Mails senden (siehe docs/e2e.md). */
export const E2E_MAILADRESSE = 'rechnungen-dev@c4-leipzig.de';

/** Externer Rechnungsempfänger der Liste `GET /finanzen/rechnungsempfaenger` (nur die Felder, die die Specs brauchen). */
interface EmpfaengerZeile {
  id: string;
  name: string;
}

/** Legt einen externen Rechnungsempfänger per API an (Name mit Präfix E2E und Suffix). */
export async function legeEmpfaengerAn(
  a: Api,
  daten: { name: string; kaeuferreferenz?: string },
): Promise<string> {
  const antwort = await a.post<{ id: string }>('/api/finanzen/rechnungsempfaenger', {
    strasse: 'Hauptstraße 5',
    plz: '10115',
    ort: 'Berlin',
    land: 'DE',
    email: E2E_MAILADRESSE,
    ...daten,
  });
  return antwort.id;
}

/** Archiviert alle aktiven Empfänger, deren Name mit `namensanfang` beginnt (Aufräumen, best effort). */
export async function archiviereEmpfaenger(a: Api, namensanfang: string): Promise<void> {
  const liste = await a.get<EmpfaengerZeile[]>('/api/finanzen/rechnungsempfaenger');
  for (const e of liste.filter((x) => x.name.startsWith(namensanfang)))
    await a
      .patch(`/api/finanzen/rechnungsempfaenger/${e.id}`, { archiviert: true })
      .catch(() => undefined);
}

/** Wählt im Empfängerfeld einer neuen Rechnung den externen Empfänger; danach liegt die Seite auf dem Entwurf. */
export async function waehleEmpfaenger(page: Page, name: string): Promise<void> {
  const feld = page.getByPlaceholder('Mitglied oder externen Empfänger suchen');
  await feld.click();
  await feld.fill(name);
  await page.getByRole('option', { name }).first().click();
}

/** Die Seite des Rechnungs-Entwurfs hat gespeichert (Statuszeile „Entwurf gespeichert“). */
export async function erwarteEntwurfGespeichert(page: Page): Promise<void> {
  await expect(page.getByRole('status').filter({ hasText: 'Entwurf gespeichert' })).toBeVisible();
}
