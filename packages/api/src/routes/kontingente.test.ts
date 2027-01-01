import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeApp, bearer } from '../test/appTestHelfer';

describe('kontingente', () => {
  afterEach(() => vi.useRealTimers());
  const json = (token: string, method: string, body?: unknown) => ({
    method,
    headers: { ...bearer(token), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  /** a = admin, m2 may count (kasse:zaehlen), v may read the Finanzen, r has no right. */
  async function setup() {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2027-01-06T12:00:00Z'));
    const t = makeApp();
    t.userAdmin.konten.mockResolvedValue(
      new Map(
        ['a', 'r', 'v', 'm2'].map((sub) => [
          sub,
          { sub, kontoName: sub, username: `user-${sub}`, aktiviert: true, enabled: true },
        ]),
      ),
    );
    for (const sub of ['a', 'r', 'v', 'm2']) {
      await t.mitglieder.speichern(sub, {
        vorname: 'A',
        nachname: 'B',
        anrede: 'neutral',
        kontaktkanaele: null,
        discordName: null,
        adresse: null,
        telefon: null,
        ueberMich: null,
        profilbildKey: null,
        geburtsdatum: null,
        geburtstagImKalender: null,
        wohnheim: null,
      });
    }
    t.posten.rechteVon.mockImplementation(async (sub: string) =>
      sub === 'v' ? ['finanzen:lesen' as const] : [],
    );
    t.kontingenteFake.events.set('e1', {
      titel: 'Abend',
      beginn: '2027-01-05T18:00:00.000Z',
      abgesagt: false,
    });
    t.kontingenteFake.events.set('weg', {
      titel: 'Weg',
      beginn: '2027-01-09T18:00:00.000Z',
      abgesagt: true,
    });
    const anfrage = (token: string, method: string, pfad: string, body?: unknown) =>
      t.app.request(`/api${pfad}`, json(token, method, body));
    const schluessel = () => ({ idempotenzSchluessel: crypto.randomUUID() });
    const lesen = async <T>(token: string, pfad: string): Promise<T> => {
      const res = await anfrage(token, 'GET', pfad);
      expect(res.status, pfad).toBe(200);
      return (await res.json()) as T;
    };
    const anlegen = async (daten: Record<string, unknown> = {}) => {
      const res = await anfrage('member-token', 'POST', '/kontingente', {
        ...schluessel(),
        eventId: 'e1',
        art: 'vorauszahlung',
        externName: 'Gastgeberin',
        einzahlungCent: 20000,
        ...daten,
      });
      return res;
    };
    const kontingent = async (daten: Record<string, unknown> = {}) => {
      const res = await anlegen(daten);
      expect(res.status).toBe(201);
      return ((await res.json()) as { id: string }).id;
    };
    const abstreichen = (id: string, betragCent: number, extra: Record<string, unknown> = {}) =>
      anfrage('member-token', 'POST', `/kontingente/${id}/eintraege`, {
        ...schluessel(),
        typ: 'verbrauch',
        betragCent,
        formel: 'Bier 1,50',
        ...extra,
      });
    const abschliessen = (id: string, art: string, erwartetCent: number, extra = {}) =>
      anfrage('member-token', 'POST', `/kontingente/${id}/abschluss`, {
        ...schluessel(),
        art,
        erwartetCent,
        ...extra,
      });
    return { ...t, anfrage, lesen, schluessel, anlegen, kontingent, abstreichen, abschliessen };
  }

  type Stand = {
    eingezahltCent: number;
    verbrauchtCent: number;
    restCent: number;
    abschluss: unknown;
  };
  type K = {
    id: string;
    stand: Stand;
    eintraege?: {
      id: string;
      typ: string;
      betragCent: number;
      storniert: boolean;
      stornoVon: string | null;
    }[];
    abschluesse?: { id: string; art: string; betragCent: number; storniert: boolean }[];
  };

  it('requires finanzen rights for the Finanzen routes', async () => {
    const t = await setup();
    // Counting is part of the member default rights (kasse:zaehlen); only the Finanzen routes need more.
    const routen: [string, string, string[]][] = [
      ['PUT', '/kontingent-betraege', ['member-token', 'vorstand-token']],
      ['GET', '/finanzen/kontingente', ['member-token', 'reader-token']],
      ['POST', '/finanzen/kontingente/x/rechnungsentwurf', ['member-token', 'vorstand-token']],
    ];
    for (const [method, pfad, tokens] of routen) {
      for (const token of tokens) {
        const res = await t.app.request(
          `/api${pfad}`,
          json(token, method, method === 'GET' ? undefined : {}),
        );
        expect(res.status, `${method} ${pfad} ${token}`).toBe(403);
      }
    }
    expect(
      (await t.app.request('/api/finanzen/kontingente', json('vorstand-token', 'GET'))).status,
    ).toBe(200);
  });

  it('creates a Vorauszahlung with the first Einzahlung and lists it with the Stand', async () => {
    const t = await setup();
    const id = await t.kontingent({ mitgliedSub: 'm2', externName: undefined });
    const liste = await t.lesen<(K & { mitglied: { username: string; status: string } | null })[]>(
      'member-token',
      '/kontingente?eventId=e1',
    );
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({
      id,
      art: 'vorauszahlung',
      mitglied: { username: 'user-m2' },
      stand: { eingezahltCent: 20000, verbrauchtCent: 0, restCent: 20000, abschluss: null },
    });
    const detail = await t.lesen<K & { event: { titel: string } }>(
      'member-token',
      `/kontingente/${id}`,
    );
    expect(detail.eintraege).toHaveLength(1);
    expect(detail.event.titel).toBe('Abend');
    expect((await t.anfrage('member-token', 'GET', '/kontingente/nix')).status).toBe(404);
    expect((await t.anfrage('member-token', 'GET', '/kontingente')).status).toBe(400);
  });

  it('validates the recipient, the Einzahlung and the event', async () => {
    const t = await setup();
    expect((await t.anlegen({ externName: undefined })).status).toBe(400);
    expect((await t.anlegen({ mitgliedSub: 'm2' })).status).toBe(400);
    expect((await t.anlegen({ einzahlungCent: undefined })).status).toBe(400);
    expect((await t.anlegen({ art: 'nachtraeglich' })).status).toBe(400);
    expect((await t.anlegen({ mitgliedSub: 'niemand', externName: undefined })).status).toBe(400);
    expect((await t.anlegen({ eventId: 'nix' })).status).toBe(400);
    const abgesagt = await t.anlegen({ eventId: 'weg' });
    expect(abgesagt.status).toBe(409);
  });

  it('allows new Kontingente only until one week after the end of the event', async () => {
    const t = await setup();
    // e1 has no end in the fake: it ends at its beginning.
    vi.setSystemTime(new Date('2027-01-12T18:00:00Z'));
    expect((await t.anlegen()).status).toBe(201);
    vi.setSystemTime(new Date('2027-01-12T18:01:00Z'));
    const spaet = await t.anlegen();
    expect(spaet.status).toBe(409);
    expect(JSON.stringify(await spaet.json())).toContain('bis eine Woche nach dem Event');
  });

  it('is idempotent when creating', async () => {
    const t = await setup();
    const daten = {
      ...t.schluessel(),
      eventId: 'e1',
      art: 'vorauszahlung',
      externName: 'G',
      einzahlungCent: 1000,
    };
    const erste = await t.anfrage('member-token', 'POST', '/kontingente', daten);
    const zweite = await t.anfrage('member-token', 'POST', '/kontingente', daten);
    expect(erste.status).toBe(201);
    expect(zweite.status).toBe(200);
    expect(((await zweite.json()) as { id: string }).id).toBe(
      ((await erste.json()) as { id: string }).id,
    );
    expect(t.kontingenteFake.kontingente).toHaveLength(1);
    expect(t.kontingenteFake.eintraege).toHaveLength(1);
  });

  it('deducts, blocks an overdraft with the Rest, and tops up', async () => {
    const t = await setup();
    const id = await t.kontingent({ einzahlungCent: 500 });
    expect((await t.abstreichen(id, 150)).status).toBe(201);
    expect((await t.abstreichen(id, 300)).status).toBe(201);
    const zuviel = await t.abstreichen(id, 100);
    expect(zuviel.status).toBe(409);
    expect(await zuviel.json()).toMatchObject({ restCent: 50 });
    // Exactly the Rest is fine, then everything is blocked.
    expect((await t.abstreichen(id, 50)).status).toBe(201);
    const leer = await t.abstreichen(id, 1);
    expect(leer.status).toBe(409);
    expect(await leer.json()).toMatchObject({ restCent: 0 });
    // Aufstocken.
    const auf = await t.anfrage('member-token', 'POST', `/kontingente/${id}/eintraege`, {
      ...t.schluessel(),
      typ: 'einzahlung',
      betragCent: 1000,
    });
    expect(auf.status).toBe(201);
    const k = await t.lesen<K>('member-token', `/kontingente/${id}`);
    expect(k.stand).toMatchObject({ eingezahltCent: 1500, verbrauchtCent: 500, restCent: 1000 });
    expect(k.eintraege?.[0]?.typ).toBe('einzahlung');
    expect((await t.abstreichen('nix', 100)).status).toBe(404);
    expect((await t.abstreichen(id, 0)).status).toBe(400);
  });

  it('allows no Einzahlung at a Nachträglich Kontingent and deducts without a limit', async () => {
    const t = await setup();
    const id = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    const einzahlung = await t.anfrage('member-token', 'POST', `/kontingente/${id}/eintraege`, {
      ...t.schluessel(),
      typ: 'einzahlung',
      betragCent: 100,
    });
    expect(einzahlung.status).toBe(400);
    expect((await t.abstreichen(id, 99_000)).status).toBe(201);
    const k = await t.lesen<K>('member-token', `/kontingente/${id}`);
    expect(k.stand).toMatchObject({ eingezahltCent: 0, verbrauchtCent: 99_000 });
  });

  it('is idempotent when deducting', async () => {
    const t = await setup();
    const id = await t.kontingent();
    const key = t.schluessel();
    const erste = await t.abstreichen(id, 150, key);
    const zweite = await t.abstreichen(id, 150, key);
    expect(erste.status).toBe(201);
    expect(zweite.status).toBe(200);
    expect(((await zweite.json()) as { id: string }).id).toBe(
      ((await erste.json()) as { id: string }).id,
    );
    expect((await t.lesen<K>('member-token', `/kontingente/${id}`)).stand.verbrauchtCent).toBe(150);
  });

  it('reverses entries with a Storno row, only once, and not a Storno', async () => {
    const t = await setup();
    const id = await t.kontingent({ einzahlungCent: 1000 });
    const eintragId = ((await (await t.abstreichen(id, 400)).json()) as { id: string }).id;
    const storno = (eid: string, begruendung = 'Vertippt', extra = {}) =>
      t.anfrage('member-token', 'POST', `/kontingente/eintraege/${eid}/storno`, {
        ...t.schluessel(),
        begruendung,
        ...extra,
      });
    expect((await storno(eintragId, '')).status).toBe(400);
    const key = t.schluessel();
    const ok = await storno(eintragId, 'Vertippt', key);
    expect(ok.status).toBe(201);
    expect((await storno(eintragId, 'Vertippt', key)).status).toBe(200);
    expect((await storno(eintragId)).status).toBe(409);
    const k = await t.lesen<K>('member-token', `/kontingente/${id}`);
    expect(k.stand).toMatchObject({ verbrauchtCent: 0, restCent: 1000 });
    const reihe = k.eintraege!;
    expect(reihe.find((e) => e.id === eintragId)).toMatchObject({ storniert: true });
    const stornoZeile = reihe.find((e) => e.stornoVon === eintragId)!;
    expect(stornoZeile.betragCent).toBe(-400);
    expect((await storno(stornoZeile.id)).status).toBe(409);
    expect((await storno('nix')).status).toBe(404);
  });

  it('refuses to reverse an Einzahlung that was already spent', async () => {
    const t = await setup();
    const id = await t.kontingent({ einzahlungCent: 500 });
    await t.abstreichen(id, 300);
    const k = await t.lesen<K>('member-token', `/kontingente/${id}`);
    const einzahlung = k.eintraege!.find((e) => e.typ === 'einzahlung')!;
    const res = await t.anfrage(
      'member-token',
      'POST',
      `/kontingente/eintraege/${einzahlung.id}/storno`,
      {
        ...t.schluessel(),
        begruendung: 'Falsch',
      },
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ restCent: 200 });
  });

  it('closes a Vorauszahlung with the Rest, also 0', async () => {
    const t = await setup();
    const id = await t.kontingent({ einzahlungCent: 1000 });
    await t.abstreichen(id, 400);
    expect((await t.abschliessen(id, 'rechnung', 600)).status).toBe(400);
    expect((await t.abschliessen(id, 'bar_bezahlt', 600)).status).toBe(400);
    const res = await t.abschliessen(id, 'rest_ausgezahlt', 600);
    expect(res.status).toBe(201);
    const k = await t.lesen<K>('member-token', `/kontingente/${id}`);
    expect(k.stand.abschluss).toMatchObject({ art: 'rest_ausgezahlt', betragCent: 600 });

    const leer = await t.kontingent({ einzahlungCent: 100 });
    await t.abstreichen(leer, 100);
    expect((await t.abschliessen(leer, 'rest_ausgezahlt', 0)).status).toBe(201);
  });

  it('closes a Nachträglich Kontingent paid in cash or by invoice', async () => {
    const t = await setup();
    const bar = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    await t.abstreichen(bar, 150);
    await t.abstreichen(bar, 300);
    expect((await t.abschliessen(bar, 'rest_ausgezahlt', 450)).status).toBe(400);
    expect((await t.abschliessen(bar, 'bar_bezahlt', 450)).status).toBe(201);
    const rechnung = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    await t.abstreichen(rechnung, 700);
    const res = await t.abschliessen(rechnung, 'rechnung', 700, { notiz: 'Dazu: Pizza' });
    expect(res.status).toBe(201);
    const k = await t.lesen<K>('member-token', `/kontingente/${rechnung}`);
    expect(k.stand.abschluss).toMatchObject({
      art: 'rechnung',
      betragCent: 700,
      notiz: 'Dazu: Pizza',
    });
  });

  it('answers 409 when the Stand changed before the Abschluss', async () => {
    const t = await setup();
    const id = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    await t.abstreichen(id, 150);
    const res = await t.abschliessen(id, 'bar_bezahlt', 0);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ betragCent: 150 });
    expect(t.kontingenteFake.abschluesse).toHaveLength(0);
  });

  it('blocks entries, Storno and a second Abschluss after the Abschluss, until it is reversed', async () => {
    const t = await setup();
    const id = await t.kontingent({ einzahlungCent: 1000 });
    const eintragId = ((await (await t.abstreichen(id, 100)).json()) as { id: string }).id;
    const key = t.schluessel();
    const abschluss = await t.abschliessen(id, 'rest_ausgezahlt', 900, key);
    const abschlussId = ((await abschluss.json()) as { id: string }).id;
    expect((await t.abschliessen(id, 'rest_ausgezahlt', 900, key)).status).toBe(200);
    expect((await t.abschliessen(id, 'rest_ausgezahlt', 900)).status).toBe(409);
    expect((await t.abstreichen(id, 100)).status).toBe(409);
    const auf = await t.anfrage('member-token', 'POST', `/kontingente/${id}/eintraege`, {
      ...t.schluessel(),
      typ: 'einzahlung',
      betragCent: 100,
    });
    expect(auf.status).toBe(409);
    const storno = await t.anfrage(
      'member-token',
      'POST',
      `/kontingente/eintraege/${eintragId}/storno`,
      {
        ...t.schluessel(),
        begruendung: 'x',
      },
    );
    expect(storno.status).toBe(409);

    const aufheben = (begruendung = 'Falsch abgeschlossen', extra = {}) =>
      t.anfrage('member-token', 'POST', `/kontingente/abschluesse/${abschlussId}/storno`, {
        ...t.schluessel(),
        begruendung,
        ...extra,
      });
    expect((await aufheben('')).status).toBe(400);
    const aufhKey = t.schluessel();
    expect((await aufheben('Falsch abgeschlossen', aufhKey)).status).toBe(201);
    expect((await aufheben('Falsch abgeschlossen', aufhKey)).status).toBe(200);
    expect((await aufheben()).status).toBe(409);
    const k = await t.lesen<K>('member-token', `/kontingente/${id}`);
    expect(k.stand.abschluss).toBeNull();
    expect(k.abschluesse).toHaveLength(2);
    expect(k.abschluesse!.find((a) => a.id === abschlussId)).toMatchObject({ storniert: true });
    // Open again: deducting works, and so does a new Abschluss.
    expect((await t.abstreichen(id, 100)).status).toBe(201);
    expect((await t.abschliessen(id, 'rest_ausgezahlt', 800)).status).toBe(201);
    expect(
      (
        await t.anfrage('member-token', 'POST', '/kontingente/abschluesse/nix/storno', {
          ...t.schluessel(),
          begruendung: 'x',
        })
      ).status,
    ).toBe(404);
  });

  it('keeps cancelled events usable for existing Kontingente', async () => {
    const t = await setup();
    const id = await t.kontingent({ einzahlungCent: 500 });
    t.kontingenteFake.events.get('e1')!.abgesagt = true;
    expect((await t.abstreichen(id, 100)).status).toBe(201);
    expect((await t.abschliessen(id, 'rest_ausgezahlt', 400)).status).toBe(201);
  });

  it('stores the chosen amount buttons and only accepts values from the list', async () => {
    const t = await setup();
    const pool = [
      { bezeichnung: 'Bier Mitglied', betragCent: 110 },
      { bezeichnung: 'Bier extern', betragCent: 150 },
      { bezeichnung: null, betragCent: 300 },
    ];
    await t.anfrage('admin-token', 'PUT', '/kontingent-betraege', { betraege: pool });
    type Detail = { tasten: { bezeichnung: string | null; betragCent: number }[] };
    // Not in the list: 400.
    expect((await t.anlegen({ tasten: [{ bezeichnung: 'Bier', betragCent: 150 }] })).status).toBe(
      400,
    );
    expect(
      (await t.anlegen({ tasten: [pool[0], { bezeichnung: 'Bier Mitglied', betragCent: 110 }] }))
        .status,
    ).toBe(400);
    const id = await t.kontingent({ tasten: [pool[1], pool[0]] });
    expect((await t.lesen<Detail>('member-token', `/kontingente/${id}`)).tasten).toEqual([
      pool[1],
      pool[0],
    ]);
    const put = (tasten: unknown, token = 'member-token') =>
      t.anfrage(token, 'PUT', `/kontingente/${id}/tasten`, { tasten });
    expect((await put([pool[2], pool[0]])).status).toBe(200);
    expect((await t.lesen<Detail>('member-token', `/kontingente/${id}`)).tasten).toEqual([
      pool[2],
      pool[0],
    ]);
    // The pool changes: a stale button may be kept or removed, but not newly chosen.
    await t.anfrage('admin-token', 'PUT', '/kontingent-betraege', { betraege: [pool[1]] });
    expect((await put([pool[2], pool[1]])).status).toBe(200);
    expect((await put([pool[0]])).status).toBe(400);
    expect((await put([pool[1]])).status).toBe(200);
    expect((await put([])).status).toBe(200);
    expect((await t.lesen<Detail>('member-token', `/kontingente/${id}`)).tasten).toEqual([]);
    expect(
      (await t.anfrage('member-token', 'PUT', '/kontingente/nix/tasten', { tasten: [] })).status,
    ).toBe(404);
    expect((await t.app.request(`/api/kontingente/${id}/tasten`, { method: 'PUT' })).status).toBe(
      401,
    );
    // Closed: 409.
    expect((await t.abschliessen(id, 'rest_ausgezahlt', 20000)).status).toBe(201);
    expect((await put([pool[1]])).status).toBe(409);
  });

  it('manages the list of preset amounts', async () => {
    const t = await setup();
    expect(await t.lesen<unknown[]>('member-token', '/kontingent-betraege')).toEqual([]);
    const put = (token: string, betraege: unknown) =>
      t.anfrage(token, 'PUT', '/kontingent-betraege', { betraege });
    expect(
      (
        await put('admin-token', [
          { bezeichnung: 'Bier', betragCent: 150 },
          { bezeichnung: '', betragCent: 300 },
        ])
      ).status,
    ).toBe(200);
    const liste = await t.lesen<{ bezeichnung: string | null; betragCent: number }[]>(
      'member-token',
      '/kontingent-betraege',
    );
    expect(liste.map((b) => [b.bezeichnung, b.betragCent])).toEqual([
      ['Bier', 150],
      [null, 300],
    ]);
    // Replaces the whole list.
    await put('admin-token', [{ betragCent: 500 }]);
    expect(await t.lesen<unknown[]>('member-token', '/kontingent-betraege')).toHaveLength(1);
    expect((await put('admin-token', [{ betragCent: 0 }])).status).toBe(400);
    expect(
      (
        await put(
          'admin-token',
          Array.from({ length: 31 }, () => ({ betragCent: 1 })),
        )
      ).status,
    ).toBe(400);
    expect((await put('admin-token', [])).status).toBe(200);
    expect(await t.lesen<unknown[]>('member-token', '/kontingent-betraege')).toEqual([]);
  });

  it('lists all Kontingente for the Finanzen by status', async () => {
    const t = await setup();
    const offen = await t.kontingent({ einzahlungCent: 500 });
    const rechnung = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    await t.abstreichen(rechnung, 700);
    await t.abschliessen(rechnung, 'rechnung', 700);
    const bar = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    await t.abschliessen(bar, 'bar_bezahlt', 0);
    type Z = K & { event: { titel: string }; rechnungsentwurfId: string | null };
    const ids = async (status: string) =>
      (await t.lesen<Z[]>('vorstand-token', `/finanzen/kontingente?status=${status}`))
        .map((z) => z.id)
        .sort();
    expect(await ids('offen')).toEqual([offen].sort());
    expect(await ids('rechnung')).toEqual([rechnung]);
    expect(await ids('alle')).toEqual([offen, rechnung, bar].sort());
    const standard = await t.lesen<Z[]>('vorstand-token', '/finanzen/kontingente');
    expect(standard.map((z) => z.id)).toEqual([offen]);
    expect(standard[0]?.event.titel).toBe('Abend');
    expect(
      (await t.anfrage('vorstand-token', 'GET', '/finanzen/kontingente?status=x')).status,
    ).toBe(400);
  });

  it('creates a prefilled Rechnungsentwurf once for a Per-Rechnung Abschluss', async () => {
    const t = await setup();
    const rechnung = await t.kontingent({
      art: 'nachtraeglich',
      einzahlungCent: undefined,
      mitgliedSub: 'm2',
      externName: undefined,
    });
    const entwurf = (id: string) =>
      t.anfrage('admin-token', 'POST', `/finanzen/kontingente/${id}/rechnungsentwurf`, {});
    // Still open and cash-paid ones have no draft.
    expect((await entwurf(rechnung)).status).toBe(409);
    await t.abstreichen(rechnung, 700);
    await t.abschliessen(rechnung, 'rechnung', 700, { notiz: 'Dazu Pizza' });
    const res = await entwurf(rechnung);
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const daten = (
      await t.lesen<{ daten: Record<string, unknown> }>(
        'admin-token',
        `/finanzen/rechnung-entwuerfe/${id}`,
      )
    ).daten;
    expect(daten).toMatchObject({
      empfaenger: { typ: 'mitglied', sub: 'm2' },
      leistungVon: '2027-01-05',
      einleitung: 'Dazu Pizza',
      posten: [
        {
          art: 'frei',
          text: 'Getränkekontingent Abend (05.01.2027)',
          anzahlMilli: 1000,
          einzelpreisCent: 700,
          steuersatz: 1900,
        },
      ],
    });
    // Not twice: 409 with the existing draft; the list shows it.
    const doppelt = await entwurf(rechnung);
    expect(doppelt.status).toBe(409);
    expect(await doppelt.json()).toMatchObject({ rechnungsentwurfId: id });
    const liste = await t.lesen<{ id: string; rechnungsentwurfId: string | null }[]>(
      'vorstand-token',
      '/finanzen/kontingente?status=rechnung',
    );
    expect(liste[0]?.rechnungsentwurfId).toBe(id);
    // The Abschluss can no longer be reversed.
    const abschlussId = (await t.lesen<K>('member-token', `/kontingente/${rechnung}`))
      .abschluesse?.[0]?.id;
    const aufheben = await t.anfrage(
      'member-token',
      'POST',
      `/kontingente/abschluesse/${abschlussId}/storno`,
      {
        ...t.schluessel(),
        begruendung: 'x',
      },
    );
    expect(aufheben.status).toBe(409);

    const bar = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    await t.abschliessen(bar, 'bar_bezahlt', 0);
    expect((await entwurf(bar)).status).toBe(409);
    expect((await entwurf('nix')).status).toBe(404);
  });

  it('treats a discarded Rechnungsentwurf like none: new draft, Abschluss reversible', async () => {
    const t = await setup();
    const rechnung = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    await t.abstreichen(rechnung, 700);
    await t.abschliessen(rechnung, 'rechnung', 700);
    const entwurf = async () => {
      const res = await t.anfrage(
        'admin-token',
        'POST',
        `/finanzen/kontingente/${rechnung}/rechnungsentwurf`,
        {},
      );
      expect(res.status).toBe(201);
      return ((await res.json()) as { id: string }).id;
    };
    const liste = async () =>
      (
        await t.lesen<{ id: string; rechnungsentwurfId: string | null }[]>(
          'vorstand-token',
          '/finanzen/kontingente?status=rechnung',
        )
      )[0]?.rechnungsentwurfId;
    const erster = await entwurf();
    expect(await liste()).toBe(erster);
    const verwerfen = (id: string) =>
      t.anfrage('admin-token', 'DELETE', `/finanzen/rechnung-entwuerfe/${id}`);
    expect((await verwerfen(erster)).status).toBe(200);
    expect(await liste()).toBeNull();
    const detail = await t.lesen<K>('member-token', `/kontingente/${rechnung}`);
    expect(detail.abschluesse?.[0]).toMatchObject({ rechnungsentwurfId: null });
    // A new draft can be created and discarded again.
    const zweiter = await entwurf();
    expect(zweiter).not.toBe(erster);
    expect(await liste()).toBe(zweiter);
    expect((await verwerfen(zweiter)).status).toBe(200);
    expect(await liste()).toBeNull();
    // The Abschluss can be reversed.
    const aufheben = await t.anfrage(
      'member-token',
      'POST',
      `/kontingente/abschluesse/${detail.abschluesse?.[0]?.id}/storno`,
      { ...t.schluessel(), begruendung: 'x' },
    );
    expect(aufheben.status).toBe(201);
  });

  it('refuses an Abschluss per Rechnung over 0,00 €', async () => {
    const t = await setup();
    const id = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    const res = await t.abschliessen(id, 'rechnung', 0);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: expect.stringContaining('Bar bezahlt') });
    expect(t.kontingenteFake.abschluesse).toHaveLength(0);
    // A changed Stand is reported first.
    await t.abstreichen(id, 150);
    expect((await t.abschliessen(id, 'rechnung', 0)).status).toBe(409);
  });

  it('keeps the issued Rechnung and takes the Steuersatz of today', async () => {
    const t = await setup();
    const senden = async (method: string, pfad: string, body: unknown) => {
      const res = await t.anfrage('admin-token', method, `/finanzen${pfad}`, body);
      expect(res.status, `${pfad}: ${await res.clone().text()}`).toBeLessThan(300);
      return (await res.json()) as { id: string; nummer: string };
    };
    // The rate changes after the event (2027-01-05) and before today.
    await senden('POST', '/steuersatz-zeitraeume', {
      ab: '2027-02-01',
      regel: 1600,
      ermaessigt: 500,
    });
    const rechnung = await t.kontingent({ art: 'nachtraeglich', einzahlungCent: undefined });
    vi.setSystemTime(new Date('2027-03-01T10:00:00Z'));
    await t.abstreichen(rechnung, 700);
    await t.abschliessen(rechnung, 'rechnung', 700);
    const { id: entwurfId } = await senden('POST', `/kontingente/${rechnung}/rechnungsentwurf`, {});
    const { daten } = await t.lesen<{ daten: { posten: Record<string, unknown>[] } }>(
      'admin-token',
      `/finanzen/rechnung-entwuerfe/${entwurfId}`,
    );
    expect(daten.posten[0]).toMatchObject({ steuersatz: 1600 });

    await senden('POST', '/rechnung-einstellungen', {
      vereinsname: 'C4 e. V.',
      strasse: 'Musterweg 1',
      plz: '04109',
      ort: 'Leipzig',
      steuernummer: '232/123/45678',
      ustId: 'DE123456789',
      bankName: 'Fyrst',
      iban: 'DE02120300000000202051',
      bic: 'BYLADEM1001',
      zahlungszielTage: 14,
    });
    const erloes = await senden('POST', '/konten', { name: 'Erlöse E2E', art: 'erloes' });
    const extern = await senden('POST', '/rechnungsempfaenger', {
      name: 'Muster GmbH',
      strasse: 'Hauptstr. 5',
      plz: '10115',
      ort: 'Berlin',
      kaeuferreferenz: '04011000-12345-34',
    });
    await senden('PUT', `/rechnung-entwuerfe/${entwurfId}`, {
      daten: {
        ...daten,
        empfaenger: { typ: 'extern', id: extern.id },
        // The fake issues with the seeded rates only.
        posten: [{ ...daten.posten[0], steuersatz: 1900, erloesKontoId: erloes.id }],
      },
    });
    const gestellt = await senden('POST', `/rechnung-entwuerfe/${entwurfId}/stellen`, {
      idempotenzSchluessel: crypto.randomUUID(),
    });

    const soll = {
      rechnungsentwurfId: null,
      rechnungId: gestellt.id,
      rechnungNummer: gestellt.nummer,
    };
    const detail = await t.lesen<K>('member-token', `/kontingente/${rechnung}`);
    expect(detail.abschluesse?.[0]).toMatchObject(soll);
    const liste = await t.lesen<unknown[]>(
      'vorstand-token',
      '/finanzen/kontingente?status=rechnung',
    );
    expect(liste[0]).toMatchObject(soll);
    // No second draft, and no reversal of the Abschluss.
    const doppelt = await t.anfrage(
      'admin-token',
      'POST',
      `/finanzen/kontingente/${rechnung}/rechnungsentwurf`,
      {},
    );
    expect(doppelt.status).toBe(409);
    expect(await doppelt.json()).toEqual({
      error: 'Zu diesem Abschluss ist schon eine Rechnung gestellt.',
      rechnungId: gestellt.id,
    });
    const aufheben = await t.anfrage(
      'member-token',
      'POST',
      `/kontingente/abschluesse/${detail.abschluesse?.[0]?.id}/storno`,
      { ...t.schluessel(), begruendung: 'x' },
    );
    expect(aufheben.status).toBe(409);
    expect(await aufheben.json()).toMatchObject({
      error: expect.stringContaining('Rechnung gestellt'),
    });

    // A Stornorechnung releases the Kontingent: a new draft, which can be issued again.
    await senden('POST', `/rechnungen/${gestellt.id}/storno`, {
      idempotenzSchluessel: crypto.randomUUID(),
      begruendung: 'Falscher Empfänger',
    });
    const leer = { rechnungsentwurfId: null, rechnungId: null, rechnungNummer: null };
    const frei = await t.lesen<K>('member-token', `/kontingente/${rechnung}`);
    expect(frei.abschluesse?.[0]).toMatchObject(leer);
    const neu = await senden('POST', `/kontingente/${rechnung}/rechnungsentwurf`, {});
    await senden('PUT', `/rechnung-entwuerfe/${neu.id}`, {
      daten: {
        ...daten,
        empfaenger: { typ: 'extern', id: extern.id },
        posten: [{ ...daten.posten[0], steuersatz: 1900, erloesKontoId: erloes.id }],
      },
    });
    const zweite = await senden('POST', `/rechnung-entwuerfe/${neu.id}/stellen`, {
      idempotenzSchluessel: crypto.randomUUID(),
    });
    expect(
      (await t.lesen<K>('member-token', `/kontingente/${rechnung}`)).abschluesse?.[0],
    ).toMatchObject({ rechnungId: zweite.id, rechnungNummer: zweite.nummer });

    // After reversing that one too, the Abschluss can be reversed.
    await senden('POST', `/rechnungen/${zweite.id}/storno`, {
      idempotenzSchluessel: crypto.randomUUID(),
      begruendung: 'Doch bar',
    });
    const danach = await t.anfrage(
      'member-token',
      'POST',
      `/kontingente/abschluesse/${detail.abschluesse?.[0]?.id}/storno`,
      { ...t.schluessel(), begruendung: 'x' },
    );
    expect(danach.status).toBe(201);
  });

  it('blocks deleting an event with Kontingente', async () => {
    const t = await setup();
    t.kalender.eventLoeschen.mockResolvedValue(true);
    expect((await t.anfrage('admin-token', 'DELETE', '/kalender/events/e1')).status).toBe(200);
    await t.kontingent();
    const res = await t.anfrage('admin-token', 'DELETE', '/kalender/events/e1');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe(
      'Event hat Kontingente, sag es stattdessen ab.',
    );
    expect(t.kalender.eventLoeschen).toHaveBeenCalledTimes(1);
  });
});
