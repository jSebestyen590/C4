import { expect, type Locator, type Page } from '@playwright/test';
import { ich, type Api } from './api';

/** Eine Taste der Betragsliste (`bezeichnung` ohne Bezeichnung weglassen). */
export interface Betrag {
  bezeichnung?: string;
  betragCent: number;
}

interface KontingentStand {
  restCent: number;
  verbrauchtCent: number;
  abschluss: { id: string } | null;
}
interface KontingentListenEintrag {
  id: string;
  art: 'vorauszahlung' | 'nachtraeglich';
  stand: KontingentStand;
}

/** Aktuelle Betragsliste (Vorgaben für die Tasten), in Anzeigereihenfolge. */
export async function holeBetraege(a: Api): Promise<Betrag[]> {
  const liste = await a.get<{ bezeichnung: string | null; betragCent: number }[]>(
    '/api/kontingent-betraege',
  );
  return liste.map((b) => ({
    ...(b.bezeichnung ? { bezeichnung: b.bezeichnung } : {}),
    betragCent: b.betragCent,
  }));
}

/** Ersetzt die Betragsliste (ein einziger Datensatz, siehe `docs/kontingente.md`). */
export async function setzeBetraege(a: Api, betraege: Betrag[]): Promise<void> {
  await a.put('/api/kontingent-betraege', { betraege });
}

/** Legt ein Event für heute an (läuft von jetzt -1 h bis +1 h, nur Testuser2 sieht es). */
export async function legeEventAn(a: Api, titel: string): Promise<string> {
  const kategorien = await a.get<
    { id: string; art: string; protokoll: boolean; archiviert: boolean }[]
  >('/api/kalender/kategorien');
  const kategorie = kategorien.find((k) => k.art === 'teilnahme' && !k.protokoll && !k.archiviert);
  if (!kategorie) throw new Error('Keine einfache Teilnahme-Kategorie');
  const { id } = await a.post<{ id: string }>('/api/kalender/events', {
    titel,
    beschreibung: '',
    kategorieId: kategorie.id,
    beginn: new Date(Date.now() - 3_600_000).toISOString(),
    ende: new Date(Date.now() + 3_600_000).toISOString(),
    schichten: [],
    teilnahmeStatus: [],
    eingeladen: [(await ich(a)).sub],
    bilderOrdner: false,
  });
  return id;
}

/** Legt ein Kontingent per API an und gibt seine ID zurück. */
export async function legeKontingentAn(
  a: Api,
  opts: {
    eventId: string;
    art: 'vorauszahlung' | 'nachtraeglich';
    externName?: string;
    mitgliedSub?: string;
    einzahlungCent?: number;
    tasten?: Betrag[];
  },
): Promise<string> {
  const { id } = await a.post<{ id: string }>('/api/kontingente', {
    idempotenzSchluessel: crypto.randomUUID(),
    eventId: opts.eventId,
    art: opts.art,
    ...(opts.externName ? { externName: opts.externName } : {}),
    ...(opts.mitgliedSub ? { mitgliedSub: opts.mitgliedSub } : {}),
    ...(opts.einzahlungCent !== undefined ? { einzahlungCent: opts.einzahlungCent } : {}),
    tasten: opts.tasten ?? [],
  });
  return id;
}

/**
 * Räumt ein Event mit Kontingenten auf (best effort): Ein Event mit Kontingenten lässt sich nicht löschen (die
 * Buchungen bleiben stehen), deshalb werden offene Kontingente abgeschlossen (Rest ausgezahlt bzw. bar bezahlt) und
 * das Event wird abgesagt. Kontingente mit Abschluss bleiben; ihr
 * Rechnungsentwurf wird gelöscht, eine noch gültige Rechnung storniert.
 */
export async function raeumeEventAuf(a: Api, eventId: string | undefined): Promise<void> {
  if (!eventId) return;
  const liste = await a
    .get<KontingentListenEintrag[]>('/api/kontingente', { eventId })
    .catch(() => []);
  for (const k of liste) {
    if (k.stand.abschluss) {
      // Aus „Per Rechnung“: Ein Entwurf wird verworfen, eine gestellte Rechnung storniert.
      const detail = await a
        .get<{
          abschluesse: { rechnungsentwurfId: string | null; rechnungId: string | null }[];
        }>(`/api/kontingente/${k.id}`)
        .catch(() => null);
      for (const abschluss of detail?.abschluesse ?? []) {
        if (abschluss.rechnungsentwurfId)
          await a.loesche(`/api/finanzen/rechnung-entwuerfe/${abschluss.rechnungsentwurfId}`);
        if (abschluss.rechnungId)
          await a
            .post(`/api/finanzen/rechnungen/${abschluss.rechnungId}/storno`, {
              idempotenzSchluessel: crypto.randomUUID(),
              begruendung: 'E2E Aufräumen',
            })
            .catch(() => undefined);
      }
      continue;
    }
    await a
      .post(`/api/kontingente/${k.id}/abschluss`, {
        idempotenzSchluessel: crypto.randomUUID(),
        art: k.art === 'vorauszahlung' ? 'rest_ausgezahlt' : 'bar_bezahlt',
        erwartetCent: k.art === 'vorauszahlung' ? k.stand.restCent : k.stand.verbrauchtCent,
      })
      .catch(() => undefined);
  }
  await a.put(`/api/kalender/events/${eventId}/absage`, { abgesagt: true }).catch(() => undefined);
}

/** Stand des Kontingents (Rest bzw. Summe) im großen Feld der Kontingent-Seite. */
export function standFeld(page: Page): Locator {
  return page
    .getByText(/^(Rest|Summe)$/)
    .first()
    .locator('xpath=following-sibling::*[1]');
}

/** Wert eines Standfelds in Cent (aus „1.234,50 €“). */
export function inCent(text: string): number {
  return Math.round(Number(text.replace(/[^\d,]/g, '').replace(',', '.')) * 100);
}

/** Eine Taste zum Abstreichen; `name` ist die Bezeichnung (z. B. `E2E Bier`) oder der Betrag (`0,50 €`). */
export function taste(page: Page, name: string | RegExp): Locator {
  return page.getByRole('button', { name });
}

/**
 * Storniert den neuesten Eintrag, der sich stornieren lässt (erste Schaltfläche „Eintrag-Aktionen“ im Verlauf), mit
 * der vorbelegten Begründung oder `begruendung`.
 */
export async function storniereNeuestenEintrag(page: Page, begruendung?: string): Promise<void> {
  await page.getByRole('button', { name: 'Eintrag-Aktionen' }).first().click();
  await page.getByRole('menuitem', { name: 'Stornieren' }).click();
  const dialog = page.getByRole('dialog', { name: 'Eintrag stornieren' });
  await expect(dialog).toBeVisible();
  if (begruendung) await dialog.getByLabel('Begründung').fill(begruendung);
  await dialog.getByRole('button', { name: 'Stornieren', exact: true }).click();
  await expect(dialog).toBeHidden();
}
