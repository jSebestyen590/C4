import { expect, type Page } from '@playwright/test';
import { datumIso, type Api } from './api';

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
  // Solange die Empfänger noch laden, steht nur „… als neuen Empfänger anlegen“ in der Liste.
  await page
    .getByRole('option', { name })
    .filter({ hasNotText: 'als neuen Empfänger anlegen' })
    .first()
    .click();
}

/** Die Seite des Rechnungs-Entwurfs hat gespeichert (Statuszeile „Entwurf gespeichert“). */
export async function erwarteEntwurfGespeichert(page: Page): Promise<void> {
  await expect(page.getByRole('status').filter({ hasText: 'Entwurf gespeichert' })).toBeVisible();
}

/**
 * Stellt per API eine Rechnung (ein Freitext-Posten, 50,00 € brutto, 19 %, erste freie Erlös-Kategorie) an den
 * Empfänger und liefert Id und Nummer. Das PDF entsteht beim Stellen. Der Entwurf wird dabei zur Rechnung.
 */
export async function stelleRechnung(
  a: Api,
  empfaengerId: string,
  betreff: string,
): Promise<{ id: string; nummer: string }> {
  const konten =
    await a.get<{ id: string; art: string; parentId: string | null; archiviert: boolean }[]>(
      '/api/finanzen/konten',
    );
  const eltern = new Set(konten.flatMap((k) => (k.parentId ? [k.parentId] : [])));
  const erloes = konten.find((k) => k.art === 'erloes' && !k.archiviert && !eltern.has(k.id));
  if (!erloes) throw new Error('Keine Erlös-Kategorie vorhanden');
  const { id } = await a.post<{ id: string }>('/api/finanzen/rechnung-entwuerfe', {
    daten: {
      empfaenger: { typ: 'extern', id: empfaengerId },
      leistungVon: datumIso(),
      betreff,
      modus: 'brutto',
      posten: [
        {
          art: 'frei',
          text: 'E2E Versandposten',
          anzahlMilli: 1000,
          einzelpreisCent: 5000,
          steuersatz: 1900,
          erloesKontoId: erloes.id,
        },
      ],
    },
  });
  return a.post<{ id: string; nummer: string }>(`/api/finanzen/rechnung-entwuerfe/${id}/stellen`, {
    idempotenzSchluessel: crypto.randomUUID(),
    bestaetigt: [],
  });
}
