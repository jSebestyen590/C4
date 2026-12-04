import { describe, expect, it } from 'vitest';
import {
  bausteinErzeugen,
  protokollLeer,
  type ThemaDetailDto,
  type ThemaKommentarDto,
  type ThemaListeDto,
} from '@c4/shared';
import { makeApp, bearer } from '../test/appTestHelfer';

describe('themen', () => {
  const json = (token: string, method: string, body?: unknown) => ({
    method,
    headers: { ...bearer(token), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const eingabe = {
    titel: ' Hausordnung ',
    beschreibung: 'Zeile 1\nZeile 2',
    abschnitt: 'sonstiges',
  };

  /** App with profiles for a (admin), r, v, m2 (usernames `user-<sub>`); `m2` is a Mitglied. */
  async function setup() {
    const t = makeApp();
    const subs = ['a', 'r', 'v', 'm2'];
    t.userAdmin.konten.mockResolvedValue(
      new Map(
        subs.map((sub) => [
          sub,
          { sub, kontoName: sub, username: `user-${sub}`, aktiviert: true, enabled: true },
        ]),
      ),
    );
    for (const sub of subs) {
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
    await t.mitglieder.statusSetzen('m2', 'mitglied');
    // `v` holds a Posten with the right to manage Themen.
    t.posten.rechteVon.mockImplementation(async (sub: string) =>
      sub === 'v' ? ['themen:verwalten' as const] : [],
    );
    const anfrage = (token: string, methode: string, pfad: string, body?: unknown) =>
      t.app.request(`/api/themen${pfad}`, json(token, methode, body));
    const anlegen = async (token = 'member-token', body: unknown = eingabe) => {
      const res = await anfrage(token, 'POST', '', body);
      return { res, thema: (await res.clone().json()) as ThemaDetailDto };
    };
    const detail = async (id: string, token = 'member-token') =>
      (await (await anfrage(token, 'GET', `/${id}`)).json()) as ThemaDetailDto;
    /** A closed normal protocol whose document holds the Thema. */
    const protokollMitThema = async (themaId: string, erledigt = false) => {
      const dok = protokollLeer();
      dok.content[1]!.content = [bausteinBauen(themaId, erledigt)];
      const id = await t.protokolle.anlegen(
        { eventId: 's1', inhalt: JSON.stringify(dok), kopf: '{}' },
        'a',
      );
      await t.protokolle.statusSetzen(id, 'abgeschlossen', '{}', 1, 'a');
      return id;
    };
    return { ...t, anfrage, anlegen, detail, protokollMitThema };
  }

  const bausteinBauen = (themaId: string, erledigt: boolean) =>
    bausteinErzeugen(
      'bausteinSitzungsthema',
      { themaId, titel: 'T', beschreibung: '', eingereichtVon: 'm2', erledigt },
      [{ type: 'paragraph', content: [{ type: 'text', text: 'Notiz' }] }],
    );

  it('needs a signed-in member', async () => {
    const t = await setup();
    expect((await t.app.request('/api/themen')).status).toBe(401);
    expect((await t.app.request('/api/themen/x')).status).toBe(401);
  });

  it('submits a Thema and shows the submitter with username and status', async () => {
    const t = await setup();
    const { res, thema } = await t.anlegen();
    expect(res.status).toBe(201);
    expect(thema).toMatchObject({
      titel: 'Hausordnung',
      beschreibung: 'Zeile 1\nZeile 2',
      abschnitt: 'sonstiges',
      status: 'offen',
      kommentarAnzahl: 0,
      geschlossenVon: null,
      geschlossenDurch: null,
      verlauf: [],
      kommentare: [],
      kannBearbeiten: true,
      kannStatusAendern: true,
      kannLoeschen: true,
    });
    expect(thema.erstelltVon).toMatchObject({
      sub: 'm2',
      username: 'user-m2',
      status: 'mitglied',
    });
  });

  it('validates the input in German and defaults the Abschnitt', async () => {
    const t = await setup();
    const leer = await t.anlegen('member-token', { titel: '  ' });
    expect(leer.res.status).toBe(400);
    expect(JSON.stringify(await leer.res.clone().json())).toContain('Bitte gib einen Titel an.');
    expect((await t.anlegen('member-token', { titel: 'x'.repeat(201) })).res.status).toBe(400);
    expect(
      (await t.anlegen('member-token', { titel: 'a', abschnitt: 'vergangenes' })).res.status,
    ).toBe(400);
    const { thema } = await t.anlegen('member-token', { titel: 'Nur Titel' });
    expect(thema).toMatchObject({ beschreibung: '', abschnitt: 'gegenwaertiges' });
  });

  it('lists by status with comment counts, oldest first', async () => {
    const t = await setup();
    const a = (await t.anlegen('member-token', { titel: 'A' })).thema;
    const b = (await t.anlegen('reader-token', { titel: 'B' })).thema;
    await t.anfrage('reader-token', 'POST', `/${a.id}/kommentare`, { text: 'Hallo' });
    await t.anfrage('admin-token', 'POST', `/${b.id}/schliessen`);
    const liste = async (status = '') =>
      (await (await t.anfrage('member-token', 'GET', status)).json()) as ThemaListeDto[];
    expect((await liste()).map((x) => x.titel)).toEqual(['A', 'B']);
    const offen = await liste('?status=offen');
    expect(offen.map((x) => [x.titel, x.kommentarAnzahl])).toEqual([['A', 1]]);
    const zu = await liste('?status=geschlossen');
    expect(zu).toHaveLength(1);
    expect(zu[0]).toMatchObject({
      titel: 'B',
      geschlossenDurch: null,
      geschlossenVon: { sub: 'a', username: 'user-a' },
    });
    expect((await t.anfrage('member-token', 'GET', '?status=egal')).status).toBe(400);
  });

  it('edits for the submitter and themen:verwalten only, and only while open', async () => {
    const t = await setup();
    const { thema } = await t.anlegen();
    const neu = { titel: 'Neu', beschreibung: '', abschnitt: 'gegenwaertiges' };
    expect((await t.anfrage('reader-token', 'PUT', `/${thema.id}`, neu)).status).toBe(403);
    const vomPosten = await t.anfrage('vorstand-token', 'PUT', `/${thema.id}`, neu);
    expect(vomPosten.status).toBe(200);
    expect(await vomPosten.json()).toMatchObject({ titel: 'Neu', abschnitt: 'gegenwaertiges' });
    expect(
      (await t.anfrage('member-token', 'PUT', `/${thema.id}`, { ...neu, titel: 'Eigen' })).status,
    ).toBe(200);
    expect((await t.anfrage('admin-token', 'PUT', '/gibtsnicht', neu)).status).toBe(404);
    await t.anfrage('member-token', 'POST', `/${thema.id}/schliessen`);
    const zu = await t.anfrage('member-token', 'PUT', `/${thema.id}`, neu);
    expect(zu.status).toBe(409);
    expect(await t.detail(thema.id)).toMatchObject({ kannBearbeiten: false, titel: 'Eigen' });
  });

  it('closes outside a protocol and reopens', async () => {
    const t = await setup();
    const { thema } = await t.anlegen();
    expect((await t.anfrage('reader-token', 'POST', `/${thema.id}/schliessen`)).status).toBe(403);
    const zu = await t.anfrage('member-token', 'POST', `/${thema.id}/schliessen`);
    expect(zu.status).toBe(200);
    expect(await zu.json()).toMatchObject({
      status: 'geschlossen',
      geschlossenVon: { sub: 'm2' },
      geschlossenDurch: null,
    });
    expect((await t.anfrage('member-token', 'POST', `/${thema.id}/schliessen`)).status).toBe(409);
    expect((await t.anfrage('reader-token', 'POST', `/${thema.id}/oeffnen`)).status).toBe(403);
    const offen = await t.anfrage('admin-token', 'POST', `/${thema.id}/oeffnen`);
    expect(await offen.json()).toMatchObject({
      status: 'offen',
      geschlossenVon: null,
      geschlossenAm: null,
    });
    expect((await t.anfrage('admin-token', 'POST', `/${thema.id}/oeffnen`)).status).toBe(409);
  });

  it('deletes with the comments, but not when a closed protocol holds it', async () => {
    const t = await setup();
    const { thema } = await t.anlegen();
    await t.anfrage('reader-token', 'POST', `/${thema.id}/kommentare`, { text: 'Hi' });
    expect((await t.anfrage('reader-token', 'DELETE', `/${thema.id}`)).status).toBe(403);
    expect((await t.anfrage('member-token', 'DELETE', `/${thema.id}`)).status).toBe(200);
    expect((await t.anfrage('member-token', 'GET', `/${thema.id}`)).status).toBe(404);
    expect(t.themenListe.size).toBe(0);
    expect(await t.themen.kommentare(thema.id)).toEqual([]);

    const gesperrt = (await t.anlegen()).thema;
    await t.protokollMitThema(gesperrt.id);
    const res = await t.anfrage('admin-token', 'DELETE', `/${gesperrt.id}`);
    expect(res.status).toBe(409);
    expect(await t.detail(gesperrt.id)).toMatchObject({ kannLoeschen: false });
  });

  it('shows the notes of closed normal protocols in the Verlauf', async () => {
    const t = await setup();
    const { thema } = await t.anlegen();
    const pid = await t.protokollMitThema(thema.id, true);
    // An open draft with the Thema does not count.
    const dok = protokollLeer();
    dok.content[1]!.content = [bausteinBauen(thema.id, false)];
    await t.protokolle.anlegen({ eventId: 's2', inhalt: JSON.stringify(dok), kopf: '{}' }, 'a');
    const d = await t.detail(thema.id);
    expect(d.verlauf).toHaveLength(1);
    expect(d.verlauf[0]).toMatchObject({ protokollId: pid, erledigt: true });
    expect(d.verlauf[0]!.notizen).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'Notiz' }] },
    ]);
  });

  it('comments, edits own comments and deletes with themen:verwalten', async () => {
    const t = await setup();
    const { thema } = await t.anlegen();
    const neu = await t.anfrage('reader-token', 'POST', `/${thema.id}/kommentare`, {
      text: ' Ja ',
    });
    expect(neu.status).toBe(201);
    const kommentar = (await neu.json()) as ThemaKommentarDto;
    expect(kommentar).toMatchObject({
      text: 'Ja',
      geaendertAm: null,
      eigener: true,
      loeschbar: true,
      verfasstVon: { sub: 'r', username: 'user-r', status: 'anwaerter' },
    });
    expect(
      (await t.anfrage('reader-token', 'POST', `/${thema.id}/kommentare`, { text: ' ' })).status,
    ).toBe(400);
    expect((await t.anfrage('reader-token', 'POST', '/x/kommentare', { text: 'a' })).status).toBe(
      404,
    );

    const pfad = `/${thema.id}/kommentare/${kommentar.id}`;
    expect((await t.anfrage('member-token', 'PUT', pfad, { text: 'Fremd' })).status).toBe(403);
    expect((await t.anfrage('admin-token', 'PUT', pfad, { text: 'Admin' })).status).toBe(403);
    const geaendert = await t.anfrage('reader-token', 'PUT', pfad, { text: 'Nein' });
    expect(await geaendert.json()).toMatchObject({ text: 'Nein', eigener: true });
    const d = await t.detail(thema.id, 'member-token');
    expect(d.kommentare).toHaveLength(1);
    expect(d.kommentare[0]).toMatchObject({ eigener: false, loeschbar: false });
    expect(d.kommentare[0]!.geaendertAm).not.toBeNull();
    expect(d.kommentarAnzahl).toBe(1);

    // Another Thema's id does not reach the comment.
    const anderes = (await t.anlegen()).thema;
    expect(
      (await t.anfrage('reader-token', 'DELETE', `/${anderes.id}/kommentare/${kommentar.id}`))
        .status,
    ).toBe(404);
    expect((await t.anfrage('member-token', 'DELETE', pfad)).status).toBe(403);
    expect((await t.anfrage('vorstand-token', 'DELETE', pfad)).status).toBe(200);
    expect((await t.detail(thema.id)).kommentare).toEqual([]);
  });
});
