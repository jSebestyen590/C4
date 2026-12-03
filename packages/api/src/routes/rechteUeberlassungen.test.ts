import { describe, expect, it } from 'vitest';
import { heuteBerlin, tagNachher } from '@c4/shared';
import { bearer, makeApp } from '../test/appTestHelfer';

const json = (token: string, method: string, body?: unknown) => ({
  method,
  headers: { ...bearer(token), 'content-type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

const profil = (vorname: string) => ({
  vorname,
  nachname: 'Test',
  anrede: null,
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

const heute = heuteBerlin();
const URL = '/api/rechte-ueberlassungen';

/** Posten "Lager" (rights waren/inventar:verwalten) held by `v`; members a, r, v, m2 have profiles. */
async function aufbau() {
  const t = makeApp();
  for (const sub of ['a', 'r', 'v', 'm2']) await t.mitglieder.speichern(sub, profil(sub));
  const postenId = await t.posten.anlegen({
    name: 'Lager',
    beschreibung: null,
    bezeichnungMaennlich: 'Lagerwart',
    bezeichnungWeiblich: 'Lagerwartin',
    bezeichnungNeutral: 'Lagerwart:in',
  });
  await t.posten.rechteSetzen(postenId, ['waren:verwalten', 'inventar:verwalten']);
  const besetzungId = (await t.posten.besetzungAnlegen(postenId, {
    mitgliedSub: 'v',
    start: tagNachher(heute, -100),
    ende: null,
  })) as string;
  const rechteVon = async (token: string) =>
    (
      (await (await t.app.request('/api/me', { headers: bearer(token) })).json()) as {
        permissions: string[];
      }
    ).permissions;
  return { ...t, postenId, besetzungId, rechteVon };
}

const koerper = (postenId: string | null, extra: object = {}) => ({
  empfaengerSub: 'm2',
  rechte: ['waren:verwalten'],
  postenId,
  ...extra,
});

describe('rechte-ueberlassungen: create', () => {
  it('lets the holder of a Posten pass on a right, which then applies to the recipient', async () => {
    const t = await aufbau();
    expect(await t.rechteVon('member-token')).not.toContain('waren:verwalten');
    const res = await t.app.request(URL, json('vorstand-token', 'POST', koerper(t.postenId)));
    expect(res.status).toBe(201);
    expect(await t.rechteVon('member-token')).toContain('waren:verwalten');
    expect(await t.rechteVon('member-token')).not.toContain('inventar:verwalten');
    const gespeichert = [...t.ueberlassungsZeilen.values()][0];
    expect(gespeichert).toMatchObject({
      besetzungId: t.besetzungId,
      erstelltVonSub: 'v',
      start: heute,
      ende: null,
    });
  });

  it('refuses rights the Posten does not grant, non-holders and invalid input', async () => {
    const t = await aufbau();
    const post = (token: string, body: object) => t.app.request(URL, json(token, 'POST', body));
    expect(
      (await post('vorstand-token', koerper(t.postenId, { rechte: ['events:verwalten'] }))).status,
    ).toBe(403);
    // Reader holds no Besetzung of the Posten.
    expect((await post('reader-token', koerper(t.postenId))).status).toBe(403);
    // Admins without own Besetzung use the direct grant.
    const admin = await post('admin-token', koerper(t.postenId));
    expect(admin.status).toBe(400);
    expect(await admin.json()).toEqual({ error: 'Du hast diesen Posten nicht inne.' });
    expect((await post('vorstand-token', koerper(t.postenId, { empfaengerSub: 'v' }))).status).toBe(
      400,
    );
    expect(
      (await post('vorstand-token', koerper(t.postenId, { empfaengerSub: 'unbekannt' }))).status,
    ).toBe(400);
    expect(
      (await post('vorstand-token', koerper(t.postenId, { ende: tagNachher(heute, -1) }))).status,
    ).toBe(400);
    expect(
      (
        await post(
          'vorstand-token',
          koerper(t.postenId, { start: heute, ende: tagNachher(heute, -3) }),
        )
      ).status,
    ).toBe(400);
    expect((await post('vorstand-token', koerper(t.postenId, { rechte: [] }))).status).toBe(400);
    expect((await post('vorstand-token', koerper('gibt-es-nicht'))).status).toBe(404);
    expect(t.ueberlassungsZeilen.size).toBe(0);
  });

  it('refuses an archived Posten', async () => {
    const t = await aufbau();
    await t.posten.archivieren(t.postenId, true);
    expect(
      (await t.app.request(URL, json('vorstand-token', 'POST', koerper(t.postenId)))).status,
    ).toBe(400);
  });

  it('needs rights-active Besetzung: ended long ago does not count', async () => {
    const t = await aufbau();
    const p = await t.posten.holen(t.postenId);
    p!.besetzungen[0]!.endDatum = tagNachher(heute, -60);
    expect(
      (await t.app.request(URL, json('vorstand-token', 'POST', koerper(t.postenId)))).status,
    ).toBe(403);
  });

  it('grants directly only with rechte:vergeben and only rights the giver has', async () => {
    const t = await aufbau();
    const direkt = (token: string, rechte: string[]) =>
      t.app.request(URL, json(token, 'POST', koerper(null, { rechte })));
    expect((await direkt('vorstand-token', ['waren:verwalten'])).status).toBe(403);
    expect((await direkt('admin-token', ['finanzen:buchen'])).status).toBe(201);
    expect(await t.rechteVon('member-token')).toContain('finanzen:buchen');
  });

  it('does not pass on rights further, except rechte:vergeben itself', async () => {
    const t = await aufbau();
    await t.app.request(
      URL,
      json(
        'admin-token',
        'POST',
        koerper(null, { rechte: ['rechte:vergeben', 'waren:verwalten'] }),
      ),
    );
    const weiter = (rechte: string[]) =>
      t.app.request(
        URL,
        json('member-token', 'POST', koerper(null, { empfaengerSub: 'r', rechte })),
      );
    expect((await weiter(['waren:verwalten'])).status).toBe(201);
    expect((await weiter(['inventar:verwalten'])).status).toBe(403);
    // Without an own Besetzung there is no Überlassung from a Posten either.
    expect(
      (
        await t.app.request(
          URL,
          json('member-token', 'POST', koerper(t.postenId, { empfaengerSub: 'r' })),
        )
      ).status,
    ).toBe(400);
  });
});

describe('rechte-ueberlassungen: effect', () => {
  const anlegen = async (t: Awaited<ReturnType<typeof aufbau>>, extra: object = {}) => {
    const res = await t.app.request(
      URL,
      json('vorstand-token', 'POST', koerper(t.postenId, extra)),
    );
    return ((await res.json()) as { id: string }).id;
  };

  it('does not apply before its start or after its end', async () => {
    const t = await aufbau();
    await anlegen(t, { start: tagNachher(heute, 5) });
    expect(await t.rechteVon('member-token')).not.toContain('waren:verwalten');
    const [u] = [...t.ueberlassungsZeilen.values()];
    t.ueberlassungsZeilen.set(u!.id, { ...u!, start: heute, ende: heute });
    expect(await t.rechteVon('member-token')).toContain('waren:verwalten');
    t.ueberlassungsZeilen.set(u!.id, {
      ...u!,
      start: tagNachher(heute, -5),
      ende: tagNachher(heute, -1),
    });
    expect(await t.rechteVon('member-token')).not.toContain('waren:verwalten');
  });

  it('ends with the Besetzung of the giver (after the transition month)', async () => {
    const t = await aufbau();
    await anlegen(t);
    const p = await t.posten.holen(t.postenId);
    p!.besetzungen[0]!.endDatum = tagNachher(heute, -10);
    expect(await t.rechteVon('member-token')).toContain('waren:verwalten');
    p!.besetzungen[0]!.endDatum = tagNachher(heute, -60);
    expect(await t.rechteVon('member-token')).not.toContain('waren:verwalten');
  });

  it('ends when the Posten is archived or no longer grants the right', async () => {
    const t = await aufbau();
    await anlegen(t);
    await t.posten.rechteSetzen(t.postenId, ['inventar:verwalten']);
    expect(await t.rechteVon('member-token')).not.toContain('waren:verwalten');
    await t.posten.rechteSetzen(t.postenId, ['waren:verwalten']);
    expect(await t.rechteVon('member-token')).toContain('waren:verwalten');
    await t.posten.archivieren(t.postenId, true);
    expect(await t.rechteVon('member-token')).not.toContain('waren:verwalten');
  });

  it('deleting the Besetzung deletes its Überlassungen', async () => {
    const t = await aufbau();
    await anlegen(t);
    await t.app.request(URL, json('admin-token', 'POST', koerper(null)));
    expect(t.ueberlassungsZeilen.size).toBe(2);
    const res = await t.app.request(
      `/api/posten/${t.postenId}/besetzungen/${t.besetzungId}`,
      json('vorstand-token', 'DELETE'),
    );
    expect(res.status).toBe(200);
    expect([...t.ueberlassungsZeilen.values()].map((u) => u.besetzungId)).toEqual([null]);
  });
});

describe('rechte-ueberlassungen: read', () => {
  it('lists the Überlassungen of a Posten with display data and darfBearbeiten', async () => {
    const t = await aufbau();
    await t.app.request(URL, json('vorstand-token', 'POST', koerper(t.postenId)));
    const lesen = async (token: string) =>
      (await (
        await t.app.request(`${URL}?posten=${t.postenId}`, { headers: bearer(token) })
      ).json()) as {
        id: string;
        rechte: string[];
        wirksam: boolean;
        wirksameRechte: string[];
        hinweis: string | null;
        darfBearbeiten: boolean;
        empfaenger: { sub: string };
        ueberlassenVon: { sub: string };
        posten: { name: string } | null;
      }[];
    const [u] = await lesen('vorstand-token');
    expect(u).toMatchObject({
      rechte: ['waren:verwalten'],
      wirksam: true,
      wirksameRechte: ['waren:verwalten'],
      hinweis: null,
      darfBearbeiten: true,
      empfaenger: { sub: 'm2' },
      ueberlassenVon: { sub: 'v' },
      posten: { name: 'Lager' },
    });
    expect((await lesen('reader-token'))[0]?.darfBearbeiten).toBe(false);
    expect((await lesen('admin-token'))[0]?.darfBearbeiten).toBe(true);

    const p = await t.posten.holen(t.postenId);
    p!.besetzungen[0]!.endDatum = tagNachher(heute, -60);
    expect((await lesen('vorstand-token'))[0]).toMatchObject({
      wirksam: false,
      wirksameRechte: [],
      hinweis: 'posten_abgegeben',
    });
  });

  it('lists the Überlassungen to a member, including direct grants', async () => {
    const t = await aufbau();
    await t.app.request(URL, json('vorstand-token', 'POST', koerper(t.postenId)));
    await t.app.request(
      URL,
      json('admin-token', 'POST', koerper(null, { rechte: ['finanzen:lesen'] })),
    );
    const res = await t.app.request(`${URL}?mitglied=m2`, { headers: bearer('reader-token') });
    const liste = (await res.json()) as { posten: unknown; ueberlassenVon: { sub: string } }[];
    expect(liste).toHaveLength(2);
    expect(liste.find((u) => u.posten === null)?.ueberlassenVon.sub).toBe('a');
  });

  it('needs exactly one filter and the matching read right', async () => {
    const t = await aufbau();
    expect((await t.app.request(URL, { headers: bearer('reader-token') })).status).toBe(400);
    expect(
      (await t.app.request(`${URL}?posten=x&mitglied=y`, { headers: bearer('reader-token') }))
        .status,
    ).toBe(400);
    expect(
      (await t.app.request(`${URL}?posten=gibt-es-nicht`, { headers: bearer('reader-token') }))
        .status,
    ).toBe(404);
    expect((await t.app.request(`${URL}?mitglied=m2`)).status).toBe(401);
  });
});

describe('rechte-ueberlassungen: change and end', () => {
  const mitUeberlassung = async (direkt = false) => {
    const t = await aufbau();
    const res = direkt
      ? await t.app.request(URL, json('admin-token', 'POST', koerper(null)))
      : await t.app.request(URL, json('vorstand-token', 'POST', koerper(t.postenId)));
    const { id } = (await res.json()) as { id: string };
    return { ...t, id };
  };
  const aenderung = {
    rechte: ['waren:verwalten', 'inventar:verwalten'],
    start: heute,
    ende: tagNachher(heute, 30),
  };

  it('lets the holder of the Posten change rights and period, but not add rights the Posten lacks', async () => {
    const t = await mitUeberlassung();
    const put = (token: string, body: object) =>
      t.app.request(`${URL}/${t.id}`, json(token, 'PUT', body));
    expect((await put('vorstand-token', aenderung)).status).toBe(200);
    expect(t.ueberlassungsZeilen.get(t.id)).toMatchObject({
      rechte: ['waren:verwalten', 'inventar:verwalten'],
      ende: tagNachher(heute, 30),
      besetzungId: t.besetzungId,
    });
    expect(
      (await put('vorstand-token', { ...aenderung, rechte: ['events:verwalten'] })).status,
    ).toBe(403);
    expect((await put('reader-token', aenderung)).status).toBe(403);
    expect((await put('member-token', aenderung)).status).toBe(403);
    expect(
      (await put('vorstand-token', { ...aenderung, ende: tagNachher(heute, -3) })).status,
    ).toBe(400);
    expect(
      (await t.app.request(`${URL}/nope`, json('vorstand-token', 'PUT', aenderung))).status,
    ).toBe(404);
  });

  it('lets only rechte:vergeben change a direct grant', async () => {
    const t = await mitUeberlassung(true);
    const put = (token: string) => t.app.request(`${URL}/${t.id}`, json(token, 'PUT', aenderung));
    expect((await put('vorstand-token')).status).toBe(403);
    expect((await put('admin-token')).status).toBe(200);
  });

  it('lets managers and the recipient end it, nobody else', async () => {
    const t = await mitUeberlassung();
    const del = (token: string) => t.app.request(`${URL}/${t.id}`, json(token, 'DELETE'));
    expect((await del('reader-token')).status).toBe(403);
    expect((await del('member-token')).status).toBe(200);
    expect(t.ueberlassungsZeilen.size).toBe(0);
    expect((await del('member-token')).status).toBe(404);

    const direkt = await mitUeberlassung(true);
    const delDirekt = (token: string) =>
      direkt.app.request(`${URL}/${direkt.id}`, json(token, 'DELETE'));
    expect((await delDirekt('vorstand-token')).status).toBe(403);
    expect((await delDirekt('admin-token')).status).toBe(200);
  });
});
