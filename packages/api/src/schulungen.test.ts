import { describe, expect, it } from 'vitest';
import { createFakeSchulungenStore } from './schulungen.fake';
import {
  SchulungKonflikt,
  SchulungUngueltig,
  SchulungVerboten,
  inhaberJeSchulung,
  standBerechnen,
  terminZustand,
} from './schulungen';
import { pruefeSchulungsKette } from '@c4/shared';

const heute = new Date('2026-12-03T12:00:00Z');

function fake() {
  const events = new Map([
    [
      'e1',
      { id: 'e1', beginn: new Date('2026-12-01T17:00:00Z'), abgesagt: false, titel: 'Hygiene' },
    ],
  ]);
  const aktive = ['a', 'b', 'c'];
  const posten = new Map([
    [
      'p1',
      {
        id: 'p1',
        name: 'Hygiene-Posten',
        besetzungen: [
          { postenId: 'p1', mitgliedSub: 'a', startDatum: '2026-01-01', endDatum: '2026-06-30' },
          { postenId: 'p1', mitgliedSub: 'b', startDatum: '2026-07-01', endDatum: null },
        ],
      },
    ],
  ]);
  const em = ['e'];
  const f = createFakeSchulungenStore({
    events,
    aktive: () => aktive,
    nichtDeaktiviert: () => [...aktive, ...em],
    em: () => em,
    posten,
  });
  return { ...f, events, aktive, posten };
}

async function mitTermin() {
  const f = fake();
  const id = await f.store.anlegen({ name: 'Hygiene', beschreibung: null, gueltigkeitMonate: 24 });
  const terminId = f.terminAnlegen(id, 'e1', 4);
  return { ...f, id, terminId };
}

it('name is unique case-insensitively, ignoring the own id on update', async () => {
  const f = fake();
  const a = await f.store.anlegen({ name: 'Hygiene', beschreibung: null, gueltigkeitMonate: 12 });
  await expect(
    f.store.anlegen({ name: 'hYGIENE', beschreibung: null, gueltigkeitMonate: 12 }),
  ).rejects.toBeInstanceOf(SchulungKonflikt);
  await expect(
    f.store.aktualisieren(a, { name: 'HYGIENE', beschreibung: null, gueltigkeitMonate: 6 }),
  ).resolves.toBe(true);
});

describe('Zuständigkeit', () => {
  it('finds holders of the Posten in effect, including the transition period', async () => {
    const { store, id } = await mitTermin();
    await store.zustaendigkeitAnlegen(id, {
      postenId: 'p1',
      startDatum: '2026-01-01',
      endDatum: '2026-09-30',
    });
    await store.zustaendigkeitAnlegen(id, {
      postenId: 'p1',
      startDatum: '2026-10-01',
      endDatum: null,
    });
    // today: second Zuständigkeit; b holds the Posten, a's Besetzung ended in June (> 1 month ago)
    expect(await store.zustaendigeInhaber(id, '2026-12-03')).toEqual(['b']);
    // a's rights still apply one month after the end
    expect((await store.zustaendigeInhaber(id, '2026-07-15')).sort()).toEqual(['a', 'b']);
    expect([...(await store.zustaendigeSchulungen('a', '2026-12-03'))]).toEqual([]);
    expect([...(await store.zustaendigeSchulungen('b', '2026-12-03'))]).toEqual([id]);
    expect((await store.zustaendigePosten('2026-12-03')).get(id)).toEqual({
      id: 'p1',
      name: 'Hygiene-Posten',
    });
  });

  it('refuses overlaps and unknown Posten', async () => {
    const { store, id } = await mitTermin();
    await store.zustaendigkeitAnlegen(id, {
      postenId: 'p1',
      startDatum: '2026-01-01',
      endDatum: '2026-06-30',
    });
    await expect(
      store.zustaendigkeitAnlegen(id, { postenId: 'p1', startDatum: '2026-06-30', endDatum: null }),
    ).rejects.toBeInstanceOf(SchulungKonflikt);
    await expect(
      store.zustaendigkeitAnlegen(id, {
        postenId: 'nope',
        startDatum: '2027-01-01',
        endDatum: null,
      }),
    ).rejects.toBeInstanceOf(SchulungUngueltig);
  });

  it('only counts a Zuständigkeit on the day it is in effect', () => {
    const z = [
      { schulungId: 's', postenId: 'p', startDatum: '2026-01-01', endDatum: '2026-03-31' },
    ];
    const b = [{ postenId: 'p', mitgliedSub: 'x', startDatum: '2025-01-01', endDatum: null }];
    expect(inhaberJeSchulung(z, b, '2026-04-01').size).toBe(0);
    expect([...inhaberJeSchulung(z, b, '2026-03-31').get('s')!]).toEqual(['x']);
  });
});

describe('Abschluss, Nachtrag, Antwort', () => {
  it('derives the Termin state from the chain', async () => {
    const { store, terminId, eintraege } = await mitTermin();
    await store.abschliessen(terminId, { teilnehmende: ['b', 'a'] }, 'a', heute);
    await store.nachtragen(terminId, { teilnehmende: ['c'] }, 'a', heute);
    await store.antworten(terminId, 'a', true, heute);
    await store.antworten(terminId, 'b', false, heute);
    const z = terminZustand(eintraege);
    expect(z).toMatchObject({ abgeschlossen: true, datum: '2026-12-01', gueltigBis: '2028-12-01' });
    expect(z.teilnehmende.sort()).toEqual(['a', 'b', 'c']);
    expect([...z.antworten]).toEqual([
      ['a', 'bestaetigt'],
      ['b', 'abgelehnt'],
    ]);
    expect((await pruefeSchulungsKette(eintraege)).fehler).toEqual([]);
    // sorted, only subs
    expect(eintraege[0]!.inhalt).toMatchObject({ teilnehmende: ['a', 'b'] });
  });

  it('answers only once, only for listed not deactivated members, only after Abschluss', async () => {
    const { store, terminId, aktive } = await mitTermin();
    await expect(store.antworten(terminId, 'a', true, heute)).rejects.toBeInstanceOf(
      SchulungKonflikt,
    );
    await store.abschliessen(terminId, { teilnehmende: ['a'] }, 'b', heute);
    await expect(store.antworten(terminId, 'c', true, heute)).rejects.toBeInstanceOf(
      SchulungVerboten,
    );
    await store.antworten(terminId, 'a', true, heute);
    await expect(store.antworten(terminId, 'a', false, heute)).rejects.toBeInstanceOf(
      SchulungKonflikt,
    );
    aktive.pop();
    await expect(store.antworten(terminId, 'c', true, heute)).rejects.toBeInstanceOf(
      SchulungVerboten,
    );
    expect(await store.antworten('unbekannt', 'a', true, heute)).toBeUndefined();
  });

  it('refuses a second Abschluss, an Abschluss before the start and for inactive members', async () => {
    const { store, terminId, events, aktive } = await mitTermin();
    events.set('e1', { ...events.get('e1')!, beginn: new Date('2026-12-04T17:00:00Z') });
    await expect(
      store.abschliessen(terminId, { teilnehmende: ['a'] }, 'a', heute),
    ).rejects.toBeInstanceOf(SchulungKonflikt);
    events.set('e1', { ...events.get('e1')!, beginn: new Date('2026-12-01T17:00:00Z') });
    await expect(
      store.abschliessen(terminId, { teilnehmende: ['zz'] }, 'a', heute),
    ).rejects.toBeInstanceOf(SchulungUngueltig);
    aktive.length = 0;
    await expect(
      store.abschliessen(terminId, { teilnehmende: ['a'] }, 'a', heute),
    ).rejects.toBeInstanceOf(SchulungUngueltig);
    aktive.push('a');
    await store.abschliessen(terminId, { teilnehmende: ['a'] }, 'a', heute);
    await expect(
      store.abschliessen(terminId, { teilnehmende: ['a'] }, 'a', heute),
    ).rejects.toBeInstanceOf(SchulungKonflikt);
  });
});

describe('Fälligkeit', () => {
  it('counts only confirmed Nachweise of active members; unanswered ones are open', async () => {
    const { store, id, terminId, aktive } = await mitTermin();
    await store.abschliessen(terminId, { teilnehmende: ['a', 'b', 'c'] }, 'a', heute);
    await store.antworten(terminId, 'a', true, heute);
    await store.antworten(terminId, 'b', false, heute);
    const stand = new Map((await store.stand(id)).map((z) => [z.sub, z]));
    expect(stand.get('a')).toMatchObject({ gueltigBisListe: ['2028-12-01'], offen: 0 });
    expect(stand.get('b')).toMatchObject({ gueltigBisListe: [], offen: 0 });
    expect(stand.get('c')).toMatchObject({ gueltigBisListe: [], offen: 1 });
    // deactivated members drop out of the standing
    aktive.splice(aktive.indexOf('c'), 1);
    expect((await store.stand(id)).map((z) => z.sub).sort()).toEqual(['a', 'b']);
  });

  it('lets EMs take part, but they are not part of the standing; the EM proposal source sees them', async () => {
    const { store, id, terminId } = await mitTermin();
    await store.abschliessen(terminId, { teilnehmende: ['a', 'e'] }, 'a', heute);
    await store.antworten(terminId, 'e', true, heute);
    expect((await store.stand(id)).map((z) => z.sub)).not.toContain('e');
    expect(await store.standEm(id)).toMatchObject([{ sub: 'e', gueltigBisListe: ['2028-12-01'] }]);
  });

  it('computes several Schulungen and their latest Nachweis', async () => {
    const { store, id, terminId } = await mitTermin();
    await store.abschliessen(terminId, { teilnehmende: ['a'] }, 'a', heute);
    await store.antworten(terminId, 'a', true, heute);
    const andere = await store.anlegen({
      name: 'Brandschutz',
      beschreibung: null,
      gueltigkeitMonate: 12,
    });
    const alle = await store.standAlle([id, andere]);
    expect(alle.get(andere)!.every((z) => z.gueltigBisListe.length === 0)).toBe(true);
    expect(alle.get(id)!.find((z) => z.sub === 'a')!.gueltigBisListe).toEqual(['2028-12-01']);
    expect(standBerechnen([id], [], [], ['a']).get(id)).toEqual([
      { sub: 'a', gueltigBisListe: [], offen: 0 },
    ]);
  });

  it("lists the caller's Nachweise and open confirmations", async () => {
    const { store, id, terminId } = await mitTermin();
    await store.abschliessen(terminId, { teilnehmende: ['a', 'b'] }, 'a', heute);
    await store.antworten(terminId, 'a', true, heute);
    expect(await store.meine('a')).toEqual({
      nachweise: [{ schulungId: id, gueltigBisListe: ['2028-12-01'] }],
      offen: [],
    });
    expect((await store.meine('b')).offen).toEqual([
      { terminId, eventId: 'e1', schulungId: id, schulungName: 'Hygiene', datum: '2026-12-01' },
    ]);
    expect(await store.meine('c')).toEqual({ nachweise: [], offen: [] });
  });
});
