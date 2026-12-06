import { describe, expect, it } from 'vitest';
import type {
  MonitorAnzeigeDto,
  MonitorDto,
  MonitorPlanDto,
  MonitorRessourceDto,
  MonitorTypDto,
} from '@c4/shared';
import { bearer, makeApp } from '../test/appTestHelfer';

const BILD = 'monitorbilder/00000000-0000-4000-8000-000000000001.jpg';
const BILD2 = 'monitorbilder/00000000-0000-4000-8000-000000000002.jpg';
const LOGO = 'monitorbilder/00000000-0000-4000-8000-000000000003.png';
const STIL = { punkte: 'square', eckenQuadrat: 'square', eckenPunkt: 'square' };

describe('monitor', () => {
  const json = (token: string, method: string, body?: unknown) => ({
    method,
    headers: { ...bearer(token), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  async function setup() {
    const t = makeApp();
    const anfrage = async <T>(
      method: string,
      pfad: string,
      body?: unknown,
      token = 'admin-token',
    ) => {
      const res = await t.app.request(`/api/monitor${pfad}`, json(token, method, body));
      return {
        res,
        dto: (await res
          .clone()
          .json()
          .catch(() => null)) as T,
      };
    };
    const typ = (await anfrage<MonitorTypDto>('POST', '/typen', { name: 'Eventwerbung' })).dto;
    const bild = (extra: object = {}) => ({
      art: 'bild',
      titel: 'Plakat',
      typId: typ.id,
      bildKey: BILD,
      ...extra,
    });
    const qr = (extra: object = {}) => ({
      art: 'qr',
      titel: 'Webseite',
      typId: typ.id,
      qrInhalt: 'https://c4-leipzig.de/',
      qrLogo: 'keins',
      qrStil: STIL,
      ...extra,
    });
    return { ...t, anfrage, typ, bild, qr };
  }

  it('needs the right monitor:verwalten', async () => {
    const t = await setup();
    expect((await t.app.request('/api/monitor/typen')).status).toBe(401);
    expect((await t.anfrage('GET', '/typen', undefined, 'member-token')).res.status).toBe(403);
    expect((await t.anfrage('GET', '/monitore', undefined, 'member-token')).res.status).toBe(403);
    expect((await t.anfrage('GET', '/typen')).res.status).toBe(200);
  });

  it('manages the types: unique names, archiving', async () => {
    const t = await setup();
    expect((await t.anfrage('POST', '/typen', { name: ' eventwerbung ' })).res.status).toBe(409);
    expect((await t.anfrage('POST', '/typen', { name: ' ' })).res.status).toBe(400);
    const anderer = (await t.anfrage<MonitorTypDto>('POST', '/typen', { name: 'Vereinsinfo' })).dto;
    expect(
      (await t.anfrage('PATCH', `/typen/${anderer.id}`, { name: 'EVENTWERBUNG' })).res.status,
    ).toBe(409);
    const archiviert = (
      await t.anfrage<MonitorTypDto>('PATCH', `/typen/${anderer.id}`, { archiviert: true })
    ).dto;
    expect(archiviert).toMatchObject({ name: 'Vereinsinfo', archiviert: true });
    expect(
      (await t.anfrage<MonitorTypDto>('PATCH', `/typen/${anderer.id}`, { archiviert: false })).dto
        .archiviert,
    ).toBe(false);
    expect((await t.anfrage('PATCH', '/typen/gibts-nicht', { name: 'X' })).res.status).toBe(404);
  });

  it('creates an image resource and validates by art', async () => {
    const t = await setup();
    const { res, dto } = await t.anfrage<MonitorRessourceDto>('POST', '/ressourcen', t.bild());
    expect(res.status).toBe(201);
    expect(dto).toMatchObject({
      art: 'bild',
      titel: 'Plakat',
      typName: 'Eventwerbung',
      status: 'aktiv',
      bildKey: BILD,
      bildUrl: `https://s3.example/${BILD}`,
    });
    const ohneBild = { art: 'bild', titel: 'X', typId: t.typ.id };
    expect((await t.anfrage('POST', '/ressourcen', ohneBild)).res.status).toBe(400);
    expect(
      (await t.anfrage('POST', '/ressourcen', t.bild({ bildKey: 'fremd/x.jpg' }))).res.status,
    ).toBe(400);
    expect(
      (await t.anfrage('POST', '/ressourcen', t.bild({ typId: 'gibts-nicht' }))).res.status,
    ).toBe(400);
  });

  it('creates a QR resource with side image, logo and style', async () => {
    const t = await setup();
    const { res, dto } = await t.anfrage<MonitorRessourceDto>(
      'POST',
      '/ressourcen',
      t.qr({ bildKey: BILD, qrBildFormat: 4 / 3, qrLogo: 'eigenes', qrLogoKey: LOGO }),
    );
    expect(res.status).toBe(201);
    expect(dto).toMatchObject({
      art: 'qr',
      qrInhalt: 'https://c4-leipzig.de/',
      qrBildFormat: 4 / 3,
      qrLogo: 'eigenes',
      logoUrl: `https://s3.example/${LOGO}`,
      qrStil: STIL,
    });
    // Rules per art.
    expect((await t.anfrage('POST', '/ressourcen', t.qr({ qrInhalt: ' ' }))).res.status).toBe(400);
    expect(
      (await t.anfrage('POST', '/ressourcen', t.qr({ qrInhalt: 'x'.repeat(2001) }))).res.status,
    ).toBe(400);
    expect((await t.anfrage('POST', '/ressourcen', t.qr({ bildKey: BILD }))).res.status).toBe(400);
    expect((await t.anfrage('POST', '/ressourcen', t.qr({ qrLogo: 'eigenes' }))).res.status).toBe(
      400,
    );
    expect(
      (await t.anfrage('POST', '/ressourcen', t.qr({ qrStil: { ...STIL, punkte: 'x' } }))).res
        .status,
    ).toBe(400);
    expect(
      (await t.anfrage('POST', '/ressourcen', t.qr({ bildKey: BILD, qrBildFormat: 9 }))).res.status,
    ).toBe(400);
  });

  it('stores the validity as Berlin days and derives the status', async () => {
    const t = await setup();
    const geplant = (
      await t.anfrage<MonitorRessourceDto>(
        'POST',
        '/ressourcen',
        t.bild({ startAm: '2999-01-01', ablaufAm: '2999-01-31' }),
      )
    ).dto;
    expect(geplant).toMatchObject({
      status: 'geplant',
      startAm: '2999-01-01',
      ablaufAm: '2999-01-31',
    });
    const abgelaufen = (
      await t.anfrage<MonitorRessourceDto>(
        'POST',
        '/ressourcen',
        t.bild({ ablaufAm: '2000-01-01' }),
      )
    ).dto;
    expect(abgelaufen).toMatchObject({ status: 'abgelaufen', ablaufAm: '2000-01-01' });
    expect(
      (
        await t.anfrage(
          'POST',
          '/ressourcen',
          t.bild({ startAm: '2026-05-02', ablaufAm: '2026-05-01' }),
        )
      ).res.status,
    ).toBe(400);
  });

  it('replaces images after saving and deletes them with the resource', async () => {
    const t = await setup();
    const id = (
      await t.anfrage<MonitorRessourceDto>(
        'POST',
        '/ressourcen',
        t.qr({ bildKey: BILD, qrBildFormat: 1, qrLogo: 'eigenes', qrLogoKey: LOGO }),
      )
    ).dto.id;
    // New side image: the old one goes, the logo stays.
    const { res } = await t.anfrage<MonitorRessourceDto>(
      'PATCH',
      `/ressourcen/${id}`,
      t.qr({ bildKey: BILD2, qrBildFormat: 1, qrLogo: 'eigenes', qrLogoKey: LOGO }),
    );
    expect(res.status).toBe(200);
    expect(t.monitorbilder.loeschen.mock.calls.map((c) => c[0])).toEqual([BILD]);
    // Removing the side image and the logo deletes both.
    t.monitorbilder.loeschen.mockClear();
    await t.anfrage('PATCH', `/ressourcen/${id}`, t.qr());
    expect(t.monitorbilder.loeschen.mock.calls.map((c) => c[0]).sort()).toEqual([BILD2, LOGO]);
    // Nothing is deleted when the new data is rejected.
    t.monitorbilder.loeschen.mockClear();
    const bad = await t.anfrage('PATCH', `/ressourcen/${id}`, t.qr({ qrInhalt: '' }));
    expect(bad.res.status).toBe(400);
    expect(t.monitorbilder.loeschen).not.toHaveBeenCalled();
    // Deleting the resource deletes the images.
    await t.anfrage('PATCH', `/ressourcen/${id}`, t.qr({ bildKey: BILD, qrBildFormat: 1 }));
    t.monitorbilder.loeschen.mockClear();
    expect((await t.anfrage('DELETE', `/ressourcen/${id}`)).res.status).toBe(200);
    expect(t.monitorbilder.loeschen.mock.calls.map((c) => c[0])).toEqual([BILD]);
    expect((await t.anfrage('GET', `/ressourcen/${id}`)).res.status).toBe(404);
  });

  it('does not change the art of a resource', async () => {
    const t = await setup();
    const id = (await t.anfrage<MonitorRessourceDto>('POST', '/ressourcen', t.bild())).dto.id;
    expect((await t.anfrage('PATCH', `/ressourcen/${id}`, t.qr())).res.status).toBe(409);
  });

  it('prepares an image upload', async () => {
    const t = await setup();
    const { res, dto } = await t.anfrage<{ uploadUrl: string; key: string }>(
      'POST',
      '/bilder/upload',
      {
        contentType: 'image/jpeg',
        groesse: 1000,
      },
    );
    expect(res.status).toBe(200);
    expect(dto.key).toBe(BILD);
    expect(
      (await t.anfrage('POST', '/bilder/upload', { contentType: 'image/gif', groesse: 1000 })).res
        .status,
    ).toBe(400);
    expect(
      (
        await t.anfrage('POST', '/bilder/upload', {
          contentType: 'image/jpeg',
          groesse: 11 * 1024 * 1024,
        })
      ).res.status,
    ).toBe(400);
  });

  it('saves plans with entries, checks them and removes entries of deleted resources', async () => {
    const t = await setup();
    const r = (await t.anfrage<MonitorRessourceDto>('POST', '/ressourcen', t.bild())).dto;
    const plan = {
      name: 'Standard',
      modus: 'reihenfolge',
      standardDauerS: 10,
      eintraege: [{ typId: t.typ.id }, { ressourceId: r.id, dauerS: 20 }],
    };
    const { res, dto } = await t.anfrage<MonitorPlanDto>('POST', '/plaene', plan);
    expect(res.status).toBe(201);
    expect(dto.eintraege).toMatchObject([
      { typId: t.typ.id, typName: 'Eventwerbung', ressourceId: null },
      { ressourceId: r.id, ressourceTitel: 'Plakat', ressourceArt: 'bild', dauerS: 20 },
    ]);
    expect((await t.anfrage('POST', '/plaene', plan)).res.status).toBe(409);
    expect(
      (await t.anfrage('POST', '/plaene', { ...plan, name: 'B', eintraege: [{ typId: 'x' }] })).res
        .status,
    ).toBe(400);
    expect(
      (
        await t.anfrage('POST', '/plaene', {
          ...plan,
          name: 'B',
          eintraege: [{ typId: t.typ.id, ressourceId: r.id }],
        })
      ).res.status,
    ).toBe(400);
    expect(
      (await t.anfrage('POST', '/plaene', { ...plan, name: 'B', standardDauerS: 0 })).res.status,
    ).toBe(400);
    const geaendert = (
      await t.anfrage<MonitorPlanDto>('PATCH', `/plaene/${dto.id}`, {
        ...plan,
        modus: 'zufall',
        eintraege: [{ ressourceId: r.id }],
      })
    ).dto;
    expect(geaendert).toMatchObject({ modus: 'zufall', anzahlEintraege: 1 });
    await t.anfrage('DELETE', `/ressourcen/${r.id}`);
    expect((await t.anfrage<MonitorPlanDto>('GET', `/plaene/${dto.id}`)).dto.eintraege).toEqual([]);
    expect((await t.anfrage('DELETE', `/plaene/${dto.id}`)).res.status).toBe(200);
    expect((await t.anfrage('GET', `/plaene/${dto.id}`)).res.status).toBe(404);
  });

  it('creates monitors with a reduced ratio and a link token', async () => {
    const t = await setup();
    const { res, dto } = await t.anfrage<MonitorDto>('POST', '/monitore', {
      name: 'Eingang',
      seitenverhaeltnisBreite: 16,
      seitenverhaeltnisHoehe: 10,
    });
    expect(res.status).toBe(201);
    expect(dto).toMatchObject({
      name: 'Eingang',
      seitenverhaeltnisBreite: 8,
      seitenverhaeltnisHoehe: 5,
      planId: null,
      zuletztGesehenAm: null,
    });
    expect(dto.token.length).toBeGreaterThan(30);
    // The list carries the token for the link field.
    const liste = await t.anfrage<MonitorDto[]>('GET', '/monitore');
    expect(liste.dto[0]?.token).toBe(dto.token);
    expect(
      (
        await t.anfrage('POST', '/monitore', {
          name: 'eingang',
          seitenverhaeltnisBreite: 16,
          seitenverhaeltnisHoehe: 9,
        })
      ).res.status,
    ).toBe(409);
    expect(
      (
        await t.anfrage('POST', '/monitore', {
          name: 'Bar',
          seitenverhaeltnisBreite: 0,
          seitenverhaeltnisHoehe: 9,
        })
      ).res.status,
    ).toBe(400);
    expect(
      (
        await t.anfrage('POST', '/monitore', {
          name: 'Bar',
          seitenverhaeltnisBreite: 16,
          seitenverhaeltnisHoehe: 9,
          planId: 'gibts-nicht',
        })
      ).res.status,
    ).toBe(400);
  });

  it('serves the public display by token and renews the token', async () => {
    const t = await setup();
    const bildRes = (await t.anfrage<MonitorRessourceDto>('POST', '/ressourcen', t.bild())).dto;
    const qrRes = (
      await t.anfrage<MonitorRessourceDto>(
        'POST',
        '/ressourcen',
        t.qr({ titel: 'QR', bildKey: BILD2, qrBildFormat: 1, qrLogo: 'c4' }),
      )
    ).dto;
    await t.anfrage('POST', '/ressourcen', t.bild({ titel: 'Alt', ablaufAm: '2000-01-01' }));
    const plan = (
      await t.anfrage<MonitorPlanDto>('POST', '/plaene', {
        name: 'Standard',
        modus: 'zufall',
        standardDauerS: 12,
        eintraege: [{ ressourceId: qrRes.id, dauerS: 30 }, { typId: t.typ.id }],
      })
    ).dto;
    const { dto: angelegt } = await t.anfrage<MonitorDto>('POST', '/monitore', {
      name: 'Eingang',
      seitenverhaeltnisBreite: 16,
      seitenverhaeltnisHoehe: 9,
      planId: plan.id,
    });

    // No Authorization header: the token is the credential.
    const res = await t.app.request(`/api/monitor/anzeige/${angelegt.token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const anzeige = (await res.json()) as MonitorAnzeigeDto;
    expect(anzeige).toMatchObject({
      name: 'Eingang',
      seitenverhaeltnis: { breite: 16, hoehe: 9 },
      plan: { modus: 'zufall' },
    });
    // The QR entry first (30 s), then the image; the expired one and the duplicate are gone.
    expect(anzeige.eintraege).toHaveLength(2);
    expect(anzeige.eintraege[0]).toEqual({
      id: qrRes.id,
      art: 'qr',
      bildUrl: `https://s3.example/${BILD2}`,
      qr: {
        inhalt: 'https://c4-leipzig.de/',
        bildFormat: 1,
        logo: 'c4',
        logoUrl: null,
        stil: STIL,
      },
      dauerS: 30,
    });
    expect(anzeige.eintraege[1]).toMatchObject({
      id: bildRes.id,
      art: 'bild',
      bildUrl: `https://s3.example/${BILD}`,
      qr: null,
      dauerS: 12,
    });

    // Last seen is written at most once a minute.
    const nachErstem = t.monitorZaehler.gesehenGeschrieben;
    expect(nachErstem).toBe(1);
    await t.app.request(`/api/monitor/anzeige/${angelegt.token}`);
    expect(t.monitorZaehler.gesehenGeschrieben).toBe(1);
    const liste = (await t.anfrage<{ zuletztGesehenAm: string | null }[]>('GET', '/monitore')).dto;
    expect(liste[0]?.zuletztGesehenAm).not.toBeNull();

    // Renewing makes the old link invalid.
    const neu = (await t.anfrage<MonitorDto>('POST', `/monitore/${angelegt.id}/token`)).dto;
    expect(neu.token).not.toBe(angelegt.token);
    expect((await t.anfrage<MonitorDto[]>('GET', '/monitore')).dto[0]?.token).toBe(neu.token);
    expect((await t.app.request(`/api/monitor/anzeige/${angelegt.token}`)).status).toBe(404);
    expect((await t.app.request(`/api/monitor/anzeige/${neu.token}`)).status).toBe(200);
    expect((await t.app.request('/api/monitor/anzeige/falsch')).status).toBe(404);
  });

  it('answers with an empty playlist without a plan, and skips archived types', async () => {
    const t = await setup();
    const { dto } = await t.anfrage<MonitorDto>('POST', '/monitore', {
      name: 'Leer',
      seitenverhaeltnisBreite: 9,
      seitenverhaeltnisHoehe: 16,
    });
    const leer = (await (
      await t.app.request(`/api/monitor/anzeige/${dto.token}`)
    ).json()) as MonitorAnzeigeDto;
    expect(leer).toMatchObject({ plan: null, eintraege: [] });
    await t.anfrage('POST', '/ressourcen', t.bild());
    const plan = (
      await t.anfrage<MonitorPlanDto>('POST', '/plaene', {
        name: 'P',
        modus: 'reihenfolge',
        standardDauerS: 10,
        eintraege: [{ typId: t.typ.id }],
      })
    ).dto;
    await t.anfrage('PATCH', `/monitore/${dto.id}`, {
      name: 'Leer',
      seitenverhaeltnisBreite: 9,
      seitenverhaeltnisHoehe: 16,
      planId: plan.id,
    });
    const vorschau = () =>
      t.anfrage<{ eintraege: unknown[] }>('GET', `/plaene/${plan.id}/vorschau`).then((r) => r.dto);
    expect((await vorschau()).eintraege).toHaveLength(1);
    await t.anfrage('PATCH', `/typen/${t.typ.id}`, { archiviert: true });
    expect((await vorschau()).eintraege).toHaveLength(0);
    // Deleting the plan detaches the monitor.
    await t.anfrage('DELETE', `/plaene/${plan.id}`);
    const m = (await t.anfrage<{ planId: string | null }[]>('GET', '/monitore')).dto[0];
    expect(m?.planId).toBeNull();
    expect((await t.anfrage('DELETE', `/monitore/${dto.id}`)).res.status).toBe(200);
    expect((await t.app.request(`/api/monitor/anzeige/${dto.token}`)).status).toBe(404);
  });
});
