import { createCognitoUserAdmin } from '../../src/admin';
import { createBuchStore } from '../../src/buch';
import { loadConfig } from '../../src/config';
import { createDb, createPool, type Db } from '../../src/db/client';
import { mitglieder } from '../../src/db/schema';
import { createFinanzenStore } from '../../src/finanzen';
import { createWarenStore } from '../../src/waren';
import type { ImportStores } from './importieren';
import type { AppDaten } from './typen';

export interface Verbindung {
  stores: ImportStores;
  db: Db;
  konten: () => ReturnType<ReturnType<typeof createCognitoUserAdmin>['konten']>;
  schliessen: () => Promise<void>;
}

/** Opens the pool of the already loaded environment (`umgebungLaden` ran before). */
export function verbinden(): Verbindung {
  const config = loadConfig();
  const pool = createPool(config);
  const db = createDb(pool);
  const admin = createCognitoUserAdmin(config.userPoolId, config.region);
  return {
    db,
    stores: {
      waren: createWarenStore(db),
      finanzen: createFinanzenStore(db),
      buch: createBuchStore(db),
    },
    konten: () => admin.konten(),
    schliessen: () => pool.end(),
  };
}

/** Reads everything the target environment already holds that the proposal and the checks need. */
export async function appDatenLaden(v: Verbindung): Promise<AppDaten> {
  const [steller, empfaenger, gruppen, gebinde, waren, konten, seiten, cognito, profile] =
    await Promise.all([
      v.stores.finanzen.rechnungssteller(true),
      v.stores.finanzen.rechnungsempfaenger(true),
      v.stores.waren.warengruppen(true),
      v.stores.waren.gebinde(true),
      v.stores.waren.waren(true),
      v.stores.finanzen.konten(false),
      v.stores.buch.seiten(false),
      v.konten(),
      v.db.select().from(mitglieder),
    ]);
  return {
    rechnungssteller: steller.map((r) => ({ id: r.id, name: r.name })),
    empfaenger: empfaenger.map((r) => ({ id: r.id, name: r.name })),
    warengruppen: gruppen.map((g) => ({ id: g.id, name: g.name })),
    gebinde: gebinde.map((g) => ({
      id: g.id,
      menge: g.menge,
      einheit: g.einheit,
      verpackungseinheit: g.verpackungseinheit,
      pfandCent: g.pfandCent,
      unterGebindeId: g.unterGebindeId,
      unterAnzahl: g.unterAnzahl,
    })),
    waren: waren.map((w) => ({ id: w.id, name: w.name })),
    aufwandKonten: konten
      .filter((k) => k.art === 'aufwand')
      .map((k) => ({ id: k.id, name: k.name })),
    seiten: seiten.map(({ seite }) => ({
      id: seite.id,
      nummer: seite.nummer,
      mitgliedSub: seite.mitgliedSub,
      externName: seite.externName,
    })),
    konten: [...cognito.values()].map((k) => ({
      sub: k.sub,
      username: k.username ?? null,
      email: k.email ?? null,
    })),
    mitglieder: profile.map((m) => ({ sub: m.sub, vorname: m.vorname, nachname: m.nachname })),
  };
}
