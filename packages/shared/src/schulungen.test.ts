import { describe, expect, it } from 'vitest';
import {
  einladungsvorschlag,
  emEinladungsvorschlag,
  faelligkeit,
  gueltigBis,
  GENESIS_HASH,
  kanonischJson,
  pruefeSchulungsKette,
  schulungAbschlussSchema,
  schulungEingabeSchema,
  schulungsEintragHash,
  schulungsEintragKanonisch,
  schulungsExportZeile,
  sortiereFaelligkeiten,
  zustaendigkeitEingabeSchema,
  type HashSchulungsEintrag,
  type KettenSchulungsEintrag,
} from './index';

describe('Eingaben', () => {
  it('Schulung: Gültigkeit 1 bis 120 Monate', () => {
    const ok = { name: 'Hygiene', beschreibung: '', gueltigkeitMonate: 12 };
    expect(schulungEingabeSchema.safeParse(ok).success).toBe(true);
    expect(schulungEingabeSchema.safeParse({ ...ok, gueltigkeitMonate: 0 }).success).toBe(false);
    expect(schulungEingabeSchema.safeParse({ ...ok, gueltigkeitMonate: 121 }).success).toBe(false);
    expect(schulungEingabeSchema.safeParse({ ...ok, gueltigkeitMonate: 1.5 }).success).toBe(false);
  });
  it('Zuständigkeit: Ende nicht vor Beginn', () => {
    const basis = { postenId: 'p', startDatum: '2027-02-01' };
    expect(zustaendigkeitEingabeSchema.safeParse({ ...basis, endDatum: null }).success).toBe(true);
    expect(
      zustaendigkeitEingabeSchema.safeParse({ ...basis, endDatum: '2027-02-01' }).success,
    ).toBe(true);
    expect(
      zustaendigkeitEingabeSchema.safeParse({ ...basis, endDatum: '2027-01-31' }).success,
    ).toBe(false);
  });
  it('Abschluss: mindestens eine Person, keine Doppelten', () => {
    expect(schulungAbschlussSchema.safeParse({ teilnehmende: [] }).success).toBe(false);
    expect(schulungAbschlussSchema.safeParse({ teilnehmende: ['a', 'a'] }).success).toBe(false);
    expect(schulungAbschlussSchema.safeParse({ teilnehmende: ['a', 'b'] }).success).toBe(true);
  });
});

describe('Fälligkeit', () => {
  it('gueltigBis verschiebt um Monate und kürzt den Tag', () => {
    expect(gueltigBis('2027-03-15', 12)).toBe('2028-03-15');
    expect(gueltigBis('2027-01-31', 1)).toBe('2027-02-28');
  });
  it('Zustände', () => {
    const heute = '2027-06-15';
    expect(faelligkeit([], 0, heute).zustand).toBe('nie');
    expect(faelligkeit(['2027-06-14'], 0, heute).zustand).toBe('abgelaufen');
    expect(faelligkeit(['2027-06-15'], 0, heute).zustand).toBe('laeuft_ab');
    expect(faelligkeit(['2027-08-14'], 0, heute).zustand).toBe('laeuft_ab');
    expect(faelligkeit(['2027-08-15'], 0, heute).zustand).toBe('gueltig');
  });
  it('der späteste Nachweis zählt, offen wird durchgereicht', () => {
    expect(faelligkeit(['2026-01-01', '2028-01-01', '2027-01-01'], 2, '2027-06-15')).toEqual({
      zustand: 'gueltig',
      gueltigBis: '2028-01-01',
      offen: 2,
    });
  });
  it('Sortierung: nie, dann nach Datum aufsteigend', () => {
    const l = [
      { n: 'c', gueltigBis: '2028-01-01' },
      { n: 'a', gueltigBis: null },
      { n: 'b', gueltigBis: '2027-01-01' },
    ];
    expect(sortiereFaelligkeiten(l).map((x) => x.n)).toEqual(['a', 'b', 'c']);
  });
});

describe('einladungsvorschlag', () => {
  const m = [
    { sub: 'nie', gueltigBis: null },
    { sub: 'abgelaufen', gueltigBis: '2027-05-01' },
    { sub: 'bald', gueltigBis: '2027-09-30' },
    { sub: 'grenze', gueltigBis: '2027-10-15' },
    { sub: 'spaet', gueltigBis: '2028-01-01' },
  ];
  it('lädt ohne oder mit bald endendem Nachweis ein (strikt vor Termin + N Monate)', () => {
    expect(einladungsvorschlag(m, '2027-06-15', 4)).toEqual(['nie', 'abgelaufen', 'bald']);
    expect(einladungsvorschlag(m, '2027-06-15', 0)).toEqual(['nie', 'abgelaufen']);
  });
});

describe('emEinladungsvorschlag', () => {
  it('lädt nur EMs mit bestätigtem, bald endendem oder abgelaufenem Nachweis ein', () => {
    const ems = [
      { sub: 'nie', gueltigBis: null },
      { sub: 'abgelaufen', gueltigBis: '2027-05-01' },
      { sub: 'bald', gueltigBis: '2027-09-30' },
      { sub: 'spaet', gueltigBis: '2028-01-01' },
    ];
    expect(emEinladungsvorschlag(ems, '2027-06-15', 4)).toEqual(['abgelaufen', 'bald']);
    expect(emEinladungsvorschlag(ems, '2027-06-15', 0)).toEqual(['abgelaufen']);
  });
});

const roh = (
  seq: number,
  typ: 'abschluss' | 'bestaetigung',
  erstellt = '2027-06-15T18:00:00.000Z',
) =>
  ({
    seq,
    id: `id${seq}`,
    typ,
    terminId: 't1',
    inhalt:
      typ === 'abschluss'
        ? {
            schulung_id: 's1',
            schulung_name: 'Hygiene',
            event_id: 'e1',
            datum: '2027-06-15',
            gueltigkeit_monate: 12,
            gueltig_bis: '2028-06-15',
            teilnehmende: ['b', 'a'],
          }
        : { sub: 'a' },
    erstelltVon: 'u1',
    erstelltAm: erstellt,
  }) satisfies HashSchulungsEintrag;

async function kette(n: number): Promise<KettenSchulungsEintrag[]> {
  const out: KettenSchulungsEintrag[] = [];
  let prev = GENESIS_HASH;
  for (let i = 1; i <= n; i++) {
    const e = roh(i, i === 1 ? 'abschluss' : 'bestaetigung');
    const hash = await schulungsEintragHash(prev, e);
    out.push({ ...e, prevHash: prev, hash });
    prev = hash;
  }
  return out;
}

describe('Hash-Kette', () => {
  it('kanonisches Format (Version 1, Subs sortiert)', () => {
    expect(schulungsEintragKanonisch(roh(1, 'abschluss'))).toBe(
      '{"datum":"2027-06-15","erstellt_am":"2027-06-15T18:00:00.000Z","erstellt_von":"u1","event_id":"e1","gueltig_bis":"2028-06-15","gueltigkeit_monate":12,"id":"id1","schulung_id":"s1","schulung_name":"Hygiene","seq":1,"teilnehmende":["a","b"],"termin_id":"t1","typ":"abschluss","v":1}',
    );
    expect(schulungsEintragKanonisch(roh(2, 'bestaetigung'))).toContain('"sub":"a"');
  });
  it('gültige Kette und Zähler', async () => {
    const k = await kette(3);
    const r = await pruefeSchulungsKette(k, { wert: 3, letzterHash: k[2]!.hash });
    expect(r).toMatchObject({ anzahl: 3, letzteSeq: 3, fehler: [] });
    expect((await pruefeSchulungsKette([])).kopfHash).toBe(GENESIS_HASH);
  });
  it('erkennt Lücke, prev_hash, Hash und Zähler', async () => {
    const k = await kette(3);
    expect((await pruefeSchulungsKette([k[0]!, k[2]!])).fehler.map((f) => f.art)).toContain(
      'luecke',
    );
    const falschPrev = [k[0]!, { ...k[1]!, prevHash: 'x' }, k[2]!];
    expect((await pruefeSchulungsKette(falschPrev)).fehler).toContainEqual({
      seq: 2,
      art: 'prev_hash',
    });
    const veraendert = [k[0]!, { ...k[1]!, erstelltVon: 'u2' }, k[2]!];
    expect((await pruefeSchulungsKette(veraendert)).fehler).toContainEqual({ seq: 2, art: 'hash' });
    expect((await pruefeSchulungsKette(k, { wert: 2, letzterHash: k[1]!.hash })).fehler).toEqual([
      { seq: 0, art: 'zaehler' },
    ]);
  });
  it('Archivabgleich', async () => {
    const k = await kette(3);
    const zeilen = k.slice(0, 2).map(schulungsExportZeile).join('\n');
    const anker = (bis: number, hash: string) =>
      JSON.stringify({ bis_seq: bis, kopf_hash: hash, erstellt_am: 'x' });
    const ok = await pruefeSchulungsKette(k, null, {
      objekte: [
        { schluessel: 'schulungen/export/a.jsonl', versionen: [zeilen] },
        { schluessel: 'schulungen/anker/a.json', versionen: [anker(2, k[1]!.hash)] },
      ],
    });
    expect(ok).toMatchObject({ fehler: [], exporte: 1, anker: 1, nichtExportiert: 1 });

    const schlecht = await pruefeSchulungsKette(k, null, {
      objekte: [
        {
          schluessel: 'schulungen/export/b.jsonl',
          versionen: [
            zeilen.replace('"sub":"a"', '"sub":"z"'),
            schulungsExportZeile({ ...k[2]!, seq: 9 }),
          ],
        },
        { schluessel: 'schulungen/anker/b.json', versionen: [anker(2, 'falsch')] },
      ],
    });
    const arten = schlecht.fehler.map((f) => f.art);
    expect(arten).toEqual(
      expect.arrayContaining([
        'archiv_ueberschrieben',
        'archiv_abweichung',
        'archiv_fehlt_in_db',
        'anker',
      ]),
    );
  });
  it('Archivversionen: gleicher Inhalt ok, anderer Inhalt Fehler', async () => {
    const k = await kette(2);
    const zeilen = k.map(schulungsExportZeile).join('\n');
    const anker = (bis: number, hash: string, am: string) =>
      JSON.stringify({ bis_seq: bis, kopf_hash: hash, erstellt_am: am });
    const ok = await pruefeSchulungsKette(k, null, {
      objekte: [
        { schluessel: 'schulungen/export/a.jsonl', versionen: [zeilen, zeilen] },
        {
          schluessel: 'schulungen/anker/a.json',
          versionen: [anker(2, k[1]!.hash, 'a'), anker(2, k[1]!.hash, 'b')],
        },
      ],
    });
    expect(ok.fehler).toEqual([]);
    const schlecht = await pruefeSchulungsKette(k, null, {
      objekte: [
        {
          schluessel: 'schulungen/anker/a.json',
          versionen: [anker(2, k[1]!.hash, 'a'), anker(1, k[0]!.hash, 'a')],
        },
      ],
    });
    expect(schlecht.fehler.map((f) => f.art)).toContain('archiv_ueberschrieben');
  });
  it('Finanz-Hash-Helfer bleiben exportiert', () => {
    expect(kanonischJson({ b: 1, a: [true] })).toBe('{"a":[true],"b":1}');
  });
});
