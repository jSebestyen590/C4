import {
  formatEuro,
  gebindeDoppelt,
  gebindeErgaenzen,
  type MhdArt,
  type SteuersatzArt,
} from '@c4/shared';
import { ANFANGSSALDO_VORHANDEN, SEITE_ARCHIVIERT, type BuchStore } from '../../src/buch';
import type { FinanzenStore } from '../../src/finanzen';
import type { WarenStore } from '../../src/waren';
import type { Datensatz } from './csv';
import { norm } from './mapping';
import { gebindeDatenAus, kategorieFinden } from './pruefen';
import { BEREICHE, entscheidungLesen, type Bereich, type CsvDaten, type Zuordnung } from './typen';

export type ImportWaren = Pick<
  WarenStore,
  'warengruppen' | 'warengruppeAnlegen' | 'gebinde' | 'gebindeAnlegen' | 'waren' | 'wareAnlegen'
>;
export type ImportFinanzen = Pick<
  FinanzenStore,
  | 'konten'
  | 'rechnungssteller'
  | 'rechnungsstellerAnlegen'
  | 'rechnungsempfaenger'
  | 'rechnungsempfaengerAnlegen'
  | 'warengruppenKategorien'
  | 'warengruppeKategorieSetzen'
  | 'artikelAnlegen'
>;
export type ImportBuch = Pick<BuchStore, 'seiten' | 'seite' | 'seiteAnlegen' | 'uebertragAnlegen'>;

export interface ImportStores {
  waren: ImportWaren;
  finanzen: ImportFinanzen;
  buch: ImportBuch;
}

export interface BereichErgebnis {
  angelegt: number;
  vorhanden: number;
}
export interface ImportErgebnis {
  bereiche: Record<Bereich, BereichErgebnis>;
  fehler: string[];
}

const fehlerText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Lauf 1: creates what the CSVs release, in dependency order, only through the store functions.
 * Idempotent: the mapping `zuordnung` is consulted first, then a name/duplicate match in the app.
 * `speichern` is called after every creation (persist the mapping immediately).
 */
export async function importiereLauf1(opts: {
  csv: CsvDaten;
  stores: ImportStores;
  von: string;
  zuordnung: Zuordnung;
  speichern: (z: Zuordnung) => Promise<void> | void;
}): Promise<ImportErgebnis> {
  const { csv, stores, von, zuordnung, speichern } = opts;
  const ergebnis: ImportErgebnis = {
    bereiche: Object.fromEntries(BEREICHE.map((b) => [b, { angelegt: 0, vorhanden: 0 }])) as Record<
      Bereich,
      BereichErgebnis
    >,
    fehler: [],
  };
  const karte = (b: Bereich): Record<string, string> => (zuordnung[b] ??= {});
  const merken = async (b: Bereich, accessId: string, appId: string) => {
    karte(b)[accessId] = appId;
    await speichern(zuordnung);
  };
  const melde = (b: Bereich, z: Datensatz, e: unknown) =>
    ergebnis.fehler.push(`${b}.csv, access_id ${z.access_id}: ${fehlerText(e)}`);

  /** Rows released for this area; `zusammen` rows only get mapped. Returns the rows still to create. */
  const offene = async (b: Bereich): Promise<Datensatz[]> => {
    const liste: Datensatz[] = [];
    for (const z of csv[b]) {
      const e = entscheidungLesen(z.entscheidung);
      if (!e || e.art === 'nicht') continue;
      if (e.art === 'zusammen') {
        if (karte(b)[z.access_id!] !== e.ziel) await merken(b, z.access_id!, e.ziel);
        ergebnis.bereiche[b].vorhanden++;
        continue;
      }
      if (karte(b)[z.access_id!]) {
        ergebnis.bereiche[b].vorhanden++;
        continue;
      }
      liste.push(z);
    }
    return liste;
  };

  // Rechnungssteller
  {
    const schon = new Map(
      (await stores.finanzen.rechnungssteller(true)).map((r) => [norm(r.name), r.id]),
    );
    for (const z of await offene('rechnungssteller')) {
      try {
        const treffer = schon.get(norm(z.name!));
        if (treffer) {
          await merken('rechnungssteller', z.access_id!, treffer);
          ergebnis.bereiche.rechnungssteller.vorhanden++;
          continue;
        }
        const id = await stores.finanzen.rechnungsstellerAnlegen({
          name: z.name!.trim(),
          ustId: null,
          steuernummer: null,
        });
        schon.set(norm(z.name!), id);
        await merken('rechnungssteller', z.access_id!, id);
        ergebnis.bereiche.rechnungssteller.angelegt++;
      } catch (e) {
        melde('rechnungssteller', z, e);
      }
    }
  }

  // Empfänger
  {
    const schon = new Map(
      (await stores.finanzen.rechnungsempfaenger(true)).map((r) => [norm(r.name), r.id]),
    );
    for (const z of await offene('rechnungsempfaenger')) {
      try {
        const treffer = schon.get(norm(z.name!));
        if (treffer) {
          await merken('rechnungsempfaenger', z.access_id!, treffer);
          ergebnis.bereiche.rechnungsempfaenger.vorhanden++;
          continue;
        }
        const id = await stores.finanzen.rechnungsempfaengerAnlegen({
          name: z.name!.trim(),
          strasse: z.strasse!.trim(),
          plz: z.plz!.trim(),
          ort: z.ort!.trim(),
          land: z.land?.trim() || 'DE',
          email: z.email?.trim() || null,
          ustId: z.ust_id?.trim() || null,
          kaeuferreferenz: z.kaeuferreferenz?.trim() || null,
        });
        schon.set(norm(z.name!), id);
        await merken('rechnungsempfaenger', z.access_id!, id);
        ergebnis.bereiche.rechnungsempfaenger.angelegt++;
      } catch (e) {
        melde('rechnungsempfaenger', z, e);
      }
    }
  }

  // Warengruppen (+ Kategorie)
  {
    const gruppen = await stores.waren.warengruppen(true);
    const schon = new Map(gruppen.map((g) => [norm(g.name), g.id]));
    const aufwand = (await stores.finanzen.konten(false)).filter((k) => k.art === 'aufwand');
    const kategorieVon = new Map(
      (await stores.finanzen.warengruppenKategorien()).map((g) => [g.id, g.kategorieId]),
    );
    for (const z of await offene('warengruppen')) {
      try {
        let id = schon.get(norm(z.name!));
        if (id) ergebnis.bereiche.warengruppen.vorhanden++;
        else {
          id = await stores.waren.warengruppeAnlegen({ name: z.name!.trim(), parentId: null });
          schon.set(norm(z.name!), id);
          ergebnis.bereiche.warengruppen.angelegt++;
        }
        await merken('warengruppen', z.access_id!, id);
        const k = (z.kategorie ?? '').trim();
        if (k !== '' && !kategorieVon.get(id)) {
          const konto = kategorieFinden(k, aufwand);
          if (!konto) throw new Error(`Kategorie „${k}“ gibt es nicht`);
          await stores.finanzen.warengruppeKategorieSetzen(id, konto.id);
        }
      } catch (e) {
        melde('warengruppen', z, e);
      }
    }
  }

  // Gebinde, Untergebinde first
  {
    const alle = [...(await stores.waren.gebinde(true))];
    const zeilen = (await offene('gebinde')).sort(
      (a, b) =>
        Number((a.unter_access_id ?? '').trim() !== '') -
        Number((b.unter_access_id ?? '').trim() !== ''),
    );
    for (const z of zeilen) {
      try {
        const { daten, fehler } = gebindeDatenAus(z);
        if (fehler.length) throw new Error(fehler.join(', '));
        const unter = (z.unter_access_id ?? '').trim();
        if (unter !== '') {
          const unterId = karte('gebinde')[unter];
          if (!unterId) throw new Error(`Untergebinde ${unter} wurde nicht angelegt`);
          daten.unterGebindeId = unterId;
        }
        const doppelt = gebindeDoppelt(daten, alle);
        if (doppelt) {
          await merken('gebinde', z.access_id!, doppelt.id);
          ergebnis.bereiche.gebinde.vorhanden++;
          continue;
        }
        const id = await stores.waren.gebindeAnlegen(daten);
        alle.push({ ...daten, id, archiviert: false });
        await merken('gebinde', z.access_id!, id);
        ergebnis.bereiche.gebinde.angelegt++;
      } catch (e) {
        melde('gebinde', z, e);
      }
    }
  }

  // Artikel: Ware (+ Standard-Gebinde), then fin_artikel
  {
    const waren = await stores.waren.waren(true);
    const nachName = new Map(waren.map((w) => [norm(w.name), w]));
    const nachId = new Map(waren.map((w) => [w.id, w]));
    const gebindeAlle = await stores.waren.gebinde(true);
    // `zusammen` rows only need the fin_artikel of the target Ware.
    for (const z of csv.artikel) {
      const e = entscheidungLesen(z.entscheidung);
      if (e?.art !== 'zusammen') continue;
      try {
        const ware = nachId.get(e.ziel);
        if (!ware) throw new Error(`Ware ${e.ziel} gibt es nicht`);
        await stores.finanzen.artikelAnlegen(
          { name: ware.name, steuersatzArt: z.steuersatz_art as SteuersatzArt },
          von,
        );
      } catch (err) {
        melde('artikel', z, err);
      }
    }
    for (const z of await offene('artikel')) {
      try {
        const wgId = karte('warengruppen')[(z.warengruppe_access_id ?? '').trim()];
        const gbId = karte('gebinde')[(z.gebinde_access_id ?? '').trim()];
        if (!wgId) throw new Error(`Warengruppe ${z.warengruppe_access_id} wurde nicht angelegt`);
        if (!gbId) throw new Error(`Gebinde ${z.gebinde_access_id} wurde nicht angelegt`);
        let ware = nachName.get(norm(z.name!));
        let wareNeu = false;
        if (!ware) {
          const id = await stores.waren.wareAnlegen({
            name: z.name!.trim(),
            warengruppeId: wgId,
            mhdArt: z.mhd_art as MhdArt,
            gebindeIds: gebindeErgaenzen([gbId], gebindeAlle),
            aliase: [],
            standardGebindeId: gbId,
          });
          ware = { id, name: z.name!.trim() } as (typeof waren)[number];
          nachName.set(norm(z.name!), ware);
          wareNeu = true;
        }
        const a = await stores.finanzen.artikelAnlegen(
          { name: ware.name, steuersatzArt: z.steuersatz_art as SteuersatzArt },
          von,
        );
        await merken('artikel', z.access_id!, ware.id);
        if (wareNeu || a.neu) ergebnis.bereiche.artikel.angelegt++;
        else ergebnis.bereiche.artikel.vorhanden++;
      } catch (e) {
        melde('artikel', z, e);
      }
    }
  }

  // Buchseiten
  {
    const seiten = (await stores.buch.seiten(false)).map((s) => s.seite);
    for (const z of await offene('buch')) {
      try {
        const nummer = Number(z.nummer);
        const sub = (z.mitglied_sub ?? '').trim() || null;
        const extern = sub ? null : (z.extern_name ?? '').trim() || null;
        const treffer = seiten.find(
          (s) =>
            s.nummer === nummer &&
            (sub
              ? s.mitgliedSub === sub
              : s.mitgliedSub === null && norm(s.externName ?? '') === norm(extern ?? '')),
        );
        if (treffer) {
          await merken('buch', z.access_id!, treffer.id);
          ergebnis.bereiche.buch.vorhanden++;
          continue;
        }
        const id = await stores.buch.seiteAnlegen(
          { nummer, mitgliedSub: sub, externName: extern },
          von,
        );
        seiten.push({
          id,
          nummer,
          mitgliedSub: sub,
          externName: extern,
        } as (typeof seiten)[number]);
        await merken('buch', z.access_id!, id);
        ergebnis.bereiche.buch.angelegt++;
      } catch (e) {
        melde('buch', z, e);
      }
    }
  }

  return ergebnis;
}

export const UEBERTRAG_TEXT = 'Übertrag aus Access (Stand 31.12.2026)';

/**
 * Lauf 2: one Übertrag per released Saldenliste row; idempotent via the key. A page that already has
 * an Anfangssaldo (entered in the app) or is archived is skipped and listed with both balances.
 */
export async function importiereLauf2(opts: {
  zeilen: Datensatz[];
  buch: Pick<BuchStore, 'uebertragAnlegen' | 'seite'>;
  von: string;
}): Promise<{ angelegt: number; vorhanden: number; uebersprungen: string[]; fehler: string[] }> {
  const r = { angelegt: 0, vorhanden: 0, uebersprungen: [] as string[], fehler: [] as string[] };
  for (const z of opts.zeilen) {
    if (entscheidungLesen(z.entscheidung)?.art !== 'uebernehmen') continue;
    try {
      const { neu } = await opts.buch.uebertragAnlegen(
        {
          seiteId: z.seite_id!.trim(),
          betragCent: Number(z.saldo_cent),
          text: UEBERTRAG_TEXT,
          idempotenzSchluessel: `uebernahme-buch-${z.nummer}`,
        },
        opts.von,
      );
      if (neu) r.angelegt++;
      else r.vorhanden++;
    } catch (e) {
      const grund = fehlerText(e);
      if (grund === ANFANGSSALDO_VORHANDEN || grund === SEITE_ARCHIVIERT) {
        const seite = await opts.buch.seite(z.seite_id!.trim());
        const app = seite ? formatEuro(seite.saldoCent) : 'unbekannt';
        const art = grund === SEITE_ARCHIVIERT ? 'archiviert' : 'hat schon einen Anfangssaldo';
        r.uebersprungen.push(
          `Seite ${z.nummer} ${art}: Saldo in der App ${app}, aus Access ${formatEuro(Number(z.saldo_cent))}`,
        );
      } else {
        r.fehler.push(`saldenliste.csv, nummer ${z.nummer}: ${grund}`);
      }
    }
  }
  return r;
}
