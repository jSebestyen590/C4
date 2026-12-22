import { describe, expect, it } from 'vitest';
import {
  pruefeSchulungsKette,
  schulungsExportZeile,
  type EventDto,
  type MeineSchulungenDto,
  type SchulungDetailDto,
  type SchulungDto,
  type UmfrageDetailDto,
} from '@c4/shared';
import { makeApp, bearer } from '../test/appTestHelfer';

const json = (token: string, method: string, body?: unknown) => ({
  method,
  headers: { ...bearer(token), 'content-type': 'application/json' },
  ...(body !== undefined && { body: JSON.stringify(body) }),
});

const profil = {
  vorname: 'A',
  nachname: 'B',
  anrede: 'neutral' as const,
  kontaktkanaele: null,
  discordName: null,
  adresse: null,
  telefon: null,
  ueberMich: null,
  profilbildKey: null,
  geburtsdatum: null,
  geburtstagImKalender: null,
  wohnheim: null,
};

const kategorieTeilnahme = {
  id: 'k1',
  name: 'Schulung',
  farbe: 'blue',
  art: 'teilnahme' as const,
  teilnahmeStatus: [],
  dauer: 'eintaegig' as const,
  protokoll: false,
  protokollArt: 'sitzung' as const,
  benutzt: false,
  archiviert: false,
};

const eventBody = {
  titel: 'Hygieneschulung',
  kategorieId: 'k1',
  beginn: '2026-06-05T17:00:00.000Z',
  ende: '2026-06-05T19:00:00.000Z',
  schichten: [],
  teilnahmeStatus: [],
};

/** Members a (admin), r, v, m2, m3 with profile; m2 (Posten) will be responsible. */
async function setup() {
  const t = makeApp();
  t.userAdmin.konten.mockResolvedValue(
    new Map(
      ['a', 'r', 'v', 'm2', 'm3'].map((sub) => [
        sub,
        { sub, kontoName: sub, username: `user-${sub}`, aktiviert: true, enabled: true },
      ]),
    ),
  );
  for (const sub of ['a', 'r', 'v', 'm2', 'm3']) await t.mitglieder.speichern(sub, profil);
  t.kalender.kategorien.mockResolvedValue([kategorieTeilnahme]);
  const anlegen = async (extra: Record<string, unknown> = {}) => {
    const res = await t.app.request(
      '/api/schulungen',
      json('admin-token', 'POST', {
        name: 'Hygiene',
        beschreibung: null,
        gueltigkeitMonate: 24,
        ...extra,
      }),
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  };
  /** Gives m2 the Posten responsible for the Schulung. */
  const zustaendig = async (schulungId: string) => {
    const p = (await (
      await t.app.request('/api/posten', json('vorstand-token', 'POST', { name: 'Hygiene-Posten' }))
    ).json()) as { id: string };
    await t.app.request(
      `/api/posten/${p.id}/besetzungen`,
      json('vorstand-token', 'POST', { mitgliedSub: 'm2', start: '2020-01-01' }),
    );
    const res = await t.app.request(
      `/api/schulungen/${schulungId}/zustaendigkeiten`,
      json('admin-token', 'POST', { postenId: p.id, startDatum: '2020-01-01', endDatum: null }),
    );
    expect(res.status).toBe(201);
    return p.id;
  };
  /** Creates a Termin (event e1 began an hour ago) as m2 / admin. */
  const termin = async (schulungId: string, token = 'admin-token') => {
    const res = await t.app.request(
      '/api/kalender/events',
      json(token, 'POST', { ...eventBody, schulungId }),
    );
    expect(res.status).toBe(201);
    t.schulungEvents.set('e1', {
      id: 'e1',
      beginn: new Date(Date.now() - 3600_000),
      abgesagt: false,
      titel: 'Hygieneschulung',
    });
    const detail = (await (
      await t.app.request(`/api/schulungen/${schulungId}`, json('admin-token', 'GET'))
    ).json()) as SchulungDetailDto;
    return detail.termine[0]!.id;
  };
  const abschliessen = (terminId: string, teilnehmende: string[], token = 'admin-token') =>
    t.app.request(
      `/api/schulungen/termine/${terminId}/abschluss`,
      json(token, 'POST', { teilnehmende }),
    );
  const antwort = (terminId: string, token: string, teilgenommen: boolean) =>
    t.app.request(
      `/api/schulungen/termine/${terminId}/antwort`,
      json(token, 'PUT', { teilgenommen }),
    );
  return { ...t, anlegen, zustaendig, termin, abschliessen, antwort };
}

describe('schulungen: Schulungen und Zuständigkeiten', () => {
  it('lets only schulungen:verwalten write; name must be unique', async () => {
    const t = await setup();
    const body = { name: 'Hygiene', beschreibung: null, gueltigkeitMonate: 24 };
    expect(
      (await t.app.request('/api/schulungen', json('member-token', 'POST', body))).status,
    ).toBe(403);
    const id = await t.anlegen();
    const doppelt = await t.app.request('/api/schulungen', json('admin-token', 'POST', body));
    expect(doppelt.status).toBe(409);
    expect(((await doppelt.json()) as { error: string }).error).toMatch(/Namen/);
    expect(
      (await t.app.request(`/api/schulungen/${id}`, json('member-token', 'PUT', body))).status,
    ).toBe(403);
    expect(
      (
        await t.app.request(
          '/api/schulungen',
          json('admin-token', 'POST', { ...body, gueltigkeitMonate: 0 }),
        )
      ).status,
    ).toBe(400);
  });

  it('shows the list to everybody, Fälligkeitszahlen only where the caller manages', async () => {
    const t = await setup();
    const id = await t.anlegen();
    await t.zustaendig(id);
    const liste = async (token: string) =>
      (await (await t.app.request('/api/schulungen', json(token, 'GET'))).json()) as SchulungDto[];
    const admin = (await liste('admin-token'))[0]!;
    expect(admin.darfVerwalten).toBe(true);
    expect(admin.zustaendigerPosten?.name).toBe('Hygiene-Posten');
    expect(admin.faellig?.nie).toBe(5);
    expect((await liste('reader-token'))[0]).toMatchObject({ faellig: null, darfVerwalten: false });
    // m2 holds the responsible Posten
    expect((await liste('member-token'))[0]).toMatchObject({ darfVerwalten: true });
  });

  it('keeps Zuständigkeiten without overlap and archives instead of deleting once there are Termine', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const postenId = await t.zustaendig(id);
    const ueberlappt = await t.app.request(
      `/api/schulungen/${id}/zustaendigkeiten`,
      json('admin-token', 'POST', { postenId, startDatum: '2025-01-01', endDatum: null }),
    );
    expect(ueberlappt.status).toBe(409);
    expect(
      (
        await t.app.request(
          `/api/schulungen/${id}/zustaendigkeiten`,
          json('admin-token', 'POST', {
            postenId: 'gibt-es-nicht',
            startDatum: '2019-01-01',
            endDatum: '2019-12-31',
          }),
        )
      ).status,
    ).toBe(400);
    await t.termin(id);
    const loeschen = await t.app.request(`/api/schulungen/${id}`, json('admin-token', 'DELETE'));
    expect(loeschen.status).toBe(409);
    expect(
      (
        await t.app.request(
          `/api/schulungen/${id}/archiv`,
          json('admin-token', 'PUT', { archiviert: true }),
        )
      ).status,
    ).toBe(200);
    const archiv = await t.app.request('/api/schulungen', json('admin-token', 'GET'));
    expect(await archiv.json()).toEqual([]);
    const mitArchiv = await t.app.request('/api/schulungen?archiv=1', json('admin-token', 'GET'));
    expect(((await mitArchiv.json()) as SchulungDto[]).length).toBe(1);
  });

  it('deletes a Schulung without Termine', async () => {
    const t = await setup();
    const id = await t.anlegen();
    expect(
      (await t.app.request(`/api/schulungen/${id}`, json('admin-token', 'DELETE'))).status,
    ).toBe(200);
    expect((await t.app.request(`/api/schulungen/${id}`, json('admin-token', 'GET'))).status).toBe(
      404,
    );
  });
});

describe('schulungen: Termin anlegen', () => {
  it('lets the responsible Posten holder create a Termin, others not', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const body = { ...eventBody, schulungId: id, schulungEinladenMonate: 6 };
    expect(
      (await t.app.request('/api/kalender/events', json('member-token', 'POST', body))).status,
    ).toBe(403);
    await t.zustaendig(id);
    const res = await t.app.request('/api/kalender/events', json('member-token', 'POST', body));
    expect(res.status).toBe(201);
    const detail = (await (
      await t.app.request(`/api/schulungen/${id}`, json('member-token', 'GET'))
    ).json()) as SchulungDetailDto;
    expect(detail.termine).toHaveLength(0); // the event is not known to the fake yet
    expect(t.kalender.eventAnlegen).toHaveBeenLastCalledWith(
      expect.objectContaining({ schulungId: id }),
      'm2',
      { schulungId: id, einladenMonate: 6 },
    );
  });

  it('needs a participation Kategorie, a known and active Schulung', async () => {
    const t = await setup();
    const id = await t.anlegen();
    t.kalender.kategorien.mockResolvedValue([
      { ...kategorieTeilnahme, art: 'dienste', teilnahmeStatus: null },
    ]);
    const falsch = await t.app.request(
      '/api/kalender/events',
      json('admin-token', 'POST', { ...eventBody, schulungId: id }),
    );
    expect(falsch.status).toBe(400);
    t.kalender.kategorien.mockResolvedValue([kategorieTeilnahme]);
    const unbekannt = await t.app.request(
      '/api/kalender/events',
      json('admin-token', 'POST', { ...eventBody, schulungId: crypto.randomUUID() }),
    );
    expect(unbekannt.status).toBe(400);
    await t.app.request(
      `/api/schulungen/${id}/archiv`,
      json('admin-token', 'PUT', { archiviert: true }),
    );
    const archiviert = await t.app.request(
      '/api/kalender/events',
      json('admin-token', 'POST', { ...eventBody, schulungId: id }),
    );
    expect(archiviert.status).toBe(400);
  });

  it('keeps plain events to events:verwalten', async () => {
    const t = await setup();
    expect(
      (await t.app.request('/api/kalender/events', json('member-token', 'POST', eventBody))).status,
    ).toBe(403);
  });
});

describe('schulungen: Abschluss, Antwort, Fälligkeit', () => {
  it('runs Abschluss -> Antwort -> valid Nachweis', async () => {
    const t = await setup();
    const id = await t.anlegen();
    await t.zustaendig(id);
    const terminId = await t.termin(id, 'member-token');

    // only the responsible / managers may close
    expect((await t.abschliessen(terminId, ['m3'], 'reader-token')).status).toBe(403);
    // an empty list is invalid
    expect((await t.abschliessen(terminId, [])).status).toBe(400);
    // unknown member
    expect((await t.abschliessen(terminId, ['gibt-es-nicht'])).status).toBe(400);

    const ok = await t.abschliessen(terminId, ['m3', 'r'], 'member-token');
    expect(ok.status).toBe(200);
    const ergebnis = (await ok.json()) as { seq: number; datum: string; gueltigBis: string };
    expect(ergebnis.seq).toBe(1);
    expect(ergebnis.gueltigBis > ergebnis.datum).toBe(true);
    // closing twice
    expect((await t.abschliessen(terminId, ['m3'])).status).toBe(409);

    // open confirmation, no valid Nachweis yet
    const meineOffen = (await (
      await t.app.request('/api/schulungen/meine', json('member-token', 'GET'))
    ).json()) as MeineSchulungenDto;
    expect(meineOffen.offen).toEqual([]); // m2 is not listed
    // m2 (responsible) answers: not on the list -> 403
    expect((await t.antwort(terminId, 'member-token', true)).status).toBe(403);
    // r is not allowed for others; r confirms
    const rOffen = (await (
      await t.app.request('/api/schulungen/meine', json('reader-token', 'GET'))
    ).json()) as MeineSchulungenDto;
    expect(rOffen.offen).toHaveLength(1);
    expect(rOffen.schulungen[0]!.zustand).toBe('nie');
    const bestaetigt = await t.antwort(terminId, 'reader-token', true);
    expect(bestaetigt.status).toBe(200);
    expect((await t.antwort(terminId, 'reader-token', false)).status).toBe(409);
    const rNach = (await (
      await t.app.request('/api/schulungen/meine', json('reader-token', 'GET'))
    ).json()) as MeineSchulungenDto;
    expect(rNach.offen).toEqual([]);
    expect(rNach.schulungen[0]).toMatchObject({
      zustand: 'gueltig',
      gueltigBis: ergebnis.gueltigBis,
    });

    // m3 declines: still no Nachweis
    expect((await t.antwort(terminId, 'admin-token', true)).status).toBe(403);

    // Fälligkeiten (admin): r valid, m3 open, rest never
    const detail = (await (
      await t.app.request(`/api/schulungen/${id}`, json('admin-token', 'GET'))
    ).json()) as SchulungDetailDto;
    const von = (sub: string) => detail.faelligkeiten!.find((f) => f.mitglied.sub === sub)!;
    expect(von('r')).toMatchObject({
      zustand: 'gueltig',
      gueltigBis: ergebnis.gueltigBis,
      offen: 0,
    });
    expect(von('m3')).toMatchObject({ zustand: 'nie', offen: 1 });
    expect(von('r').mitglied.username).toBe('user-r');
    expect(detail.termine[0]).toMatchObject({
      abgeschlossen: true,
      bestaetigt: 1,
      offen: 1,
      abgelehnt: 0,
    });
    // a plain member does not see them
    const fremd = (await (
      await t.app.request(`/api/schulungen/${id}`, json('reader-token', 'GET'))
    ).json()) as SchulungDetailDto;
    expect(fremd.faelligkeiten).toBeNull();
    expect(fremd.termine[0]!.offen).toBeNull();

    // the chain stays valid
    const kette = await pruefeSchulungsKette(t.schulungenFake.eintraege);
    expect(kette.fehler).toEqual([]);
    expect(t.schulungenFake.eintraege.map((e) => e.typ)).toEqual(['abschluss', 'bestaetigung']);
  });

  it('refuses Abschluss before the start and for cancelled events', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const terminId = await t.termin(id);
    t.schulungEvents.set('e1', {
      id: 'e1',
      beginn: new Date(Date.now() + 3600_000),
      abgesagt: false,
      titel: 'x',
    });
    expect((await t.abschliessen(terminId, ['m3'])).status).toBe(409);
    t.schulungEvents.set('e1', {
      id: 'e1',
      beginn: new Date(Date.now() - 3600_000),
      abgesagt: true,
      titel: 'x',
    });
    expect((await t.abschliessen(terminId, ['m3'])).status).toBe(409);
  });

  it('does not accept deactivated members as participants and lets them not answer', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const terminId = await t.termin(id);
    await t.mitglieder.deaktiviertSetzen('m3', true);
    expect((await t.abschliessen(terminId, ['m3'])).status).toBe(400);
    expect((await t.abschliessen(terminId, ['r'])).status).toBe(200);
    await t.mitglieder.deaktiviertSetzen('r', true);
    // the auth layer already blocks deactivated callers
    expect((await t.antwort(terminId, 'reader-token', true)).status).toBe(403);
  });

  it('lets every not deactivated member take part, also EMs, but only active ones count as due', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const terminId = await t.termin(id);
    await t.mitglieder.statusSetzen('m3', 'em');
    expect((await t.abschliessen(terminId, ['m3'])).status).toBe(200);
    expect((await t.antwort(terminId, 'member-token', true)).status).not.toBe(400);
    const stand = await t.schulungenFake.store.stand(id);
    expect(stand.map((z) => z.sub)).not.toContain('m3');
  });

  it('adds forgotten participants (Nachtrag) with the same Datum and gueltigBis', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const terminId = await t.termin(id);
    const nachtrag = (subs: string[]) =>
      t.app.request(
        `/api/schulungen/termine/${terminId}/nachtrag`,
        json('admin-token', 'POST', { teilnehmende: subs }),
      );
    expect((await nachtrag(['m3'])).status).toBe(409); // not closed yet
    const abschluss = (await (await t.abschliessen(terminId, ['r'])).json()) as {
      datum: string;
      gueltigBis: string;
    };
    expect((await nachtrag(['r'])).status).toBe(409); // already listed
    const ok = await nachtrag(['m3']);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      datum: abschluss.datum,
      gueltigBis: abschluss.gueltigBis,
    });
    expect((await t.antwort(terminId, 'member-token', true)).status).toBe(403);
    expect((await t.antwort(terminId, 'admin-token', true)).status).toBe(403);
    const eintraege = t.schulungenFake.eintraege;
    expect(eintraege.map((e) => e.typ)).toEqual(['abschluss', 'nachtrag']);
    expect(await pruefeSchulungsKette(eintraege)).toMatchObject({ fehler: [], anzahl: 2 });
  });

  it('proposes whom to invite', async () => {
    const t = await setup();
    const id = await t.anlegen({ gueltigkeitMonate: 12 });
    const terminId = await t.termin(id);
    await t.abschliessen(terminId, ['r']);
    await t.antwort(terminId, 'reader-token', true);
    const vorschlag = async (datum: string, monate: number, token = 'admin-token') =>
      t.app.request(
        `/api/schulungen/${id}/einladungsvorschlag?datum=${datum}&monate=${monate}`,
        json(token, 'GET'),
      );
    const heute = new Date().toISOString().slice(0, 10);
    const jetzt = (await (await vorschlag(heute, 4)).json()) as { subs: string[] };
    expect(jetzt.subs.sort()).toEqual(['a', 'm2', 'm3', 'v']);
    const spaeter = (await (
      await vorschlag(`${Number(heute.slice(0, 4)) + 1}-12-01`, 4)
    ).json()) as { subs: string[] };
    expect(spaeter.subs).toContain('r');
    // EMs only on request, and only with a confirmed Nachweis
    await t.mitglieder.statusSetzen('m3', 'em');
    await t.mitglieder.statusSetzen('r', 'em');
    const mitEm = async (datum: string) =>
      (
        (await (
          await t.app.request(
            `/api/schulungen/${id}/einladungsvorschlag?datum=${datum}&monate=4&em=1`,
            json('admin-token', 'GET'),
          )
        ).json()) as { subs: string[] }
      ).subs;
    const ohne = (await (await vorschlag(heute, 4)).json()) as { subs: string[] };
    expect(ohne.subs).not.toContain('m3');
    expect(await mitEm(heute)).not.toContain('m3'); // EM without Nachweis
    expect(await mitEm(heute)).not.toContain('r'); // Nachweis still valid for > 4 months
    expect(await mitEm(`${Number(heute.slice(0, 4)) + 1}-12-01`)).toContain('r');
    expect((await vorschlag(heute, 4, 'reader-token')).status).toBe(403);
    expect((await vorschlag('kein-datum', 4)).status).toBe(400);
  });
});

describe('schulungen: Event-Regeln und Event-Abschnitt', () => {
  const eventDto = (extra: Partial<EventDto> = {}) =>
    ({
      id: 'e1',
      titel: 'Hygieneschulung',
      anzeigeTitel: 'Hygieneschulung',
      beschreibung: null,
      kategorie: null,
      art: 'teilnahme',
      dauer: 'eintaegig',
      beginn: eventBody.beginn,
      ende: eventBody.ende,
      abgesagt: false,
      serie: null,
      bewertung: 'gruen',
      schichten: [],
      teilnahmeStatus: [],
      teilnahmen: [],
      ichNehmeTeil: null,
      meineTeilnahme: null,
      nichtVerfuegbar: [],
      ichBinNichtVerfuegbar: false,
      verantwortlich: null,
      imAbo: false,
      bilderOrdnerUrl: null,
      bilderOrdnerId: null,
      ...extra,
    }) as EventDto;

  it('blocks delete, absage, time and kind changes and Teilnahme after the Abschluss', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const terminId = await t.termin(id);
    t.kalender.event.mockResolvedValue(eventDto());
    // still open: normal event
    expect(
      (
        await t.app.request(
          '/api/kalender/events/e1/absage',
          json('admin-token', 'PUT', { abgesagt: true }),
        )
      ).status,
    ).toBe(200);
    await t.abschliessen(terminId, ['m3']);
    const meldung = async (res: Response) => ((await res.json()) as { error: string }).error;
    const del = await t.app.request('/api/kalender/events/e1', json('admin-token', 'DELETE'));
    expect(del.status).toBe(409);
    expect(await meldung(del)).toBe('Die Schulung ist abgeschlossen.');
    expect(
      (
        await t.app.request(
          '/api/kalender/events/e1/absage',
          json('admin-token', 'PUT', { abgesagt: true }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await t.app.request(
          '/api/kalender/events/e1/teilnahme',
          json('member-token', 'PUT', { teilnahme: true }),
        )
      ).status,
    ).toBe(409);
    const put = (patch: Record<string, unknown>) =>
      t.app.request(
        '/api/kalender/events/e1',
        json('admin-token', 'PUT', { ...eventBody, ...patch }),
      );
    expect(
      (await put({ beginn: '2026-06-06T17:00:00.000Z', ende: '2026-06-06T19:00:00.000Z' })).status,
    ).toBe(409);
    t.kalender.kategorien.mockResolvedValue([
      kategorieTeilnahme,
      { ...kategorieTeilnahme, id: 'k2', art: 'dienste', teilnahmeStatus: null },
    ]);
    expect((await put({ kategorieId: 'k2' })).status).toBe(409);
    // title and description stay editable
    expect((await put({ titel: 'Neuer Titel', beschreibung: 'Text' })).status).toBe(200);
  });

  it('adds the Schulung section to the event detail', async () => {
    const t = await setup();
    const id = await t.anlegen();
    const terminId = await t.termin(id);
    t.kalender.event.mockResolvedValue(eventDto());
    const holen = async (token: string) =>
      (
        (await (
          await t.app.request('/api/kalender/events/e1', json(token, 'GET'))
        ).json()) as EventDto
      ).schulung!;
    const vorher = await holen('admin-token');
    expect(vorher).toMatchObject({
      schulungName: 'Hygiene',
      abgeschlossen: false,
      darfVerwalten: true,
      meineAntwort: null,
      teilnehmende: [],
    });
    await t.abschliessen(terminId, ['m3', 'r']);
    const admin = await holen('admin-token');
    expect(admin.abgeschlossen).toBe(true);
    expect(admin.gueltigBis).not.toBeNull();
    expect(admin.teilnehmende?.map((x) => [x.mitglied.username, x.antwort]).sort()).toEqual([
      ['user-m3', 'offen'],
      ['user-r', 'offen'],
    ]);
    const r = await holen('reader-token');
    expect(r).toMatchObject({ darfVerwalten: false, meineAntwort: 'offen', teilnehmende: null });
    await t.antwort(terminId, 'reader-token', false);
    expect((await holen('reader-token')).meineAntwort).toBe('abgelehnt');
    expect((await holen('member-token')).meineAntwort).toBeNull();
  });

  it('removes nothing but the link when an open Termin loses its event (plain event otherwise)', async () => {
    const t = await setup();
    const id = await t.anlegen();
    await t.termin(id);
    t.kalender.event.mockResolvedValue(eventDto());
    expect(
      (await t.app.request('/api/kalender/events/e1', json('admin-token', 'DELETE'))).status,
    ).toBe(200);
  });
});

describe('schulungen: Kette prüfen', () => {
  type Kette = {
    ok: boolean;
    anzahl: number;
    zaehlerPasst: boolean;
    archivEingerichtet: boolean;
    exporte: number;
    anker: number;
    nichtExportiert: number;
    fehler: { seq: number; art: string; schluessel?: string }[];
  };
  const kette = async (t: Awaited<ReturnType<typeof setup>>, token = 'admin-token') =>
    t.app.request('/api/schulungen/kette', json(token, 'GET'));

  /** An Abschluss with one answer: entries 1 and 2. */
  const mitEintraegen = async () => {
    const t = await setup();
    const id = await t.anlegen();
    const terminId = await t.termin(id);
    await t.abschliessen(terminId, ['m3', 'r']);
    await t.antwort(terminId, 'reader-token', true);
    return t;
  };

  it('is only for schulungen:verwalten (also not for the responsible Posten holder)', async () => {
    const t = await setup();
    const id = await t.anlegen();
    await t.zustaendig(id);
    expect((await kette(t, 'reader-token')).status).toBe(403);
    expect((await kette(t, 'member-token')).status).toBe(403);
    expect((await kette(t)).status).toBe(200);
  });

  it('accepts a matching archive and counts what is not exported yet', async () => {
    const t = await mitEintraegen();
    const e1 = t.schulungenFake.eintraege[0]!;
    t.archivObjekte.set('schulungen/export/2027-01-07-0-1.jsonl', [
      schulungsExportZeile(e1) + '\n',
    ]);
    t.archivObjekte.set('schulungen/anker/2027-01-07-1.json', [
      JSON.stringify({ bis_seq: 1, kopf_hash: e1.hash, erstellt_am: 'x' }),
    ]);
    // Finanzen objects are not mixed up with the Schulungen ones
    t.archivObjekte.set('export/2027-01-07.jsonl', ['kein json']);
    const dto = (await (await kette(t)).json()) as Kette;
    expect(dto).toMatchObject({
      ok: true,
      anzahl: 2,
      zaehlerPasst: true,
      archivEingerichtet: true,
      exporte: 1,
      anker: 1,
      nichtExportiert: 1,
      fehler: [],
    });
  });

  it('finds a manipulated line and a second version', async () => {
    const t = await mitEintraegen();
    const e1 = t.schulungenFake.eintraege[0]!;
    t.archivObjekte.set('schulungen/export/a.jsonl', [
      schulungsExportZeile(e1).replace('"schulung_name":"Hygiene"', '"schulung_name":"X"') + '\n',
    ]);
    t.archivObjekte.set('schulungen/anker/a.json', [
      JSON.stringify({ bis_seq: 1, kopf_hash: e1.hash, erstellt_am: 'x' }),
      JSON.stringify({ bis_seq: 1, kopf_hash: 'f'.repeat(64), erstellt_am: 'y' }),
    ]);
    const dto = (await (await kette(t)).json()) as Kette;
    expect(dto.ok).toBe(false);
    expect(dto.fehler.map((f) => f.art).sort()).toEqual([
      'anker',
      'archiv_abweichung',
      'archiv_ueberschrieben',
    ]);
  });

  it('accepts a second anchor version that differs only in erstellt_am', async () => {
    const t = await mitEintraegen();
    const e1 = t.schulungenFake.eintraege[0]!;
    t.archivObjekte.set('schulungen/anker/a-1.json', [
      JSON.stringify({ bis_seq: 1, kopf_hash: e1.hash, erstellt_am: 'x' }),
      JSON.stringify({ bis_seq: 1, kopf_hash: e1.hash, erstellt_am: 'y' }),
    ]);
    const dto = (await (await kette(t)).json()) as Kette;
    expect(dto.fehler).toEqual([]);
  });

  it('finds a tampered entry in the database', async () => {
    const t = await mitEintraegen();
    t.schulungenFake.eintraege[0]!.erstelltVon = 'jemand-anderes';
    const dto = (await (await kette(t)).json()) as Kette;
    expect(dto.ok).toBe(false);
    expect(dto.fehler).toContainEqual({ seq: 1, art: 'hash' });
  });

  it('answers 502 when the archive cannot be read', async () => {
    const t = await mitEintraegen();
    t.finanzarchiv.versionenAuflisten.mockRejectedValueOnce(new Error('S3'));
    expect((await kette(t)).status).toBe(502);
  });
});

describe('schulungen: Terminfindung', () => {
  const terminUmfrage = (schulungId: string, extra: Record<string, unknown> = {}) => ({
    titel: 'Hygieneschulung',
    beschreibung: null,
    endetAm: '2099-01-31',
    anonym: false,
    ergebnisse: 'sofort',
    pflicht: { status: [], posten: [], personen: ['m3'] },
    optional: { status: [], posten: [], personen: [] },
    erinnerungenPflicht: [],
    erinnerungenOptional: [],
    fragen: [
      {
        text: '',
        freitext: false,
        maxAntworten: null,
        optionen: [
          { text: '', termin: { datum: '2099-01-10', beginn: null, ende: null } },
          { text: '', termin: { datum: '2099-01-11', beginn: null, ende: null } },
        ],
      },
    ],
    termin: {
      kategorieId: 'k1',
      vorlageId: null,
      jeTermin: false,
      beginn: '19:00',
      ende: '21:00',
      bedarf: null,
    },
    schulung: { schulungId, einladenMonate: 6, em: false },
    ...extra,
  });
  const anlegenUmfrage = (t: Awaited<ReturnType<typeof setup>>, token: string, body: unknown) =>
    t.app.request('/api/umfragen', json(token, 'POST', body));
  const detail = async (t: Awaited<ReturnType<typeof setup>>, id: string, token: string) =>
    (await (
      await t.app.request(`/api/schulungen/${id}`, json(token, 'GET'))
    ).json()) as SchulungDetailDto;

  it('may be created by whoever manages the Schulung, for a participation Kategorie, no Vorlage', async () => {
    const t = await setup();
    const id = await t.anlegen();
    expect((await anlegenUmfrage(t, 'member-token', terminUmfrage(id))).status).toBe(403);
    await t.zustaendig(id);
    expect((await anlegenUmfrage(t, 'member-token', terminUmfrage(id))).status).toBe(201);
    expect((await anlegenUmfrage(t, 'admin-token', terminUmfrage(id))).status).toBe(201);
    expect(
      (await anlegenUmfrage(t, 'admin-token', terminUmfrage(crypto.randomUUID()))).status,
    ).toBe(400);
    const ohneTermin = await anlegenUmfrage(t, 'admin-token', {
      ...terminUmfrage(id),
      termin: null,
    });
    expect(ohneTermin.status).toBe(400);
    const mitVorlage = await anlegenUmfrage(
      t,
      'admin-token',
      terminUmfrage(id, {
        termin: {
          kategorieId: null,
          vorlageId: crypto.randomUUID(),
          jeTermin: false,
          beginn: null,
          ende: null,
          bedarf: null,
        },
      }),
    );
    expect(mitVorlage.status).toBe(400);
    t.kalender.kategorien.mockResolvedValue([
      { ...kategorieTeilnahme, art: 'dienste', teilnahmeStatus: null },
    ]);
    const dienste = await anlegenUmfrage(t, 'admin-token', {
      ...terminUmfrage(id),
      termin: {
        kategorieId: 'k1',
        vorlageId: null,
        jeTermin: false,
        beginn: '19:00',
        ende: '21:00',
        bedarf: { dienstformId: 'x', minimum: 1, wunsch: 2 },
      },
    });
    expect(dienste.status).toBe(400);
    t.kalender.kategorien.mockResolvedValue([kategorieTeilnahme]);
    await t.app.request(
      `/api/schulungen/${id}/archiv`,
      json('admin-token', 'PUT', { archiviert: true }),
    );
    expect((await anlegenUmfrage(t, 'admin-token', terminUmfrage(id))).status).toBe(400);
  });

  it('is handled by the responsible member (not the creator): see, end, create the Termin', async () => {
    const t = await setup();
    const id = await t.anlegen();
    await t.zustaendig(id);
    const res = await anlegenUmfrage(t, 'admin-token', terminUmfrage(id));
    const { id: umfrageId } = (await res.json()) as { id: string };
    const ansicht = async (token: string) =>
      t.app.request(`/api/umfragen/${umfrageId}`, json(token, 'GET'));
    const zustaendig = (await (await ansicht('member-token')).json()) as UmfrageDetailDto;
    expect(zustaendig).toMatchObject({ darfBearbeiten: true, schulung: { id, name: 'Hygiene' } });
    expect((await ansicht('reader-token')).status).toBe(404);

    // before the end: listed as running
    expect((await detail(t, id, 'member-token')).terminfindungen).toMatchObject([
      { umfrageId, titel: 'Hygieneschulung', beendet: false, eventId: null },
    ]);
    expect((await detail(t, id, 'reader-token')).terminfindungen).toEqual([]);

    const frage = zustaendig.fragen[0]!;
    await t.app.request(
      `/api/umfragen/${umfrageId}/stimme`,
      json('member-token', 'PUT', {
        antworten: [{ frageId: frage.id, optionIds: [frage.optionen[0]!.id] }],
      }),
    );
    expect(
      (await t.app.request(`/api/umfragen/${umfrageId}/beenden`, json('reader-token', 'POST')))
        .status,
    ).toBe(404);
    expect(
      (await t.app.request(`/api/umfragen/${umfrageId}/beenden`, json('member-token', 'POST')))
        .status,
    ).toBe(200);
    expect((await detail(t, id, 'member-token')).terminfindungen[0]).toMatchObject({
      beendet: true,
    });

    const event = await t.app.request(
      `/api/umfragen/${umfrageId}/event`,
      json('member-token', 'POST', { optionId: frage.optionen[0]!.id }),
    );
    expect(event.status).toBe(201);
    expect(t.kalender.eventAnlegen).toHaveBeenLastCalledWith(
      expect.objectContaining({ kategorieId: 'k1' }),
      'm2',
      { schulungId: id, einladenMonate: 6 },
    );
    t.schulungEvents.set('e1', {
      id: 'e1',
      beginn: new Date(Date.now() + 3600_000),
      abgesagt: false,
      titel: 'Hygieneschulung',
    });
    t.kalender.event.mockResolvedValue({ id: 'e1' } as EventDto);
    const danach = await detail(t, id, 'member-token');
    expect(danach.termine).toHaveLength(1);
    expect(danach.terminfindungen).toEqual([]);
  });

  it('keeps the link and the Kategorie of the poll when editing', async () => {
    const t = await setup();
    const id = await t.anlegen();
    await t.zustaendig(id);
    const res = await anlegenUmfrage(t, 'admin-token', terminUmfrage(id));
    const { id: umfrageId } = (await res.json()) as { id: string };
    const put = (token: string, body: unknown) =>
      t.app.request(`/api/umfragen/${umfrageId}`, json(token, 'PUT', body));
    const aktuell = (await (
      await t.app.request(`/api/umfragen/${umfrageId}`, json('admin-token', 'GET'))
    ).json()) as UmfrageDetailDto;
    const bearbeitet = (extra: Record<string, unknown>) => ({
      ...terminUmfrage(id),
      fragen: [
        {
          ...aktuell.fragen[0],
          optionen: aktuell.fragen[0]!.optionen.map((o) => ({
            id: o.id,
            text: '',
            termin: o.termin,
          })),
        },
      ],
      ...extra,
    });
    expect((await put('member-token', bearbeitet({ titel: 'Neu' }))).status).toBe(200);
    expect(
      (
        await put(
          'member-token',
          bearbeitet({ schulung: { schulungId: id, einladenMonate: 12, em: false } }),
        )
      ).status,
    ).toBe(400);
    expect((await put('member-token', bearbeitet({ schulung: undefined }))).status).toBe(200);
    t.kalender.kategorien.mockResolvedValue([
      kategorieTeilnahme,
      { ...kategorieTeilnahme, id: 'k2', art: 'dienste', teilnahmeStatus: null },
    ]);
    expect(
      (
        await put(
          'member-token',
          bearbeitet({
            termin: {
              kategorieId: 'k2',
              vorlageId: null,
              jeTermin: false,
              beginn: '19:00',
              ende: '21:00',
              bedarf: { dienstformId: 'x', minimum: 1, wunsch: 2 },
            },
          }),
        )
      ).status,
    ).toBe(400);
  });
});

describe('schulungen: Termin-Event ohne events:verwalten bearbeiten', () => {
  const eventDto = () => ({ id: 'e1', art: 'teilnahme' }) as unknown as EventDto;
  const einrichten = async () => {
    const t = await setup();
    const id = await t.anlegen();
    await t.zustaendig(id);
    const terminId = await t.termin(id);
    t.kalender.event.mockResolvedValue({
      ...eventDto(),
      beginn: eventBody.beginn,
      ende: eventBody.ende,
    } as unknown as EventDto);
    return { ...t, id, terminId };
  };

  it('lets the responsible member edit, cancel and delete the Termin', async () => {
    const t = await einrichten();
    expect(
      (
        await t.app.request(
          '/api/kalender/events/e1',
          json('member-token', 'PUT', { ...eventBody, titel: 'Neu' }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await t.app.request(
          '/api/kalender/events/e1/absage',
          json('member-token', 'PUT', { abgesagt: true }),
        )
      ).status,
    ).toBe(200);
    expect(
      (await t.app.request('/api/kalender/events/e1', json('member-token', 'DELETE'))).status,
    ).toBe(200);
  });

  it('keeps others out: plain events, foreign Schulungen, members without responsibility', async () => {
    const t = await einrichten();
    // r is not responsible for anything
    for (const [pfad, methode, body] of [
      ['/api/kalender/events/e1', 'PUT', eventBody],
      ['/api/kalender/events/e1/absage', 'PUT', { abgesagt: true }],
      ['/api/kalender/events/e1', 'DELETE', undefined],
    ] as const) {
      expect((await t.app.request(pfad, json('reader-token', methode, body))).status).toBe(403);
    }
    // an event without Termin is only for events:verwalten
    for (const [pfad, methode, body] of [
      ['/api/kalender/events/e9', 'PUT', eventBody],
      ['/api/kalender/events/e9/absage', 'PUT', { abgesagt: true }],
      ['/api/kalender/events/e9', 'DELETE', undefined],
    ] as const) {
      expect((await t.app.request(pfad, json('member-token', methode, body))).status).toBe(403);
    }
  });

  it('does not let a Termin change its Schulung or Kategorie, and keeps the lock after the Abschluss', async () => {
    const t = await einrichten();
    const put = (body: unknown) =>
      t.app.request('/api/kalender/events/e1', json('member-token', 'PUT', body));
    expect((await put({ ...eventBody, schulungId: crypto.randomUUID() })).status).toBe(400);
    expect((await put({ ...eventBody, schulungId: t.id })).status).toBe(200);
    t.kalender.kategorien.mockResolvedValue([
      kategorieTeilnahme,
      { ...kategorieTeilnahme, id: 'k2', art: 'dienste', teilnahmeStatus: null },
    ]);
    expect((await put({ ...eventBody, kategorieId: 'k2', teilnahmeStatus: null })).status).toBe(
      400,
    );
    await t.abschliessen(t.terminId, ['m3'], 'member-token');
    expect(
      (
        await put({
          ...eventBody,
          beginn: '2026-06-06T17:00:00.000Z',
          ende: '2026-06-06T19:00:00.000Z',
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await t.app.request(
          '/api/kalender/events/e1/absage',
          json('member-token', 'PUT', { abgesagt: true }),
        )
      ).status,
    ).toBe(409);
    expect(
      (await t.app.request('/api/kalender/events/e1', json('member-token', 'DELETE'))).status,
    ).toBe(409);
  });
});
