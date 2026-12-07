import { describe, expect, it } from 'vitest';
import { type Anleitung, type AnleitungListeEintrag } from '@c4/shared';
import { makeApp, bearer } from '../test/appTestHelfer';

describe('anleitungen', () => {
  const json = (token: string, method: string, body?: unknown) => ({
    method,
    headers: { ...bearer(token), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const doc = (text: string) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  const bildKey = (id: string, n = 1) =>
    `anleitungsbilder/${id}/00000000-0000-4000-8000-00000000000${n}.jpg`;

  async function setup() {
    const t = makeApp();
    t.userAdmin.konten.mockResolvedValue(
      new Map(
        ['a', 'r', 'm2'].map((sub) => [
          sub,
          { sub, kontoName: sub, username: `user-${sub}`, aktiviert: true, enabled: true },
        ]),
      ),
    );
    for (const sub of ['a', 'r', 'm2']) {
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
    await t.mitglieder.statusSetzen('r', 'extern');
    await t.mitglieder.statusSetzen('m2', 'mitglied');
    const anlegen = async (token = 'member-token', titel = 'Bar aufbauen') => {
      const res = await t.app.request(
        '/api/anleitungen',
        json(token, 'POST', { titel, beschreibung: 'Kurz' }),
      );
      return { res, id: ((await res.clone().json()) as { id: string }).id };
    };
    const laden = async (id: string, token = 'member-token') =>
      (await (
        await t.app.request(`/api/anleitungen/${id}`, json(token, 'GET'))
      ).json()) as Anleitung;
    const speichern = (token: string, id: string, a: Anleitung, patch: object = {}) =>
      t.app.request(
        `/api/anleitungen/${id}`,
        json(token, 'PUT', {
          titel: a.titel,
          beschreibung: a.beschreibung,
          geaendertAm: a.geaendertAm,
          schritte: [{ titel: 'Eins', inhalt: doc('Hallo'), bilder: [] }],
          ...patch,
        }),
      );
    return { ...t, anlegen, laden, speichern };
  }

  it('lets everybody including extern read, but only non-extern write', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    expect((await t.app.request('/api/anleitungen')).status).toBe(401);
    for (const token of ['reader-token', 'member-token', 'admin-token']) {
      expect((await t.app.request('/api/anleitungen', json(token, 'GET'))).status).toBe(200);
      expect((await t.app.request(`/api/anleitungen/${id}`, json(token, 'GET'))).status).toBe(200);
    }
    const a = await t.laden(id);
    const verboten = [
      t.app.request('/api/anleitungen', json('reader-token', 'POST', { titel: 'X' })),
      t.speichern('reader-token', id, a),
      t.app.request(`/api/anleitungen/${id}`, json('reader-token', 'DELETE')),
      t.app.request(`/api/anleitungen/${id}/bilder`, json('reader-token', 'POST', { groesse: 5 })),
    ];
    for (const res of await Promise.all(verboten)) expect(res.status).toBe(403);
  });

  it('creates, lists sorted by title and shows members with username and status', async () => {
    const t = await setup();
    await t.anlegen('member-token', 'Zapfanlage');
    const { res, id } = await t.anlegen('member-token', 'Bar aufbauen');
    expect(res.status).toBe(201);
    const liste = (await (
      await t.app.request('/api/anleitungen', json('reader-token', 'GET'))
    ).json()) as AnleitungListeEintrag[];
    expect(liste.map((e) => e.titel)).toEqual(['Bar aufbauen', 'Zapfanlage']);
    expect(liste[0]).toMatchObject({
      id,
      beschreibung: 'Kurz',
      schrittAnzahl: 0,
      schrittTitel: [],
      geaendertVon: { username: 'user-m2', status: 'mitglied' },
    });
    expect((await t.laden(id)).erstelltVon).toMatchObject({ username: 'user-m2' });
    expect(
      (await t.app.request('/api/anleitungen', json('member-token', 'POST', { titel: ' ' })))
        .status,
    ).toBe(400);
  });

  it('replaces the whole Anleitung, with presigned image URLs, and tracks who changed it', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    const a = await t.laden(id);
    const res = await t.speichern('admin-token', id, a, {
      titel: 'Bar neu',
      schritte: [
        { titel: 'Eins', inhalt: doc('Hallo'), bilder: [bildKey(id, 1), bildKey(id, 2)] },
        { titel: null, inhalt: doc('Zwei'), bilder: [] },
      ],
    });
    expect(res.status).toBe(200);
    const neu = (await res.json()) as Anleitung;
    expect(neu.titel).toBe('Bar neu');
    expect(neu.schritte.map((s) => s.titel)).toEqual(['Eins', null]);
    expect(neu.schritte[0]!.bilder).toEqual([
      { schluessel: bildKey(id, 1), url: `https://s3.example/${bildKey(id, 1)}` },
      { schluessel: bildKey(id, 2), url: `https://s3.example/${bildKey(id, 2)}` },
    ]);
    expect(neu.geaendertVon).toMatchObject({ username: 'user-a' });
    expect(neu.erstelltVon).toMatchObject({ username: 'user-m2' });
    expect(neu.geaendertAm).not.toBe(a.geaendertAm);
    const liste = (await (
      await t.app.request('/api/anleitungen', json('member-token', 'GET'))
    ).json()) as AnleitungListeEintrag[];
    expect(liste[0]).toMatchObject({ schrittAnzahl: 2, schrittTitel: ['Eins'] });
  });

  it('answers 409 when the loaded version is outdated and keeps the stored one', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    const geladen = await t.laden(id);
    expect((await t.speichern('member-token', id, geladen, { titel: 'Erster' })).status).toBe(200);
    const res = await t.speichern('admin-token', id, geladen, { titel: 'Zweiter' });
    expect(res.status).toBe(409);
    expect((await t.laden(id)).titel).toBe('Erster');
  });

  it('rejects image keys of another Anleitung or with a bad shape, and too many', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    const { id: fremd } = await t.anlegen('member-token', 'Andere');
    const a = await t.laden(id);
    const mitBildern = (bilder: string[]) => ({
      schritte: [{ titel: null, inhalt: doc('x'), bilder }],
    });
    for (const bilder of [
      [bildKey(fremd)],
      [`protokollbilder/${id}/00000000-0000-4000-8000-000000000001.jpg`],
      ['x.jpg'],
    ]) {
      expect((await t.speichern('member-token', id, a, mitBildern(bilder))).status).toBe(400);
    }
    const zuViele = Array.from({ length: 11 }, (_, i) =>
      bildKey(id, i % 9 === 0 ? 1 : (i % 9) + 1),
    );
    expect((await t.speichern('member-token', id, a, mitBildern(zuViele))).status).toBe(400);
    expect((await t.speichern('member-token', id, a, mitBildern([bildKey(id)]))).status).toBe(200);
  });

  it('rejects more than 50 steps and an invalid document', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    const a = await t.laden(id);
    const schritt = { titel: null, inhalt: doc('x'), bilder: [] };
    expect(
      (await t.speichern('member-token', id, a, { schritte: Array(51).fill(schritt) })).status,
    ).toBe(400);
    expect(
      (await t.speichern('member-token', id, a, { schritte: [{ ...schritt, inhalt: 'text' }] }))
        .status,
    ).toBe(400);
  });

  it('deletes images that are no longer referenced when saving', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    const eins = bildKey(id, 1);
    const zwei = bildKey(id, 2);
    const schritt = (bilder: string[]) => ({
      schritte: [{ titel: null, inhalt: doc('x'), bilder }],
    });
    const a1 = await t.laden(id);
    await t.speichern('member-token', id, a1, schritt([eins, zwei]));
    expect(t.anleitungsbilder.schluesselLoeschen).not.toHaveBeenCalled();
    const a2 = await t.laden(id);
    expect((await t.speichern('member-token', id, a2, schritt([zwei]))).status).toBe(200);
    expect(t.anleitungsbilder.schluesselLoeschen).toHaveBeenCalledWith([eins]);
  });

  it('prepares an image upload with the size check', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    const res = await t.app.request(
      `/api/anleitungen/${id}/bilder`,
      json('member-token', 'POST', { groesse: 1234 }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ schluessel: bildKey(id) });
    expect(t.anleitungsbilder.uploadVorbereiten).toHaveBeenCalledWith(id, 1234);
    for (const groesse of [0, 5 * 1024 * 1024 + 1]) {
      expect(
        (
          await t.app.request(
            `/api/anleitungen/${id}/bilder`,
            json('member-token', 'POST', { groesse }),
          )
        ).status,
      ).toBe(400);
    }
    expect(
      (
        await t.app.request(
          '/api/anleitungen/nope/bilder',
          json('member-token', 'POST', { groesse: 5 }),
        )
      ).status,
    ).toBe(404);
  });

  it('deletes the Anleitung with its images', async () => {
    const t = await setup();
    const { id } = await t.anlegen();
    const res = await t.app.request(`/api/anleitungen/${id}`, json('member-token', 'DELETE'));
    expect(res.status).toBe(200);
    expect(t.anleitungsbilder.loeschen).toHaveBeenCalledWith(id);
    expect(t.anleitungenListe.size).toBe(0);
    expect(
      (await t.app.request(`/api/anleitungen/${id}`, json('member-token', 'GET'))).status,
    ).toBe(404);
    expect(
      (await t.app.request(`/api/anleitungen/${id}`, json('member-token', 'DELETE'))).status,
    ).toBe(404);
  });
});
