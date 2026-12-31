import { describe, expect, it } from 'vitest';
import { beispielCsv } from './beispiel';
import { importiereLauf1, importiereLauf2 } from './importieren';
import { createTestStores } from './testdaten';
import type { Zuordnung } from './typen';

async function lauf(t: ReturnType<typeof createTestStores>, zuordnung: Zuordnung) {
  let gespeichert = 0;
  const r = await importiereLauf1({
    csv: beispielCsv(),
    stores: t.stores,
    von: 'sub-admin',
    zuordnung,
    speichern: () => void gespeichert++,
  });
  return { r, gespeichert };
}

describe('importiereLauf1', () => {
  it('legt alles an und füllt die Zuordnung', async () => {
    const t = createTestStores();
    const zuordnung: Zuordnung = {};
    const { r, gespeichert } = await lauf(t, zuordnung);
    expect(r.fehler).toEqual([]);
    expect(Object.values(r.bereiche).map((b) => b.angelegt)).toEqual([1, 1, 1, 2, 1, 2]);
    expect(gespeichert).toBeGreaterThanOrEqual(8);
    expect(t.waren.gebinde.size).toBe(2);
    const ober = [...t.waren.gebinde.values()].find((g) => g.unterAnzahl === 20)!;
    expect(ober.unterGebindeId).toBe(zuordnung.gebinde!['1']);
    expect(t.waren.gruppen.get(zuordnung.warengruppen!['1']!)!.kategorieId).toBeTruthy();
    expect(await t.stores.buch.seiten(false)).toHaveLength(2);
  });

  it('legt beim zweiten Lauf nichts doppelt an', async () => {
    const t = createTestStores();
    const zuordnung: Zuordnung = {};
    await lauf(t, zuordnung);
    const { r } = await lauf(t, zuordnung);
    expect(r.fehler).toEqual([]);
    expect(Object.values(r.bereiche).map((b) => b.angelegt)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(t.waren.waren.size).toBe(1);
    expect(t.waren.gruppen.size).toBe(1);
    expect(t.waren.gebinde.size).toBe(2);
    expect(await t.stores.buch.seiten(false)).toHaveLength(2);
    expect(await t.stores.finanzen.rechnungssteller(true)).toHaveLength(1);
    expect(await t.stores.finanzen.rechnungsempfaenger(true)).toHaveLength(1);
  });

  it('erkennt Vorhandenes auch nach verlorener zuordnung.json', async () => {
    const t = createTestStores();
    await lauf(t, {});
    const { r } = await lauf(t, {});
    expect(r.fehler).toEqual([]);
    expect(Object.values(r.bereiche).map((b) => b.angelegt)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(t.waren.waren.size).toBe(1);
    expect(t.waren.gebinde.size).toBe(2);
    expect(await t.stores.buch.seiten(false)).toHaveLength(2);
  });

  it('führt zusammen: nur Zuordnung, bei Ware nur der fin_artikel', async () => {
    const t = createTestStores();
    const wareId = await t.stores.waren.wareAnlegen({ name: 'Vorhandene Ware' } as never);
    const csv = beispielCsv();
    csv.artikel[0]!.entscheidung = `zusammen:${wareId}`;
    csv.buch = [];
    const zuordnung: Zuordnung = {};
    const r = await importiereLauf1({
      csv,
      stores: t.stores,
      von: 'x',
      zuordnung,
      speichern: () => {},
    });
    expect(r.fehler).toEqual([]);
    expect(zuordnung.artikel!['1']).toBe(wareId);
    expect(t.waren.waren.size).toBe(1);
    const artikel = await t.finanzen.artikel();
    expect(artikel.map((a) => a.name)).toEqual(['Vorhandene Ware']);
  });

  it('meldet einen Konflikt als Fehler und macht weiter', async () => {
    const t = createTestStores();
    await t.stores.buch.seiteAnlegen({ nummer: 7, mitgliedSub: null, externName: 'Anderer' }, 'x');
    const { r } = await lauf(t, {});
    expect(r.fehler).toHaveLength(1);
    expect(r.fehler[0]).toContain('buch.csv, access_id 7');
    expect(r.bereiche.buch.angelegt).toBe(1);
  });
});

describe('importiereLauf2', () => {
  it('legt je Seite genau einen Übertrag an', async () => {
    const t = createTestStores();
    const seiteId = await t.stores.buch.seiteAnlegen(
      { nummer: 7, mitgliedSub: null, externName: 'Gast' },
      'x',
    );
    const zeilen = [
      { nummer: '7', seite_id: seiteId, saldo_cent: '-550', entscheidung: 'uebernehmen' },
      { nummer: '8', seite_id: 'egal', saldo_cent: '10', entscheidung: 'nicht' },
    ];
    const erster = await importiereLauf2({ zeilen, buch: t.stores.buch, von: 'x' });
    const zweiter = await importiereLauf2({ zeilen, buch: t.stores.buch, von: 'x' });
    expect(erster).toMatchObject({ angelegt: 1, vorhanden: 0, uebersprungen: [], fehler: [] });
    expect(zweiter).toMatchObject({ angelegt: 0, vorhanden: 1, fehler: [] });
    expect(t.buch.eintraege).toHaveLength(1);
    expect(t.buch.eintraege[0]).toMatchObject({ betragCent: -550, art: 'uebertrag' });
  });

  it('überspringt Seiten mit Anfangssaldo und archivierte Seiten und nennt beide Salden', async () => {
    const t = createTestStores();
    const mitSaldo = await t.stores.buch.seiteAnlegen(
      { nummer: 1, mitgliedSub: null, externName: 'Hand', anfangssaldoCent: -300 },
      'x',
    );
    const archiviert = await t.stores.buch.seiteAnlegen(
      { nummer: 2, mitgliedSub: null, externName: 'Alt' },
      'x',
    );
    await t.buch.store.seiteArchivieren(archiviert, 'x');
    const zeilen = [
      { nummer: '1', seite_id: mitSaldo, saldo_cent: '-550', entscheidung: 'uebernehmen' },
      { nummer: '2', seite_id: archiviert, saldo_cent: '120', entscheidung: 'uebernehmen' },
    ];
    const r = await importiereLauf2({ zeilen, buch: t.stores.buch, von: 'x' });
    expect(r).toMatchObject({ angelegt: 0, vorhanden: 0, fehler: [] });
    expect(r.uebersprungen).toHaveLength(2);
    expect(r.uebersprungen[0]).toMatch(
      /Seite 1 hat schon einen Anfangssaldo: Saldo in der App -3,00\s€, aus Access -5,50\s€/,
    );
    expect(r.uebersprungen[1]).toContain('Seite 2 archiviert');
    expect(t.buch.eintraege).toHaveLength(1);
  });
});
