import { describe, expect, it, vi } from 'vitest';
import type { Sendung } from './benachrichtigungen';
import {
  namenListe,
  schulungErinnerungen,
  schulungSofortPush,
  unbestaetigtText,
} from './schulungBenachrichtigungen';
import { createFakeSchulungenStore } from './schulungen.fake';

const NAMEN: Record<string, string> = { a: 'anna', b: 'berta', c: 'carl', d: 'dora', e: 'emil' };

/** Fake store with Termin e1 (Schulung "Hygiene"), Posten p1 held by `z`. */
async function aufbau(zustaendig = true) {
  const events = new Map([
    [
      'e1',
      { id: 'e1', beginn: new Date('2026-12-01T17:00:00Z'), abgesagt: false, titel: 'Hygiene' },
    ],
  ]);
  const posten = new Map([
    [
      'p1',
      {
        id: 'p1',
        name: 'Hygiene-Posten',
        besetzungen: [
          { postenId: 'p1', mitgliedSub: 'z', startDatum: '2020-01-01', endDatum: null },
        ],
      },
    ],
  ]);
  const f = createFakeSchulungenStore({
    events,
    aktive: () => ['a', 'b', 'c', 'd', 'e', 'z'],
    posten,
  });
  const id = await f.store.anlegen({ name: 'Hygiene', beschreibung: null, gueltigkeitMonate: 24 });
  if (zustaendig)
    await f.store.zustaendigkeitAnlegen(id, {
      postenId: 'p1',
      startDatum: '2020-01-01',
      endDatum: null,
    });
  const terminId = f.terminAnlegen(id, 'e1', 4);
  const gesendet: Sendung[] = [];
  const dedupe = new Set<string>();
  const senden = vi.fn(async (s: Sendung) => {
    if (s.dedupeSchluessel) {
      if (dedupe.has(s.dedupeSchluessel)) return 0;
      dedupe.add(s.dedupeSchluessel);
    }
    gesendet.push(s);
    return 1;
  });
  const deps = {
    benachrichtigungen: {
      senden,
      sendenAlle: vi.fn(async (liste: readonly Sendung[]) => Promise.all(liste.map(senden))),
    },
    store: f.store,
    namen: async (subs: readonly string[]) =>
      new Map(subs.map((s) => [s, NAMEN[s] ?? s] as [string, string])),
    posten: { inhaberMitRecht: vi.fn(async () => ['v']) },
    userAdmin: { rollen: vi.fn(async () => new Map<string, string[]>()) },
  };
  return { ...f, id, terminId, deps, gesendet };
}

// Abschluss on Thursday 2026-12-03 (Berlin), 12:00 UTC.
const ABSCHLUSS = new Date('2026-12-03T12:00:00Z');
/** `tage` days after the Abschluss, `stunde` o'clock Berlin time (winter: UTC+1). */
const am = (tage: number, stunde: number) => new Date(Date.UTC(2026, 11, 3 + tage, stunde - 1, 5));

describe('Texte', () => {
  it('formats the names list', () => {
    expect(namenListe(['a', 'b'])).toBe('a, b');
    expect(namenListe(['a', 'b', 'c', 'd'])).toBe('a, b, c, d');
    expect(namenListe(['a', 'b', 'c', 'd', 'e'])).toBe('a, b, c und 2 weitere');
    expect(unbestaetigtText('Hygiene', '2026-12-01', ['a', 'b'])).toBe(
      'Noch nicht bestätigt (Hygiene, 01.12.2026): a, b',
    );
  });
});

describe('schulungSofortPush', () => {
  it('asks every listed member, the acting person included', async () => {
    const t = await aufbau();
    const e = (await t.store.abschliessen(
      t.terminId,
      { teilnehmende: ['a', 'z'] },
      'z',
      ABSCHLUSS,
    ))!;
    await schulungSofortPush(t.deps.benachrichtigungen, e);
    expect(t.gesendet).toEqual([
      {
        subs: ['a', 'z'],
        art: 'schulungen.bestaetigen',
        titel: 'Schulung bestätigen',
        text: 'Bitte bestätige deine Teilnahme an der Schulung Hygiene vom 01.12.2026.',
        url: '/app/schulungen',
      },
    ]);
  });
});

describe('termineHolen', () => {
  it('loads several Termine at once and skips unknown ids', async () => {
    const t = await aufbau();
    const karte = await t.store.termineHolen([t.terminId, 'unbekannt']);
    expect([...karte.keys()]).toEqual([t.terminId]);
    expect(karte.get(t.terminId)).toEqual(await t.store.terminHolen(t.terminId));
    expect((await t.store.termineHolen([])).size).toBe(0);
  });
});

describe('schulungErinnerungen', () => {
  it('reminds the open members on days 1 to 4 from 18:00, once a day', async () => {
    const t = await aufbau();
    await t.store.abschliessen(t.terminId, { teilnehmende: ['a', 'b'] }, 'z', ABSCHLUSS);
    await t.store.antworten(t.terminId, 'b', true, ABSCHLUSS);
    // the day of the Abschluss, and day 1 before 18:00: nothing
    await schulungErinnerungen(t.deps, am(0, 19));
    await schulungErinnerungen(t.deps, am(1, 17));
    expect(t.gesendet).toHaveLength(0);
    for (const tag of [1, 2, 3, 4]) {
      await schulungErinnerungen(t.deps, am(tag, 18));
      await schulungErinnerungen(t.deps, am(tag, 20)); // second run the same day: deduped
    }
    expect(t.gesendet).toHaveLength(4);
    expect(t.gesendet.map((s) => s.dedupeSchluessel)).toEqual([
      'schulung-bestaetigen:1:a:2026-12-04',
      'schulung-bestaetigen:1:a:2026-12-05',
      'schulung-bestaetigen:1:a:2026-12-06',
      'schulung-bestaetigen:1:a:2026-12-07',
    ]);
    expect(t.gesendet[0]).toMatchObject({
      subs: ['a'],
      art: 'schulungen.bestaetigen',
      url: '/app/schulungen',
    });
  });

  it('tells those responsible on day 5, once, with the open names', async () => {
    const t = await aufbau();
    await t.store.abschliessen(
      t.terminId,
      { teilnehmende: ['a', 'b', 'c', 'd', 'e'] },
      'z',
      ABSCHLUSS,
    );
    await schulungErinnerungen(t.deps, am(5, 18));
    await schulungErinnerungen(t.deps, am(5, 19));
    await schulungErinnerungen(t.deps, am(6, 18));
    expect(t.gesendet).toEqual([
      {
        subs: ['z'],
        art: 'schulungen.unbestaetigt',
        titel: 'Schulung nicht bestätigt',
        text: 'Noch nicht bestätigt (Hygiene, 01.12.2026): anna, berta, carl und 2 weitere',
        url: '/app/kalender/events/e1',
        dedupeSchluessel: 'schulung-offen:1',
      },
    ]);
  });

  it('falls back to the holders of schulungen:verwalten without a Zuständigkeit', async () => {
    const t = await aufbau(false);
    await t.store.abschliessen(t.terminId, { teilnehmende: ['a'] }, 'z', ABSCHLUSS);
    await schulungErinnerungen(t.deps, am(5, 18));
    expect(t.deps.posten.inhaberMitRecht).toHaveBeenCalledWith(
      'schulungen:verwalten',
      '2026-12-08',
    );
    expect(t.gesendet).toHaveLength(1);
    expect(t.gesendet[0]).toMatchObject({ subs: ['v'], art: 'schulungen.unbestaetigt' });
  });

  it('sends nothing once everybody has answered', async () => {
    const t = await aufbau();
    await t.store.abschliessen(t.terminId, { teilnehmende: ['a', 'b'] }, 'z', ABSCHLUSS);
    await t.store.antworten(t.terminId, 'a', true, ABSCHLUSS);
    await t.store.antworten(t.terminId, 'b', false, ABSCHLUSS);
    for (const tag of [1, 2, 3, 4, 5]) await schulungErinnerungen(t.deps, am(tag, 18));
    expect(t.gesendet).toHaveLength(0);
  });

  it('counts the days from each entry: a Nachtrag has its own reminders', async () => {
    const t = await aufbau();
    await t.store.abschliessen(t.terminId, { teilnehmende: ['a'] }, 'z', ABSCHLUSS);
    await t.store.nachtragen(t.terminId, { teilnehmende: ['c'] }, 'z', am(2, 10));
    await schulungErinnerungen(t.deps, am(3, 18));
    expect(t.gesendet.map((s) => [s.subs, s.dedupeSchluessel])).toEqual([
      [['a'], 'schulung-bestaetigen:1:a:2026-12-06'],
      [['c'], 'schulung-bestaetigen:2:c:2026-12-06'],
    ]);
    // day 5 of the Abschluss, day 3 of the Nachtrag
    await schulungErinnerungen(t.deps, am(5, 18));
    expect(t.gesendet.slice(2).map((s) => [s.art, s.dedupeSchluessel])).toEqual([
      ['schulungen.unbestaetigt', 'schulung-offen:1'],
      ['schulungen.bestaetigen', 'schulung-bestaetigen:2:c:2026-12-08'],
    ]);
    expect(t.gesendet[2]!.text).toContain('anna');
    expect(t.gesendet[2]!.text).not.toContain('carl');
  });
});
