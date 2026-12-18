import { expect, type Page } from '@playwright/test';
import type { Api } from './api';

export interface E2eWare {
  id: string;
  name: string;
  warengruppeId: string;
  gebindeId: string;
  /** Das Gebinde gab es schon (Gebinde sind eindeutig) und bleibt beim Aufräumen stehen. */
  gebindeVorhanden: boolean;
}

/**
 * Legt eine Ware samt Warengruppe und Gebinde (1 l Flasche) an; Name und Suchbegriffe tragen Präfix `E2E` bzw. sind
 * frei wählbar. Die Ware erscheint damit automatisch im Angebotsvergleich.
 */
export async function legeWareAn(
  a: Api,
  name: string,
  suchbegriffe: string[],
  aliase: string[] = [],
): Promise<E2eWare> {
  // Gebinde sind eindeutig: ein vorhandenes 1-l-Flaschen-Gebinde wird wiederverwendet.
  const gebinde = await a.get<
    {
      id: string;
      menge: number | null;
      einheit: string | null;
      verpackungseinheit: string;
      unterGebindeId: string | null;
    }[]
  >('/api/gebinde');
  const vorhanden = gebinde.find(
    (g) =>
      g.menge === 1 && g.einheit === 'l' && g.verpackungseinheit === 'flasche' && !g.unterGebindeId,
  );
  const gebindeId =
    vorhanden?.id ??
    (
      await a.post<{ id: string }>('/api/gebinde', {
        menge: 1,
        einheit: 'l',
        verpackungseinheit: 'flasche',
      })
    ).id;
  const { id: warengruppeId } = await a.post<{ id: string }>('/api/warengruppen', {
    name: `${name} Gruppe`,
    parentId: null,
  });
  const { id } = await a.post<{ id: string }>('/api/waren', {
    name,
    warengruppeId,
    mhdArt: 'keins',
    gebindeIds: [gebindeId],
    aliase,
    standardGebindeId: gebindeId,
  });
  await a.put(`/api/angebote/merkliste/${id}`, { suchbegriffe, vergleichen: true });
  return { id, name, warengruppeId, gebindeId, gebindeVorhanden: vorhanden !== undefined };
}

/** Löscht Ware, Gebinde und Warengruppe (best effort, in dieser Reihenfolge; Reste werden archiviert). */
export async function raeumeWareAuf(a: Api, ware: E2eWare | undefined): Promise<void> {
  if (!ware) return;
  const w = await a.loesche(`/api/waren/${ware.id}`);
  if (!w.ok())
    await a.put(`/api/waren/${ware.id}/archiv`, { archiviert: true }).catch(() => undefined);
  if (!ware.gebindeVorhanden) {
    const g = await a.loesche(`/api/gebinde/${ware.gebindeId}`);
    if (!g.ok())
      await a
        .put(`/api/gebinde/${ware.gebindeId}/archiv`, { archiviert: true })
        .catch(() => undefined);
  }
  const wg = await a.loesche(`/api/warengruppen/${ware.warengruppeId}`);
  if (!wg.ok())
    await a
      .put(`/api/warengruppen/${ware.warengruppeId}/archiv`, { archiviert: true })
      .catch(() => undefined);
}

/** Wartet, bis die Meldung „Die Einstellungen sind gespeichert.“ sichtbar ist. */
export async function erwarteGespeichert(page: Page): Promise<void> {
  await expect(page.getByText('Die Einstellungen sind gespeichert.').first()).toBeVisible();
}
