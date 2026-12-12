import { randomUUID } from 'node:crypto';
import type { Gebinde } from '@c4/shared';
import { createFakeBuchStore } from '../../src/buch.fake';
import { createFakeFinanzenStore } from '../../src/finanzen.fake';
import type { ImportStores, ImportWaren } from './importieren';
import type { AccessDaten, AppDaten } from './typen';

export const leereAppDaten = (): AppDaten => ({
  rechnungssteller: [],
  empfaenger: [],
  warengruppen: [],
  gebinde: [],
  waren: [],
  aufwandKonten: [],
  seiten: [],
  konten: [],
  mitglieder: [],
});

export const leereAccessDaten = (): AccessDaten => ({
  rechnungssteller: [],
  belege: [],
  empfaenger: [],
  rechnungen: [],
  warengruppen: [],
  gebinde: [],
  artikel: [],
  belegPosten: [],
  rePosten: [],
  mitglieder: [],
  buch: [],
  abrechnungen: [],
});

/** Minimal map-backed Waren store for the import tests (only the methods the import uses). */
export function createTestWarenStore() {
  const gruppen = new Map<string, { id: string; name: string; kategorieId: string | null }>();
  const gebinde = new Map<string, Gebinde & { archiviert: boolean }>();
  const waren = new Map<string, { id: string; name: string }>();
  const store = {
    async warengruppen() {
      return [...gruppen.values()].map((g) => ({ ...g, parentId: null, archiviert: false }));
    },
    async warengruppeAnlegen(daten: { name: string }) {
      const id = randomUUID();
      gruppen.set(id, { id, name: daten.name, kategorieId: null });
      return id;
    },
    async gebinde() {
      return [...gebinde.values()];
    },
    async gebindeAnlegen(daten: Omit<Gebinde, 'id'>) {
      const id = randomUUID();
      gebinde.set(id, { ...daten, id, archiviert: false });
      return id;
    },
    async waren() {
      return [...waren.values()];
    },
    async wareAnlegen(daten: { name: string }) {
      const id = randomUUID();
      waren.set(id, { id, name: daten.name });
      return id;
    },
  };
  return { store: store as unknown as ImportWaren, gruppen, gebinde, waren };
}

/** Real fakes for Finanzen and Buch; the Warengruppe Kategorie lives in the test Waren store. */
export function createTestStores() {
  const waren = createTestWarenStore();
  const finanzen = createFakeFinanzenStore().store;
  const buch = createFakeBuchStore();
  const stores: ImportStores = {
    waren: waren.store,
    finanzen: {
      ...finanzen,
      async warengruppenKategorien() {
        return [...waren.gruppen.values()].map((g) => ({
          ...g,
          parentId: null,
          archiviert: false,
          wirksamKategorieId: g.kategorieId,
        }));
      },
      async warengruppeKategorieSetzen(id: string, kategorieId: string | null) {
        const g = waren.gruppen.get(id);
        if (!g) return false;
        g.kategorieId = kategorieId;
        return true;
      },
    },
    buch: buch.store,
  };
  return { stores, waren, finanzen, buch };
}
