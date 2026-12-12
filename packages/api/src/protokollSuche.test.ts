import { describe, expect, it, vi } from 'vitest';
import {
  bausteinErzeugen,
  bausteinLeer,
  protokollKopfLeer,
  type ProtokollDokument,
} from '@c4/shared';
import { createFakeProtokollArchivStore } from './protokollArchiv.fake';
import type { EventKurz } from './kalender';
import type { Ueberschrift } from './pdfGliederung';
import type { ProtokollDaten } from './protokolle';
import {
  SUCHINDEX_OPTIONEN_VERSION,
  anfrageZerlegen,
  createFakeSuchindexDatei,
  createProtokollSuche,
  indexBauen,
  SUCHE_MAX_TEILWORT_TERME,
  teilwortTerme,
} from './protokollSuche';

const absatz = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const dokument = (gegenwaertiges: string[], vergangenes: string[] = []): ProtokollDokument =>
  ({
    type: 'doc',
    content: [
      { type: 'abschnitt', attrs: { art: 'vergangenes' }, content: vergangenes.map(absatz) },
      { type: 'abschnitt', attrs: { art: 'gegenwaertiges' }, content: gegenwaertiges.map(absatz) },
      { type: 'abschnitt', attrs: { art: 'zukuenftiges' }, content: [] },
      { type: 'abschnitt', attrs: { art: 'sonstiges' }, content: [] },
    ],
  }) as unknown as ProtokollDokument;

const protokoll = (
  id: string,
  eventId: string,
  doc: ProtokollDokument,
  status: 'entwurf' | 'abgeschlossen' = 'abgeschlossen',
): ProtokollDaten => ({
  id,
  eventId,
  fassung: 'normal',
  offiziellVon: null,
  inhalt: JSON.stringify(doc),
  kopf: JSON.stringify({ ...protokollKopfLeer(), gaeste: ['Gerda Gast'] }),
  status,
  version: 1,
  erstelltVon: null,
  erstelltAm: new Date('2024-05-01T10:00:00Z'),
  geaendertVon: null,
  geaendertAm: new Date('2024-05-01T10:00:00Z'),
  sperreSub: null,
  sperreTab: null,
  sperreBis: null,
});

const event = (id: string, beginn: string, titel = 'Sitzung'): EventKurz => ({
  id,
  titel,
  beginn,
  ende: beginn,
  abgesagt: false,
  kategorie: null,
  protokoll: true,
  protokollArt: 'sitzung',
});

function aufbau() {
  const rows = new Map<string, ProtokollDaten>();
  const events = new Map<string, EventKurz>();
  const archiv = createFakeProtokollArchivStore();
  const indexDatei = createFakeSuchindexDatei();
  let uhr = new Date('2026-01-01T00:00:00Z').getTime();
  const suche = createProtokollSuche({
    protokolle: {
      alle: async () => [...rows.values()],
      holen: async (id) => rows.get(id),
    },
    archiv,
    kalender: {
      eventsKurz: async (ids) => ids.flatMap((id) => (events.has(id) ? [events.get(id)!] : [])),
    },
    namen: async () => ({}),
    indexDatei,
    jetzt: () => new Date((uhr += 1000)),
  });
  const neu = (p: ProtokollDaten, beginn = '2024-05-02T17:00:00Z', titel = 'Sitzung') => {
    rows.set(p.id, p);
    events.set(p.eventId, event(p.eventId, beginn, titel));
  };
  const archivAnlegen = (
    datum: string,
    seiten: string[],
    extra: {
      titel?: string;
      art?: 'sitzung' | 'mitgliederversammlung';
      sha?: string;
      ueberschriften?: Ueberschrift[][];
    } = {},
  ) =>
    archiv.anlegen(
      {
        sha256: extra.sha ?? `sha-${datum}`,
        datum,
        art: extra.art ?? 'sitzung',
        titel: extra.titel ?? `Sitzung ${datum}`,
        dateiname: `${datum}.pdf`,
        s3Key: `protokollarchiv/sha-${datum}.pdf`,
        groesse: 1,
      },
      seiten,
      extra.ueberschriften,
    );
  let bau = new Date('2030-01-01T00:00:00Z').getTime();
  /** Rebuilds the stored index (every call later than the previous one). */
  const neuBauen = () => suche.neuAufbauen(new Date((bau += 1000)));
  return { suche, rows, events, archiv, indexDatei, neu, archivAnlegen, neuBauen };
}

const q = (s: string, extra: Record<string, unknown> = {}) => ({
  q: s,
  quelle: 'alle' as const,
  sortierung: 'neu' as const,
  ab: 0,
  ...extra,
});

/** The hits of a search (without the total). */
const liste = async (t: { suche: ReturnType<typeof aufbau>['suche'] }, a: ReturnType<typeof q>) =>
  (await t.suche.suchen(a)).treffer;

describe('anfrageZerlegen', () => {
  it('splits words and quoted phrases', () => {
    expect(anfrageZerlegen('Kasse "neue Regel" Bier')).toEqual({
      woerter: ['Kasse', 'Bier'],
      phrasen: ['neue Regel'],
    });
  });
});

describe('Teilwortsuche (*teil)', () => {
  it('zerlegt Begriffe mit Sternchen, auch in Phrasen', () => {
    expect(anfrageZerlegen('*rad "test *uche"')).toEqual({
      woerter: ['*rad'],
      phrasen: ['test *uche'],
    });
  });

  it('expandiert nur Terme ab 3 Zeichen und begrenzt ihre Zahl', () => {
    const vokabular = ['conrad', 'fahrrad', 'gerade', 'rad', 'radio', 'tisch'];
    expect(teilwortTerme(vokabular, 'rad').sort()).toEqual(
      ['conrad', 'fahrrad', 'gerade', 'rad', 'radio'].sort(),
    );
    const gross = Array.from({ length: 200_000 }, (_, i) => `wort${i}rad`);
    const t0 = performance.now();
    const terme = teilwortTerme(gross, 'rad');
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(terme).toHaveLength(SUCHE_MAX_TEILWORT_TERME);
  });

  it('findet Wortteile nur mit Sternchen', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Das Fahrrad ist kaputt.'])));
    t.neu(protokoll('p2', 'e2', dokument(['Conrad kommt.'])), '2024-06-02T17:00:00Z');
    t.neu(protokoll('p3', 'e3', dokument(['Kein Treffer hier.'])), '2024-07-02T17:00:00Z');
    expect((await liste(t, q('rad'))).map((x) => x.id)).toEqual([]);
    expect((await liste(t, q('*rad'))).map((x) => x.id).sort()).toEqual(['p1', 'p2']);
    const [treffer] = await liste(t, q('*fahrr'));
    const f = treffer!.fundstellen[0]!;
    expect(f.ausschnitt.slice(...f.markierungen[0]!)).toBe('Fahrr');
    // Teil unter der Mindestlänge: wie ein normales Wort (Wortanfang).
    expect(await liste(t, q('*ra'))).toEqual([]);
  });

  it('sucht die Terme eines *teil exakt, ohne Tippfehler und Präfix', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Wir haben gerödelt und gerne gerodelt.'])));
    t.neu(
      protokoll('p2', 'e2', dokument(['Rodeln am Sonntag, Rod und Radio.'])),
      '2024-06-02T17:00:00Z',
    );
    expect((await liste(t, q('*rad'))).map((x) => x.id)).toEqual(['p2']);
    const [treffer] = await liste(t, q('*rad'));
    const f = treffer!.fundstellen[0]!;
    expect(f.markierungen.map(([a, b]) => f.ausschnitt.slice(a, b))).toEqual(['Rad']);
  });

  it('kombiniert mit weiteren Begriffen per UND und gilt in Phrasen', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Wir backen einen Test Kuchen heute.'])));
    t.neu(protokoll('p2', 'e2', dokument(['Der Kuchen ist ein Test.'])), '2024-06-02T17:00:00Z');
    expect((await liste(t, q('test *uche'))).map((x) => x.id).sort()).toEqual(['p1', 'p2']);
    const phrase = await liste(t, q('"test *uche"'));
    expect(phrase.map((x) => x.id)).toEqual(['p1']);
    const f = phrase[0]!.fundstellen[0]!;
    expect(f.ausschnitt.slice(...f.markierungen[0]!)).toBe('Test Kuchen');
  });
});

describe('Protokoll-Suche', () => {
  it('finds umlauts regardless of spelling, by prefix, and shows the excerpt', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Wir kaufen größere Kühlschränke für die Bar.'])));
    for (const anfrage of ['gross', 'größere', 'KUHLSCHRANK', 'kühl']) {
      const treffer = await liste(t, q(anfrage));
      expect(treffer.map((x) => x.id)).toEqual(['p1']);
    }
    const [treffer] = await liste(t, q('kühlschränke'));
    expect(treffer).toMatchObject({ quelle: 'app', titel: 'Sitzung', datum: '2024-05-02' });
    expect(treffer!.fundstellen[0]).toMatchObject({ ort: 'Gegenwärtiges' });
    const f = treffer!.fundstellen[0]!;
    const [a, b] = f.markierungen[0]!;
    expect(f.ausschnitt.slice(a, b)).toBe('Kühlschränke');
  });

  it('names the Baustein and its path of a hit, and falls back to the section for a phrase across parts', async () => {
    const t = aufbau();
    const innen = bausteinErzeugen(
      'bausteinBeschluss',
      { ...bausteinLeer('bausteinBeschluss'), antrag: 'Tresor kaufen' },
      [{ type: 'paragraph', content: [{ type: 'text', text: 'Der Tresor kostet viel.' }] }],
    );
    const aussen = bausteinErzeugen(
      'bausteinThema',
      { ...bausteinLeer('bausteinThema'), titel: 'Finanzen' },
      [
        { type: 'paragraph', content: [{ type: 'text', text: 'Anfang Kasse' }] },
        innen,
        { type: 'paragraph', content: [{ type: 'text', text: 'Rest vom Thema' }] },
      ],
    );
    const doc = {
      type: 'doc',
      content: [
        { type: 'abschnitt', attrs: { art: 'vergangenes' }, content: [] },
        { type: 'abschnitt', attrs: { art: 'gegenwaertiges' }, content: [aussen] },
        { type: 'abschnitt', attrs: { art: 'zukuenftiges' }, content: [] },
        { type: 'abschnitt', attrs: { art: 'sonstiges' }, content: [] },
      ],
    } as unknown as ProtokollDokument;
    t.neu(protokoll('p1', 'e1', doc));
    const [treffer] = await liste(t, q('tresor'));
    const mitKnoten = treffer!.fundstellen.find((f) => f.knotenId === innen.attrs.id);
    expect(mitKnoten?.pfad).toEqual(['Finanzen', 'Abstimmung: Tresor kaufen']);
    const [phrase] = await liste(t, q('"Anfang Kasse"'));
    expect(phrase!.fundstellen[0]).toMatchObject({ knotenId: aussen.attrs.id, pfad: ['Finanzen'] });
    // Across the boundary of two parts: one hit for the whole section without a Baustein.
    const [grenze] = await liste(t, q('"Kasse Tresor kaufen"'));
    expect(grenze!.fundstellen).toHaveLength(1);
    expect(grenze!.fundstellen[0]).toMatchObject({ ort: 'Gegenwärtiges' });
    expect(grenze!.fundstellen[0]!.knotenId).toBeUndefined();
    expect(grenze!.fundstellen[0]!.markierungen.length).toBeGreaterThan(0);
  });

  it('shows the name of the calendar event of a Vergangenes Event in the path', async () => {
    const t = aufbau();
    t.events.set('ev-alt', {
      ...event('ev-alt', '2024-04-01T17:00:00Z'),
      kategorie: { id: 'k1', name: 'Putzparty', farbe: '#000' },
    });
    const baustein = bausteinErzeugen(
      'bausteinVergangenesEvent',
      { ...bausteinLeer('bausteinVergangenesEvent'), eventId: 'ev-alt', name: '' },
      [{ type: 'paragraph', content: [{ type: 'text', text: 'Es gab viel Müll.' }] }],
    );
    const doc = {
      type: 'doc',
      content: [
        { type: 'abschnitt', attrs: { art: 'vergangenes' }, content: [baustein] },
        { type: 'abschnitt', attrs: { art: 'gegenwaertiges' }, content: [] },
        { type: 'abschnitt', attrs: { art: 'zukuenftiges' }, content: [] },
        { type: 'abschnitt', attrs: { art: 'sonstiges' }, content: [] },
      ],
    } as unknown as ProtokollDokument;
    t.neu(protokoll('p1', 'e1', doc));
    const [treffer] = await liste(t, q('müll'));
    const pfad = treffer!.fundstellen[0]!.pfad!;
    expect(pfad).toHaveLength(1);
    expect(pfad[0]).toContain('Putzparty');
  });

  it('tolerates typos only from five characters', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Die Kasse und der Tresor.'])));
    expect((await liste(t, q('tresar'))).length).toBe(1);
    expect((await liste(t, q('kasee'))).length).toBe(1); // 5 characters: one typo allowed
    expect((await liste(t, q('kasa'))).length).toBe(0); // 4 characters: no typo
    expect((await liste(t, q('kase'))).length).toBe(0);
  });

  it('marks a one-word phrase exactly, without typo hits', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Konrad und Conrad sind da.'])));
    const [treffer] = await liste(t, q('"Konrad"'));
    const f = treffer!.fundstellen[0]!;
    expect(f.markierungen.map(([a, b]) => f.ausschnitt.slice(a, b))).toEqual(['Konrad']);
  });

  it('requires a phrase to occur contiguously', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Die neue Regel gilt ab heute.'])));
    t.neu(
      protokoll('p2', 'e2', dokument(['Regel neue Mitglieder gibt es nicht.'])),
      '2024-06-01T17:00:00Z',
    );
    expect((await liste(t, q('neue regel'))).map((x) => x.id).sort()).toEqual(['p1', 'p2']);
    expect((await liste(t, q('"neue Regel"'))).map((x) => x.id)).toEqual(['p1']);
  });

  it('filters by year and source', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Bierpreis erhöht'])), '2024-05-02T17:00:00Z');
    await t.archivAnlegen('2008-03-12', ['Bierpreis diskutiert'], { sha: 'a' });
    await t.archivAnlegen('2012-03-12', ['Bierpreis'], { sha: 'b', art: 'mitgliederversammlung' });
    await t.neuBauen();
    const ids = async (extra: Record<string, unknown>) =>
      (await liste(t, q('bierpreis', extra))).map((x) => x.datum).sort();
    expect(await ids({})).toEqual(['2008-03-12', '2012-03-12', '2024-05-02']);
    expect(await ids({ von: 2010 })).toEqual(['2012-03-12', '2024-05-02']);
    expect(await ids({ bis: 2010 })).toEqual(['2008-03-12']);
    expect(await ids({ quelle: 'archiv' })).toEqual(['2008-03-12', '2012-03-12']);
    expect(await ids({ quelle: 'app' })).toEqual(['2024-05-02']);
  });

  it('groups hits per protocol with all excerpts and one page of 20 protocols', async () => {
    const t = aufbau();
    await t.archivAnlegen('2010-01-01', ['Kasse 1', 'Kasse 2', 'Kasse 3', 'Kasse 4', 'Kasse 5']);
    await t.neuBauen();
    const [treffer] = await liste(t, q('kasse'));
    expect(treffer!.fundstellen).toHaveLength(5);
    expect(treffer!.fundstellen[0]).toMatchObject({ seite: expect.any(Number) });
    expect(treffer!.fundstellen[0]!.ort).toMatch(/^Seite \d$/);

    for (let i = 0; i < 60; i++) {
      await t.archivAnlegen(
        `2011-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
        ['Kasse'],
        {
          sha: `x${i}`,
        },
      );
    }
    await t.neuBauen();
    const seite = await t.suche.suchen(q('kasse'));
    expect(seite.treffer).toHaveLength(20);
    expect(seite.gesamt).toBe(61);
  });

  it('does not index drafts and sorts by date, newest first', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse']), 'entwurf'));
    expect(await liste(t, q('kasse'))).toEqual([]);
    await t.archivAnlegen('2001-01-01', ['Kasse'], { sha: 'a' });
    await t.archivAnlegen('2009-01-01', ['Kasse'], { sha: 'b' });
    await t.neuBauen();
    expect((await liste(t, q('kasse'))).map((x) => x.datum)).toEqual(['2009-01-01', '2001-01-01']);
  });

  it('sorts by date in both directions, before cutting the page', async () => {
    const t = aufbau();
    // The oldest protocol has the most hits (best score), the newest the fewest.
    await t.archivAnlegen('2001-01-01', ['Kasse Kasse Kasse Kasse'], { sha: 'a' });
    await t.archivAnlegen('2009-01-01', ['Kasse'], { sha: 'b' });
    await t.neuBauen();
    const daten = async (sortierung: 'neu' | 'alt') =>
      (await liste(t, q('kasse', { sortierung }))).map((x) => x.datum);
    expect(await daten('neu')).toEqual(['2009-01-01', '2001-01-01']);
    expect(await daten('alt')).toEqual(['2001-01-01', '2009-01-01']);

    for (let i = 0; i < 60; i++) {
      const monat = String((i % 12) + 1).padStart(2, '0');
      await t.archivAnlegen(`${2010 + Math.floor(i / 12)}-${monat}-15`, ['Kasse'], {
        sha: `y${i}`,
      });
    }
    await t.neuBauen();
    const neu = await daten('neu');
    const alt = await daten('alt');
    expect(neu).toHaveLength(20);
    expect(alt).toHaveLength(20);
    expect(neu[0]).toBe('2014-12-15');
    expect(neu).toEqual([...neu].sort().reverse());
    expect(alt[0]).toBe('2001-01-01');
    expect(alt).toEqual([...alt].sort());
  });

  it('pages with ab: pages 0/20/40, total, order across page borders', async () => {
    const t = aufbau();
    for (let i = 0; i < 45; i++) {
      const monat = String((i % 12) + 1).padStart(2, '0');
      await t.archivAnlegen(`${2010 + Math.floor(i / 12)}-${monat}-15`, ['Kasse'], {
        sha: `s${i}`,
      });
    }
    await t.neuBauen();
    const seiten = [];
    for (const ab of [0, 20, 40, 60]) seiten.push(await t.suche.suchen(q('kasse', { ab })));
    expect(seiten.map((s) => s.treffer.length)).toEqual([20, 20, 5, 0]);
    expect(seiten.map((s) => s.gesamt)).toEqual([45, 45, 45, 45]);
    expect(seiten.map((s) => s.weiterAb)).toEqual([20, 40, undefined, undefined]);
    expect(seiten.every((s) => s.gesamtGenau && s.gekappt === undefined)).toBe(true);
    const alle = seiten.flatMap((s) => s.treffer.map((x) => x.datum));
    expect(new Set(alle).size).toBe(45);
    expect(alle).toEqual([...alle].sort().reverse());
    const alt = [];
    for (const ab of [0, 20, 40])
      alt.push(...(await liste(t, q('kasse', { ab, sortierung: 'alt' }))).map((x) => x.datum));
    expect(alt).toEqual([...alle].reverse());
  });

  /** Archive protocols on distinct dates, `text(i)` is the page text of the i-th one. */
  const viele = async (t: ReturnType<typeof aufbau>, n: number, text: (i: number) => string) => {
    for (let i = 0; i < n; i++) {
      const monat = String((i % 12) + 1).padStart(2, '0');
      const tag = String((Math.floor(i / 12) % 27) + 1).padStart(2, '0');
      await t.archivAnlegen(`${2000 + Math.floor(i / 324)}-${monat}-${tag}`, [text(i)], {
        sha: `v${i}`,
      });
    }
    await t.neuBauen();
  };
  /** All pages of a search, following `weiterAb`. */
  const alleSeiten = async (t: ReturnType<typeof aufbau>, a: ReturnType<typeof q>) => {
    const seiten = [await t.suche.suchen(a)];
    while (seiten.at(-1)!.weiterAb !== undefined)
      seiten.push(await t.suche.suchen({ ...a, ab: seiten.at(-1)!.weiterAb! }));
    return seiten;
  };

  it('pages a phrase by candidate position, stops early and reports an inexact total', async () => {
    const t = aufbau();
    await viele(t, 50, () => 'neue Regel gilt');
    const spy = vi.spyOn(t.archiv, 'seitenHolen');
    const erste = await t.suche.suchen(q('"neue Regel"'));
    expect(erste.treffer).toHaveLength(20);
    expect(erste.weiterAb).toBe(20);
    expect(erste.gesamtGenau).toBe(false);
    // One chunk of 25 candidates was read, not all 50.
    expect(spy.mock.calls.flatMap((c) => c[0])).toHaveLength(25);

    const seiten = await alleSeiten(t, q('"neue Regel"'));
    expect(seiten.map((s) => s.treffer.length)).toEqual([20, 20, 10]);
    expect(seiten.map((s) => s.gesamtGenau)).toEqual([false, false, true]);
    expect(seiten.at(-1)!.weiterAb).toBeUndefined();
    const ids = seiten.flatMap((s) => s.treffer.map((x) => x.id));
    expect(new Set(ids).size).toBe(50);
    const daten = seiten.flatMap((s) => s.treffer.map((x) => x.datum));
    expect(daten).toEqual([...daten].sort().reverse());
  });

  it('keeps hits across gaps between matching candidates', async () => {
    const t = aufbau();
    // All 70 contain both words, only every third as a phrase.
    await viele(t, 70, (i) => (i % 3 === 0 ? 'neue Regel gilt' : 'Regel und neue'));
    const seiten = await alleSeiten(t, q('"neue Regel"'));
    expect(seiten.map((s) => s.treffer.length)).toEqual([20, 4]);
    expect(seiten[0]!.weiterAb).toBeGreaterThan(20);
    expect(seiten[1]).toMatchObject({ gesamt: 4, gesamtGenau: true });
    const ids = seiten.flatMap((s) => s.treffer.map((x) => x.id));
    expect(new Set(ids).size).toBe(24);
    const alt = await alleSeiten(t, q('"neue Regel"', { sortierung: 'alt' }));
    expect(alt.flatMap((s) => s.treffer.map((x) => x.id)).sort()).toEqual([...ids].sort());
  });

  it('has an exact total when the phrase matches fewer than a page', async () => {
    const t = aufbau();
    await viele(t, 30, (i) => (i % 4 === 0 ? 'neue Regel gilt' : 'Regel und neue'));
    const a = await t.suche.suchen(q('"neue Regel"'));
    expect(a).toMatchObject({ gesamt: 8, gesamtGenau: true });
    expect(a.treffer).toHaveLength(8);
    expect(a.weiterAb).toBeUndefined();
    expect(a.gekappt).toBeUndefined();
  });

  it('flags a phrase search capped at 300 candidates', async () => {
    const t = aufbau();
    await viele(t, 310, () => 'neue Regel gilt');
    const seiten = await alleSeiten(t, q('"neue Regel"'));
    expect(seiten.flatMap((s) => s.treffer)).toHaveLength(300);
    expect(seiten.every((s) => s.gekappt === true)).toBe(true);
    expect(seiten.at(-1)!.gesamtGenau).toBe(true);
  });

  it('indexes the header text (guests)', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Nichts.'])));
    const [treffer] = await liste(t, q('gerda'));
    expect(treffer!.fundstellen[0]!.ort).toBe('Kopf');
  });

  it('takes title and date of app protocols from the event at search time', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse'])), '2024-05-02T17:00:00Z', 'Sitzung alt');
    expect((await liste(t, q('kasse')))[0]).toMatchObject({ titel: 'Sitzung alt' });
    t.events.set('e1', event('e1', '2024-05-02T17:00:00Z', 'Sitzung neu'));
    expect((await liste(t, q('kasse')))[0]).toMatchObject({ titel: 'Sitzung neu' });
  });

  it('drops a protocol that was reopened after the build', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse'])));
    expect(await liste(t, q('kasse'))).toHaveLength(1);
    t.rows.set('p1', { ...t.rows.get('p1')!, status: 'entwurf' });
    expect(await liste(t, q('kasse'))).toEqual([]);
  });

  it('builds a missing file itself once, then loads it only when the ETag changes', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse'])));
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await liste(t, q('kasse'));
    await liste(t, q('kasse'));
    expect(t.indexDatei.schreibungen).toBe(1);
    // After the self-build the process searches with its own index: no read yet.
    expect(t.indexDatei.lesungen).toBe(0);

    // Another instance wrote a new file: the next search reloads it exactly once.
    t.neu(protokoll('p2', 'e2', dokument(['Kasse neu'])), '2024-06-01T17:00:00Z');
    await t.suche.neuAufbauen(new Date('2030-01-01T00:00:00Z'));
    expect((await liste(t, q('kasse'))).map((x) => x.id).sort()).toEqual(['p1', 'p2']);
    await liste(t, q('kasse'));
    expect(t.indexDatei.lesungen).toBe(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('suchindex geladen'));
    log.mockRestore();
  });

  it('does not let an outdated build overwrite a newer one', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse'])));
    expect(await t.suche.neuAufbauen(new Date('2026-02-02T00:00:00Z'))).toBe(true);
    expect(await t.suche.neuAufbauen(new Date('2026-02-01T00:00:00Z'))).toBe(false);
    expect(await t.suche.neuAufbauen(new Date('2026-02-02T00:00:00Z'))).toBe(false);
    expect(await t.suche.neuAufbauen(new Date('2026-02-03T00:00:00Z'))).toBe(true);
    expect(t.indexDatei.schreibungen).toBe(2);
  });

  it('rebuilds a file with an outdated options version', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse'])));
    t.indexDatei.setzen({
      optionen: SUCHINDEX_OPTIONEN_VERSION - 1,
      stand: '2020-01-01T00:00:00.000Z',
      index: {},
    });
    expect(await liste(t, q('kasse'))).toHaveLength(1);
    expect(t.indexDatei.schreibungen).toBe(1);
  });

  it('drops a failed load so the next search tries again', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse'])));
    await t.suche.neuAufbauen(new Date('2026-02-02T00:00:00Z'));
    const lesen = vi.spyOn(t.indexDatei, 'lesen').mockRejectedValueOnce(new Error('S3 down'));
    await expect(liste(t, q('kasse'))).rejects.toThrow('S3 down');
    expect(await liste(t, q('kasse'))).toHaveLength(1);
    expect(lesen).toHaveBeenCalledTimes(2);
  });

  it('gives archive hits the outline path across page boundaries', async () => {
    const t = aufbau();
    await t.archivAnlegen(
      '2020-03-12',
      ['Vergangenes\nKasse leer', 'Karaoke lief\nBierpreis erhöht'],
      {
        ueberschriften: [
          [{ text: 'Vergangenes', ebene: 1, offset: 0 }],
          [{ text: 'Karaoke', ebene: 2, offset: 0 }],
        ],
      },
    );
    await t.archivAnlegen('2021-03-12', ['Bierpreis'], { sha: 'ohne' });
    await t.neuBauen();
    const treffer = await liste(t, q('bierpreis'));
    const mit = treffer.find((x) => x.titel === 'Sitzung 2020-03-12');
    const ohne = treffer.find((x) => x.titel === 'Sitzung 2021-03-12');
    expect(mit!.fundstellen[0]).toMatchObject({ seite: 2, pfad: ['Vergangenes', 'Karaoke'] });
    expect(ohne!.fundstellen[0]!.pfad).toBeUndefined();
  });

  it('ignores archive pages of deleted entries', async () => {
    const t = aufbau();
    const a = await t.archivAnlegen('2010-01-01', ['Kasse'], { sha: 'a' });
    const index = indexBauen({
      protokolle: [],
      archiv: [],
      seiten: [{ archivId: a.id, seite: 1, text: 'Kasse' }],
      namen: {},
      events: [],
    });
    expect(index.search('kasse')).toEqual([]);
  });

  it('rebuilds in the background on trigger', async () => {
    const t = aufbau();
    t.neu(protokoll('p1', 'e1', dokument(['Kasse'])));
    await t.suche.neuAufbauenAnstossen();
    await vi.waitFor(() => expect(t.indexDatei.schreibungen).toBe(1));
  });
});
