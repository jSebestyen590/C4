import { describe, expect, it } from 'vitest';
import type { FeedbackDto, FeedbackListenEintragDto } from '@c4/shared';
import { makeApp, bearer } from '../test/appTestHelfer';

describe('feedback', () => {
  const json = (token: string, method: string, body?: unknown) => ({
    method,
    headers: { ...bearer(token), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const eingabe = { art: 'problem', titel: 'Kaputt', text: 'Die Seite lädt nicht.' };

  /**
   * Admin `a` and Posten holder `v` manage Feedback; `m2` writes it, `r` is a plain member.
   * Everybody has one push device (`https://push.example/<sub>`).
   */
  async function setup() {
    const t = makeApp();
    for (const sub of ['a', 'r', 'v', 'm2']) {
      await t.push.store.aboSpeichern(sub, {
        endpoint: `https://push.example/${sub}`,
        keys: { p256dh: 'p', auth: 'a' },
      });
    }
    t.posten.inhaberMitRecht.mockResolvedValue(['v']);
    t.userAdmin.rollen.mockResolvedValue(new Map([['a', ['admin']]]));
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
    const anlegen = async (token: string, body: unknown = eingabe) => {
      const res = await t.app.request('/api/feedback', json(token, 'POST', body));
      return { res, dto: (await res.clone().json()) as FeedbackDto };
    };
    const holen = async (token: string, id: string) =>
      (await (
        await t.app.request(`/api/feedback/${id}`, json(token, 'GET'))
      ).json()) as FeedbackDto;
    const kommentieren = (token: string, id: string, text = 'Hallo') =>
      t.app.request(`/api/feedback/${id}/kommentare`, json(token, 'POST', { text }));
    const status = (token: string, id: string, body: unknown) =>
      t.app.request(`/api/feedback/${id}/status`, json(token, 'POST', body));
    /** Endpoints that got a push since the last call, as the subs. */
    const empfaenger = () =>
      t.gesendet
        .splice(0)
        .map((g) => g.endpoint.replace('https://push.example/', ''))
        .sort();
    return { ...t, anlegen, holen, kommentieren, status, empfaenger };
  }

  it('needs a signed-in member', async () => {
    const t = await setup();
    expect((await t.app.request('/api/feedback')).status).toBe(401);
  });

  it('lets every member create and read Feedback with the author as member', async () => {
    const t = await setup();
    const { res, dto } = await t.anlegen('member-token', {
      ...eingabe,
      titel: ' Kaputt ',
      seite: '/kalender',
      geraet: 'Test 375x812',
    });
    expect(res.status).toBe(201);
    expect(dto).toMatchObject({
      art: 'problem',
      titel: 'Kaputt',
      status: 'offen',
      seite: '/kalender',
      geraet: 'Test 375x812',
      darfBearbeiten: true,
      darfVerwalten: false,
      ersteller: { sub: 'm2', username: 'user-m2' },
      anzahlKommentare: 0,
    });
    const gelesen = await t.holen('reader-token', dto.id);
    expect(gelesen).toMatchObject({ titel: 'Kaputt', darfBearbeiten: false, darfVerwalten: false });
    expect((await t.holen('admin-token', dto.id)).darfVerwalten).toBe(true);
    expect(
      (await t.app.request('/api/feedback/gibts-nicht', json('member-token', 'GET'))).status,
    ).toBe(404);
  });

  it('validates the input', async () => {
    const t = await setup();
    expect((await t.anlegen('member-token', { ...eingabe, titel: '  ' })).res.status).toBe(400);
    expect((await t.anlegen('member-token', { ...eingabe, art: 'x' })).res.status).toBe(400);
  });

  it('lists by status, newest activity first', async () => {
    const t = await setup();
    const eins = (await t.anlegen('member-token', { ...eingabe, titel: 'Eins' })).dto;
    const zwei = (await t.anlegen('member-token', { ...eingabe, titel: 'Zwei' })).dto;
    const drei = (await t.anlegen('member-token', { ...eingabe, titel: 'Drei' })).dto;
    const liste = async (query = '') =>
      (await (
        await t.app.request(`/api/feedback${query}`, json('reader-token', 'GET'))
      ).json()) as FeedbackListenEintragDto[];
    expect((await liste()).map((f) => f.titel)).toEqual(['Drei', 'Zwei', 'Eins']);
    // A comment moves Eins to the top; closing Zwei moves it to the other list.
    await t.kommentieren('reader-token', eins.id);
    await t.status('admin-token', zwei.id, { status: 'abgeschlossen' });
    const offen = await liste('?status=offen');
    expect(offen.map((f) => f.titel)).toEqual(['Eins', 'Drei']);
    expect(offen[0]!.anzahlKommentare).toBe(1);
    expect((await liste('?status=abgeschlossen')).map((f) => f.id)).toEqual([zwei.id]);
    expect(
      (await t.app.request('/api/feedback?status=x', json('reader-token', 'GET'))).status,
    ).toBe(400);
    expect(drei.id).toBeTruthy();
  });

  describe('edit and delete', () => {
    it('only the author edits and deletes, and only while open', async () => {
      const t = await setup();
      const { dto } = await t.anlegen('member-token');
      const neu = { art: 'idee', titel: 'Neu', text: 'Anders' };
      const patch = (token: string) =>
        t.app.request(`/api/feedback/${dto.id}`, json(token, 'PATCH', neu));
      expect((await patch('reader-token')).status).toBe(403);
      expect((await patch('admin-token')).status).toBe(403);
      const res = await patch('member-token');
      expect(res.status).toBe(200);
      const geaendert = (await res.json()) as FeedbackDto;
      expect(geaendert).toMatchObject({ art: 'idee', titel: 'Neu' });
      expect(geaendert.bearbeitetAm).not.toBeNull();
      expect(
        (await t.app.request(`/api/feedback/${dto.id}`, json('reader-token', 'DELETE'))).status,
      ).toBe(403);
      await t.status('admin-token', dto.id, { status: 'abgeschlossen' });
      expect((await patch('member-token')).status).toBe(409);
      expect(
        (await t.app.request(`/api/feedback/${dto.id}`, json('member-token', 'DELETE'))).status,
      ).toBe(409);
      expect(t.feedbackListe.has(dto.id)).toBe(true);
    });

    it('accepts only an own image key and removes the old image when replaced or dropped', async () => {
      const t = await setup();
      const key = 'feedbackbilder/m2/00000000-0000-4000-8000-000000000001.jpg';
      const fremd = 'feedbackbilder/r/00000000-0000-4000-8000-000000000001.jpg';
      expect((await t.anlegen('member-token', { ...eingabe, bildKey: fremd })).res.status).toBe(
        400,
      );
      expect(
        (await t.anlegen('member-token', { ...eingabe, bildKey: 'profilbilder/m2/x.png' })).res
          .status,
      ).toBe(400);
      const { dto } = await t.anlegen('member-token', { ...eingabe, bildKey: key });
      expect(dto.bildUrl).toBe(`https://s3.example/${key}`);
      const patch = (body: object) =>
        t.app.request(
          `/api/feedback/${dto.id}`,
          json('member-token', 'PATCH', { art: 'problem', titel: 'T', text: 'X', ...body }),
        );
      // Not mentioned: image stays.
      await patch({});
      expect(t.feedbackbilder.loeschen).not.toHaveBeenCalled();
      const key2 = 'feedbackbilder/m2/00000000-0000-4000-8000-000000000002.png';
      await patch({ bildKey: key2 });
      expect(t.feedbackbilder.loeschen).toHaveBeenLastCalledWith(key);
      await patch({ bildKey: null });
      expect(t.feedbackbilder.loeschen).toHaveBeenLastCalledWith(key2);
      expect((await t.holen('member-token', dto.id)).bildUrl).toBeNull();
    });

    it('delete removes the thread and the image', async () => {
      const t = await setup();
      const key = 'feedbackbilder/m2/00000000-0000-4000-8000-000000000001.jpg';
      const { dto } = await t.anlegen('member-token', { ...eingabe, bildKey: key });
      await t.kommentieren('reader-token', dto.id);
      expect(t.feedbackEintraege.size).toBe(1);
      const res = await t.app.request(`/api/feedback/${dto.id}`, json('member-token', 'DELETE'));
      expect(res.status).toBe(200);
      expect(t.feedbackListe.size).toBe(0);
      expect(t.feedbackEintraege.size).toBe(0);
      expect(t.feedbackbilder.loeschen).toHaveBeenCalledWith(key);
      expect(
        (await t.app.request(`/api/feedback/${dto.id}`, json('member-token', 'GET'))).status,
      ).toBe(404);
    });

    it('prepares an image upload below the own sub', async () => {
      const t = await setup();
      const res = await t.app.request(
        '/api/feedback/bild',
        json('member-token', 'POST', { contentType: 'image/jpeg', groesse: 1000 }),
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        key: 'feedbackbilder/m2/00000000-0000-4000-8000-000000000001.jpg',
      });
      const falsch = await t.app.request(
        '/api/feedback/bild',
        json('member-token', 'POST', { contentType: 'text/html', groesse: 1000 }),
      );
      expect(falsch.status).toBe(400);
    });
  });

  describe('comments', () => {
    it('are allowed only while open; only the author edits and deletes them', async () => {
      const t = await setup();
      const { dto } = await t.anlegen('member-token');
      const res = await t.kommentieren('reader-token', dto.id, 'Stimmt');
      expect(res.status).toBe(201);
      const mitKommentar = (await res.json()) as FeedbackDto;
      expect(mitKommentar.anzahlKommentare).toBe(1);
      const eintrag = mitKommentar.eintraege[0]!;
      expect(eintrag).toMatchObject({ typ: 'kommentar', text: 'Stimmt', darfBearbeiten: true });
      const url = `/api/feedback/${dto.id}/kommentare/${eintrag.id}`;
      expect(
        (await t.app.request(url, json('member-token', 'PATCH', { text: 'Fremd' }))).status,
      ).toBe(403);
      expect((await t.app.request(url, json('admin-token', 'DELETE'))).status).toBe(403);
      const bearbeitet = await t.app.request(
        url,
        json('reader-token', 'PATCH', { text: 'Stimmt!' }),
      );
      expect(bearbeitet.status).toBe(200);
      expect(((await bearbeitet.json()) as FeedbackDto).eintraege[0]).toMatchObject({
        text: 'Stimmt!',
        bearbeitetAm: expect.any(String),
      });
      // Status events are no comments and cannot be edited.
      await t.status('admin-token', dto.id, { status: 'abgeschlossen', kommentar: 'Erledigt' });
      const geschlossen = await t.holen('reader-token', dto.id);
      const ereignis = geschlossen.eintraege[1]!;
      expect(ereignis).toMatchObject({
        typ: 'abgeschlossen',
        text: 'Erledigt',
        darfBearbeiten: false,
      });
      expect(geschlossen.eintraege[0]!.darfBearbeiten).toBe(false);
      expect((await t.kommentieren('reader-token', dto.id)).status).toBe(409);
      expect(
        (await t.app.request(url, json('reader-token', 'PATCH', { text: 'Spät' }))).status,
      ).toBe(409);
      expect((await t.app.request(url, json('reader-token', 'DELETE'))).status).toBe(409);
      expect(
        (
          await t.app.request(
            `/api/feedback/${dto.id}/kommentare/${ereignis.id}`,
            json('admin-token', 'DELETE'),
          )
        ).status,
      ).toBe(404);
      // Reopened: the author may delete the comment again.
      await t.status('admin-token', dto.id, { status: 'offen' });
      const weg = await t.app.request(url, json('reader-token', 'DELETE'));
      expect(weg.status).toBe(200);
      expect((await t.holen('reader-token', dto.id)).anzahlKommentare).toBe(0);
    });

    it('rejects an empty comment', async () => {
      const t = await setup();
      const { dto } = await t.anlegen('member-token');
      expect((await t.kommentieren('reader-token', dto.id, '  ')).status).toBe(400);
    });
  });

  describe('status', () => {
    it('only with the right feedback:verwalten; a Posten holder may too', async () => {
      const t = await setup();
      const { dto } = await t.anlegen('member-token');
      expect((await t.status('member-token', dto.id, { status: 'abgeschlossen' })).status).toBe(
        403,
      );
      expect((await t.status('reader-token', dto.id, { status: 'abgeschlossen' })).status).toBe(
        403,
      );
      const res = await t.status('admin-token', dto.id, { status: 'abgeschlossen' });
      expect(res.status).toBe(200);
      const zu = (await res.json()) as FeedbackDto;
      expect(zu).toMatchObject({ status: 'abgeschlossen', darfBearbeiten: false });
      expect(zu.abgeschlossenVon).toMatchObject({ sub: 'a' });
      expect(zu.eintraege.map((e) => e.typ)).toEqual(['abgeschlossen']);
      expect((await t.status('admin-token', dto.id, { status: 'abgeschlossen' })).status).toBe(409);
      const auf = (await (
        await t.status('admin-token', dto.id, { status: 'offen' })
      ).json()) as FeedbackDto;
      expect(auf).toMatchObject({ status: 'offen', abgeschlossenVon: null, abgeschlossenAm: null });
      expect(auf.eintraege.map((e) => e.typ)).toEqual(['abgeschlossen', 'wiedergeoeffnet']);
    });
  });

  describe('push', () => {
    it('feedback.neu goes to everybody with the right except the author', async () => {
      const t = await setup();
      await t.anlegen('member-token');
      expect(t.empfaenger()).toEqual(['a', 'v']);
      // A manager writing Feedback does not notify themselves.
      await t.anlegen('admin-token');
      expect(t.empfaenger()).toEqual(['v']);
    });

    it('feedback.kommentar goes to managers and the author, without the commenter and deduplicated', async () => {
      const t = await setup();
      const { dto } = await t.anlegen('member-token');
      t.empfaenger();
      await t.kommentieren('reader-token', dto.id, 'Von einem Mitglied');
      expect(t.empfaenger()).toEqual(['a', 'm2', 'v']);
      // The author comments: managers only.
      await t.kommentieren('member-token', dto.id);
      expect(t.empfaenger()).toEqual(['a', 'v']);
      // A manager comments: the other manager and the author.
      await t.kommentieren('admin-token', dto.id, 'x'.repeat(500));
      const g = t.gesendet.splice(0);
      expect(g.map((x) => x.endpoint.replace('https://push.example/', '')).sort()).toEqual([
        'm2',
        'v',
      ]);
      expect(g[0]!.text.length).toBeLessThan(200);
      expect(g[0]!.url).toBe(`/app/feedback/${dto.id}`);
      // The author is also a manager: counted once.
      t.posten.inhaberMitRecht.mockResolvedValue(['v', 'm2']);
      await t.kommentieren('reader-token', dto.id);
      expect(t.empfaenger()).toEqual(['a', 'm2', 'v']);
    });

    it('feedback.status goes to the author unless they acted themselves', async () => {
      const t = await setup();
      const { dto } = await t.anlegen('member-token');
      t.empfaenger();
      await t.status('admin-token', dto.id, { status: 'abgeschlossen', kommentar: 'Behoben' });
      const g = t.gesendet.splice(0);
      expect(g).toHaveLength(1);
      expect(g[0]).toMatchObject({
        endpoint: 'https://push.example/m2',
        titel: 'Feedback abgeschlossen',
      });
      expect(g[0]!.text).toContain('Behoben');
      await t.status('admin-token', dto.id, { status: 'offen' });
      expect(t.gesendet.splice(0)[0]!.titel).toBe('Feedback wieder geöffnet');
      // The author is a manager and closes it themselves: nobody is told.
      t.userAdmin.rollen.mockResolvedValue(new Map([['a', ['admin']]]));
      const eigen = await t.anlegen('admin-token');
      t.empfaenger();
      await t.status('admin-token', eigen.dto.id, { status: 'abgeschlossen' });
      expect(t.empfaenger()).toEqual([]);
    });
  });
});
