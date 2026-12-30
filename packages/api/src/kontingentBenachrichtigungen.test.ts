import { describe, expect, it } from 'vitest';
import type { EventDto } from '@c4/shared';
import { createBenachrichtigungen } from './benachrichtigungen';
import { createFakeBenachrichtigungenStore } from './benachrichtigungen.fake';
import {
  abschlussStufe,
  abschliessenText,
  finanzenText,
  kontingenteAbschliessen,
  kontingenteFinanzen,
} from './kontingentBenachrichtigungen';
import type { KontingentMitStand, KontingentUebersichtZeile } from './kontingente';

const SUBS = ['a', 'b', 'c', 'v', 'f1', 'f2'];

const person = (sub: string) => ({ art: 'mitglied' as const, sub });
const schicht = (ende: string, subs: string[]) => ({
  ende,
  dienste: subs.map((s) => ({ person: person(s) })),
});

function event(extra: Record<string, unknown> = {}): EventDto {
  return {
    id: 'e1',
    anzeigeTitel: 'Barabend',
    abgesagt: false,
    // 18:00-23:00 Berlin (CEST) on 2026-06-15.
    beginn: '2026-06-15T16:00:00Z',
    ende: '2026-06-15T21:00:00Z',
    verantwortlich: null,
    schichten: [schicht('2026-06-15T21:00:00Z', ['a'])],
    ...extra,
  } as unknown as EventDto;
}

const kontingent = (
  id: string,
  extra: {
    sub?: string;
    extern?: string;
    abschluss?: unknown;
    entwurf?: string | null;
    rechnung?: { id: string; nummer: string };
  } = {},
): KontingentMitStand =>
  ({
    row: { id, mitgliedSub: extra.sub ?? null, externName: extra.extern ?? null },
    stand: { abschluss: extra.abschluss ?? null },
    rechnungsentwurfId: extra.entwurf ?? null,
    rechnung: extra.rechnung ?? null,
  }) as unknown as KontingentMitStand;

function setup(opts: {
  events?: EventDto[];
  kontingente?: Record<string, KontingentMitStand[]>;
  uebersicht?: () => KontingentUebersichtZeile[];
}) {
  const fake = createFakeBenachrichtigungenStore(() =>
    SUBS.map((sub) => ({ sub, status: 'mitglied' as const })),
  );
  const versendet: { endpoint: string; titel: string; text: string; url: string }[] = [];
  const b = createBenachrichtigungen({
    store: fake.store,
    sender: async (abo, n) => {
      versendet.push({ endpoint: abo.endpoint, titel: n.titel, text: n.text, url: n.url });
      return 'ok';
    },
  });
  const events = opts.events ?? [];
  let fuerEventAufrufe = 0;
  const deps = {
    kalender: { events: async () => events },
    kontingente: {
      fuerEvent: async (id: string) => {
        fuerEventAufrufe += 1;
        return opts.kontingente?.[id] ?? [];
      },
      uebersicht: async () => opts.uebersicht?.() ?? [],
    },
    namen: async (subs: string[]) => new Map(subs.map((s) => [s, `user-${s}`])),
    posten: { inhaberMitRecht: async () => ['f1'] },
    rechteUeberlassungen: { empfaengerMitRecht: async () => ['f2'] },
    userAdmin: { rollen: async () => new Map<string, string[]>() },
  };
  const abos = () =>
    Promise.all(
      SUBS.map((sub) =>
        fake.store.aboSpeichern(sub, {
          endpoint: `https://push.example/${sub}`,
          keys: { p256dh: 'p', auth: 'a' },
        }),
      ),
    );
  return {
    ...fake,
    versendet,
    abos,
    fuerEventAufrufe: () => fuerEventAufrufe,
    abschliessen: (jetzt: string) => kontingenteAbschliessen(b, deps, new Date(jetzt)),
    finanzen: (jetzt: string) => kontingenteFinanzen(b, deps, new Date(jetzt)),
    empfaenger: () => versendet.map((v) => v.endpoint.split('/').pop()).sort(),
  };
}

describe('abschlussStufe', () => {
  const ende = new Date('2026-06-15T21:00:00Z'); // 23:00 Berlin
  it('is null before the end', () => {
    expect(abschlussStufe(ende, new Date('2026-06-15T20:59:00Z'))).toBeNull();
  });
  it('is ende from the end until the day after at 12:00', () => {
    expect(abschlussStufe(ende, new Date('2026-06-15T21:00:00Z'))).toBe('ende');
    expect(abschlussStufe(ende, new Date('2026-06-16T09:59:00Z'))).toBe('ende');
  });
  it('is folgetag from 12:00 Berlin the day after, and not made up for ende', () => {
    expect(abschlussStufe(ende, new Date('2026-06-16T10:00:00Z'))).toBe('folgetag');
    expect(abschlussStufe(ende, new Date('2026-06-16T21:00:00Z'))).toBe('folgetag');
  });
  it('is null after the day after', () => {
    expect(abschlussStufe(ende, new Date('2026-06-16T22:00:00Z'))).toBeNull();
    expect(abschlussStufe(ende, new Date('2026-06-18T10:00:00Z'))).toBeNull();
  });
  it('treats an all-day event ending at midnight as ending the day before', () => {
    const ganztags = new Date('2026-06-15T22:00:00Z'); // 2026-06-16 00:00 Berlin
    expect(abschlussStufe(ganztags, new Date('2026-06-15T21:00:00Z'))).toBeNull();
    expect(abschlussStufe(ganztags, new Date('2026-06-15T22:00:00Z'))).toBe('ende');
    expect(abschlussStufe(ganztags, new Date('2026-06-16T10:00:00Z'))).toBe('folgetag');
    expect(abschlussStufe(ganztags, new Date('2026-06-17T08:00:00Z'))).toBeNull();
  });
  it('uses 12:00 Berlin in winter time too', () => {
    const winter = new Date('2026-12-14T23:00:00Z'); // 2026-12-15 00:00 Berlin
    expect(abschlussStufe(winter, new Date('2026-12-15T10:59:00Z'))).toBe('ende');
    expect(abschlussStufe(winter, new Date('2026-12-15T11:00:00Z'))).toBe('folgetag');
  });
});

describe('Texte', () => {
  it('words the closing reminder', () => {
    expect(abschliessenText('Barabend', 'ende', ['Anna', 'Müller'])).toBe(
      'Barabend ist vorbei: 2 Kontingente sind noch offen (Anna, Müller). Bitte abschließen.',
    );
    expect(abschliessenText('Barabend', 'folgetag', ['Anna'])).toBe(
      'Erinnerung zu Barabend: 1 Kontingent ist noch offen (Anna). Bitte abschließen.',
    );
    expect(abschliessenText('Barabend', 'ende', ['A', 'B', 'C', 'D', 'E'])).toBe(
      'Barabend ist vorbei: 5 Kontingente sind noch offen (A, B, C und 2 weitere). Bitte abschließen.',
    );
  });
  it('words the Finanzen notice', () => {
    expect(finanzenText(2, 1)).toBe(
      'Neu: 2 Kontingente noch offen, 1 per Rechnung ohne Rechnungsentwurf.',
    );
    expect(finanzenText(1, 0)).toBe('Neu: 1 Kontingent noch offen.');
    expect(finanzenText(0, 1)).toBe('Neu: 1 Kontingent per Rechnung ohne Rechnungsentwurf.');
    expect(finanzenText(0, 3)).toBe('Neu: 3 Kontingente per Rechnung ohne Rechnungsentwurf.');
  });
});

describe('kontingenteAbschliessen', () => {
  const NACH_ENDE = '2026-06-15T21:30:00Z';

  it('tells the last Schicht and the responsible member once, with a link to the single Kontingent', async () => {
    const t = setup({
      events: [
        event({
          verantwortlich: person('v'),
          schichten: [
            schicht('2026-06-15T19:00:00Z', ['b']),
            schicht('2026-06-15T21:00:00Z', ['a', 'c']),
            schicht('2026-06-15T21:00:00Z', ['a', 'v']),
          ],
        }),
      ],
      kontingente: {
        e1: [
          kontingent('k1', { sub: 'b' }),
          kontingent('k2', { abschluss: { art: 'bar_bezahlt' } }),
        ],
      },
    });
    await t.abos();
    await t.abschliessen(NACH_ENDE);
    expect(t.empfaenger()).toEqual(['a', 'c', 'v']);
    expect(t.versendet[0]).toMatchObject({
      titel: 'Kontingent abschließen',
      text: 'Barabend ist vorbei: 1 Kontingent ist noch offen (user-b). Bitte abschließen.',
      url: '/app/kalender/events/e1/kontingente/k1',
    });
    await t.abschliessen('2026-06-15T21:35:00Z');
    expect(t.versendet).toHaveLength(3);
  });

  it('links to the event with several open Kontingente and names externals', async () => {
    const t = setup({
      events: [event()],
      kontingente: {
        e1: [kontingent('k1', { sub: 'b' }), kontingent('k2', { extern: 'Getränke Müller' })],
      },
    });
    await t.abos();
    await t.abschliessen(NACH_ENDE);
    expect(t.versendet[0]).toMatchObject({
      text: 'Barabend ist vorbei: 2 Kontingente sind noch offen (user-b, Getränke Müller). Bitte abschließen.',
      url: '/app/kalender/events/e1',
    });
  });

  it('sends nothing before the end, and nothing when all are closed', async () => {
    const t = setup({
      events: [event()],
      kontingente: { e1: [kontingent('k1', { abschluss: { art: 'bar_bezahlt' } })] },
    });
    await t.abos();
    await t.abschliessen('2026-06-15T20:00:00Z');
    expect(t.fuerEventAufrufe()).toBe(0);
    await t.abschliessen(NACH_ENDE);
    expect(t.versendet).toHaveLength(0);
    // The stage is marked, later runs don't query the Kontingente again.
    await t.abschliessen('2026-06-15T21:35:00Z');
    expect(t.fuerEventAufrufe()).toBe(1);
  });

  it('sends nothing for a cancelled event or without recipients', async () => {
    const t = setup({
      events: [event({ abgesagt: true }), event({ id: 'e2', schichten: [] })],
      kontingente: { e1: [kontingent('k1')], e2: [kontingent('k2')] },
    });
    await t.abos();
    await t.abschliessen(NACH_ENDE);
    expect(t.versendet).toHaveLength(0);
  });

  it('reminds again the next day from 12:00, once, and not made up for the end stage', async () => {
    const t = setup({ events: [event()], kontingente: { e1: [kontingent('k1', { sub: 'b' })] } });
    await t.abos();
    await t.abschliessen('2026-06-16T09:00:00Z');
    expect(t.versendet).toHaveLength(1);
    await t.abschliessen('2026-06-16T10:00:00Z');
    expect(t.versendet).toHaveLength(2);
    expect(t.versendet[1]?.text).toContain('Erinnerung zu Barabend');
    await t.abschliessen('2026-06-16T11:00:00Z');
    expect(t.versendet).toHaveLength(2);
  });

  it('goes straight to the Folgetag reminder when the end stage was missed, then stops', async () => {
    const t = setup({ events: [event()], kontingente: { e1: [kontingent('k1')] } });
    await t.abos();
    await t.abschliessen('2026-06-16T11:00:00Z');
    expect(t.versendet).toHaveLength(1);
    expect(t.versendet[0]?.text).toContain('Erinnerung zu');
    await t.abschliessen('2026-06-17T09:00:00Z');
    expect(t.versendet).toHaveLength(1);
  });

  it('reports a moved event again (the end is part of the key)', async () => {
    const t = setup({ events: [event()], kontingente: { e1: [kontingent('k1')] } });
    await t.abos();
    await t.abschliessen(NACH_ENDE);
    expect(t.versendet).toHaveLength(1);
    const t2 = setup({
      events: [event({ ende: '2026-06-15T20:00:00Z' })],
      kontingente: { e1: [kontingent('k1')] },
    });
    await t2.abos();
    await t2.abschliessen(NACH_ENDE);
    expect(t2.versendet).toHaveLength(1);
  });
});

describe('kontingenteFinanzen', () => {
  const zeile = (
    id: string,
    extra: {
      ende?: string;
      abschluss?: unknown;
      entwurf?: string | null;
      rechnung?: { id: string; nummer: string };
    } = {},
  ): KontingentUebersichtZeile =>
    ({
      ...kontingent(id, extra),
      event: { ende: new Date(extra.ende ?? '2026-06-14T21:00:00Z') },
    }) as unknown as KontingentUebersichtZeile;
  // 10:00 Berlin (CEST).
  const TAG1 = '2026-06-15T08:00:00Z';
  const TAG2 = '2026-06-16T08:00:00Z';

  it('sends nothing before 9:00 Berlin time', async () => {
    const t = setup({ uebersicht: () => [zeile('k1')] });
    await t.abos();
    await t.finanzen('2026-06-15T06:59:00Z');
    expect(t.versendet).toHaveLength(0);
    await t.finanzen('2026-06-15T07:00:00Z');
    expect(t.empfaenger()).toEqual(['f1', 'f2']);
  });

  it('reminds again after the Rechnung was reversed', async () => {
    let stornierteRechnungen = 0;
    const t = setup({
      uebersicht: () => [
        { ...zeile('k1', { abschluss: { id: 'a1', art: 'rechnung' } }), stornierteRechnungen },
      ],
    });
    await t.abos();
    await t.finanzen(TAG1);
    expect(t.versendet).toHaveLength(2);
    stornierteRechnungen = 1;
    await t.finanzen(TAG2);
    expect(t.versendet).toHaveLength(4);
  });

  it('reports open and Rechnung-without-Entwurf Kontingente once, only new ones', async () => {
    const liste = [
      zeile('k1'),
      zeile('k2'),
      zeile('k3', { abschluss: { id: 'a3', art: 'rechnung' } }),
      zeile('k4', { abschluss: { id: 'a4', art: 'rechnung' }, entwurf: 'r4' }),
      zeile('k5', { abschluss: { id: 'a5', art: 'bar_bezahlt' } }),
      // Already issued: nothing to remind about.
      zeile('k7', {
        abschluss: { id: 'a7', art: 'rechnung' },
        rechnung: { id: 'r7', nummer: 'RE-2026-0007' },
      }),
      zeile('k6', { ende: '2026-06-30T09:00:00Z' }), // event not over yet
    ];
    const t = setup({ uebersicht: () => liste });
    await t.abos();
    await t.finanzen(TAG1);
    expect(t.versendet.map((v) => v.text)).toEqual([
      'Neu: 2 Kontingente noch offen, 1 per Rechnung ohne Rechnungsentwurf.',
      'Neu: 2 Kontingente noch offen, 1 per Rechnung ohne Rechnungsentwurf.',
    ]);
    expect(t.versendet[0]).toMatchObject({
      titel: 'Getränke-Kontingente',
      url: '/app/finanzen/kontingente',
    });
    // Same day: day marker. Next day without new ones: no push.
    await t.finanzen('2026-06-15T12:00:00Z');
    await t.finanzen(TAG2);
    expect(t.versendet).toHaveLength(2);
  });

  it('reports a new Kontingent on the next day and a new Abschluss after a Storno', async () => {
    let liste = [zeile('k1')];
    const t = setup({ uebersicht: () => liste });
    await t.abos();
    await t.finanzen(TAG1);
    liste = [zeile('k1'), zeile('k2')];
    await t.finanzen(TAG2);
    expect(t.versendet.map((v) => v.text)).toEqual([
      'Neu: 1 Kontingent noch offen.',
      'Neu: 1 Kontingent noch offen.',
      'Neu: 1 Kontingent noch offen.',
      'Neu: 1 Kontingent noch offen.',
    ]);
    liste = [zeile('k1', { abschluss: { id: 'neu', art: 'rechnung' } }), zeile('k2')];
    await t.finanzen('2026-06-17T08:00:00Z');
    expect(t.versendet.at(-1)?.text).toBe('Neu: 1 Kontingent per Rechnung ohne Rechnungsentwurf.');
  });

  it('sends nothing without anything new, but marks the day', async () => {
    const t = setup({ uebersicht: () => [] });
    await t.abos();
    await t.finanzen(TAG1);
    expect(t.versendet).toHaveLength(0);
  });
});
