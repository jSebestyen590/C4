import { describe, expect, it } from 'vitest';
import { createFakeProtokollArchivStore } from './protokollArchiv.fake';
import {
  ProtokollArchivExistiert,
  pdfInlineDisposition,
  protokollArchivSchluessel,
} from './protokollArchiv';

const eintrag = (sha256: string, datum = '2008-03-12') => ({
  sha256,
  datum,
  art: 'sitzung' as const,
  titel: `Sitzung ${datum}`,
  dateiname: 'Protokoll.pdf',
  s3Key: protokollArchivSchluessel(sha256),
  groesse: 1000,
});

describe('ProtokollArchivStore (Fake)', () => {
  it('legt Einträge mit Seiten an und sortiert neueste zuerst', async () => {
    const store = createFakeProtokollArchivStore();
    const alt = await store.anlegen(eintrag('a', '2005-01-01'), ['S1', 'S2']);
    const neu = await store.anlegen(eintrag('b', '2010-01-01'), ['T1']);
    expect(alt.seiten).toBe(2);
    expect((await store.alle()).map((e) => e.id)).toEqual([neu.id, alt.id]);
    expect((await store.seitenAlle()).map((s) => s.text).sort()).toEqual(['S1', 'S2', 'T1']);
    expect(await store.seitenHolen([{ archivId: alt.id, seite: 2 }])).toEqual([
      { archivId: alt.id, seite: 2, text: 'S2', ueberschriften: null },
    ]);
  });

  it('speichert Überschriften je Seite und liefert sie bis zur gewünschten Seite', async () => {
    const store = createFakeProtokollArchivStore();
    const u = { text: 'Vergangenes', ebene: 1 as const, offset: 0 };
    const a = await store.anlegen(eintrag('a', '2005-01-01'), ['S1', 'S2', 'S3'], [[u], [], [u]]);
    expect(await store.ueberschriftenHolen([{ archivId: a.id, bisSeite: 2 }])).toEqual([
      { archivId: a.id, seite: 1, ueberschriften: [u] },
    ]);
    expect(await store.ueberschriftenHolen([])).toEqual([]);
  });

  it('lehnt dieselbe SHA-256 zweimal ab', async () => {
    const store = createFakeProtokollArchivStore();
    await store.anlegen(eintrag('a'), ['x']);
    await expect(store.anlegen(eintrag('a'), ['y'])).rejects.toBeInstanceOf(
      ProtokollArchivExistiert,
    );
  });

  it('ändert Datum, Art und Titel und löscht samt Seiten', async () => {
    const store = createFakeProtokollArchivStore();
    const e = await store.anlegen(eintrag('a'), ['x']);
    const neu = await store.aendern(
      e.id,
      { datum: '2009-02-02', art: 'mitgliederversammlung', titel: 'MV' },
      'sub1',
    );
    expect(neu).toMatchObject({
      datum: '2009-02-02',
      art: 'mitgliederversammlung',
      geaendertVon: 'sub1',
    });
    expect(
      await store.aendern('fehlt', { datum: '2009-02-02', art: 'sitzung', titel: 'x' }, 's'),
    ).toBeUndefined();
    expect((await store.loeschen(e.id))?.s3Key).toBe(e.s3Key);
    expect(await store.holen(e.id)).toBeUndefined();
    expect(await store.seitenAlle()).toEqual([]);
    expect(await store.loeschen(e.id)).toBeUndefined();
  });
});

describe('pdfInlineDisposition', () => {
  it('kodiert Umlaute und Sonderzeichen des Dateinamens', () => {
    expect(pdfInlineDisposition("Protokoll Mü (1)'.pdf")).toBe(
      "inline; filename*=UTF-8''Protokoll%20M%C3%BC%20%281%29%27.pdf",
    );
  });
});
