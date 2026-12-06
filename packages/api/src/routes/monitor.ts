import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  berlinTagAnfang,
  berlinTagEnde,
  heuteBerlin,
  istMonitorBildSchluessel,
  kuerzeVerhaeltnis,
  monitorBildUploadSchema,
  monitorGueltig,
  monitorPlanSchema,
  monitorRessourceSchema,
  monitorSchema,
  monitorTypAendernSchema,
  monitorTypSchema,
  type MonitorAnzeigeDto,
  type MonitorAnzeigeEintragDto,
  type MonitorBildUploadDto,
  type MonitorDto,
  type MonitorMitTokenDto,
  type MonitorPlanDto,
  type MonitorPlanListenDto,
  type MonitorPlaylistDto,
  type MonitorRessourceDto,
  type MonitorRessourceEingabe,
  type MonitorTypDto,
} from '@c4/shared';
import { bestEffort } from '../benachrichtigungen';
import {
  MonitorNameDoppelt,
  monitorTokenErzeugen,
  monitorTokenHash,
  type MonitorDaten,
  type MonitorPlanDaten,
  type MonitorPlanEintragDaten,
  type MonitorRessourceDaten,
  type MonitorRessourceSchreiben,
  type MonitorTypDaten,
} from '../monitor';
import { monitorPlaylist } from '../monitorPlaylist';
import { requirePermission, type AuthEnv } from '../auth';
import type { RoutenKontext } from './kontext';

const iso = (d: Date) => d.toISOString();

export const monitorRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, gefunden } = ctx;
  const verwalten = requirePermission('monitor:verwalten');

  /** A name that is taken answers 409 instead of 500. */
  const mitNamen = async <T>(aufgabe: () => Promise<T>, was: string): Promise<T> => {
    try {
      return await aufgabe();
    } catch (err) {
      if (err instanceof MonitorNameDoppelt) {
        throw new HTTPException(409, { message: `Es gibt bereits ${was} mit diesem Namen.` });
      }
      throw err;
    }
  };

  const typDto = (t: MonitorTypDaten): MonitorTypDto => ({
    id: t.id,
    name: t.name,
    archiviert: t.archiviertAm !== null,
  });

  const ressourceDto = async (
    r: MonitorRessourceDaten,
    typen: ReadonlyMap<string, MonitorTypDaten>,
    jetzt: Date,
  ): Promise<MonitorRessourceDto> => {
    const gemeinsam = {
      id: r.id,
      titel: r.titel,
      typId: r.typId,
      typName: typen.get(r.typId)?.name ?? '',
      startAm: r.startAm && heuteBerlin(r.startAm),
      ablaufAm: r.ablaufAm && heuteBerlin(r.ablaufAm),
      status: monitorGueltig(r.startAm, r.ablaufAm, jetzt),
      erstelltAm: iso(r.erstelltAm),
      geaendertAm: iso(r.geaendertAm),
    };
    const url = (key: string | null) => (key ? deps.monitorbilder.anzeigeUrl(key) : null);
    if (r.art === 'bild') {
      return { ...gemeinsam, art: 'bild', bildKey: r.bildKey!, bildUrl: (await url(r.bildKey))! };
    }
    return {
      ...gemeinsam,
      art: 'qr',
      qrInhalt: r.qrInhalt ?? '',
      bildKey: r.bildKey,
      bildUrl: await url(r.bildKey),
      qrBildFormat: r.qrBildFormat,
      qrLogo: r.qrLogo ?? 'keins',
      qrLogoKey: r.qrLogoKey,
      logoUrl: await url(r.qrLogoKey),
      qrStil: r.qrStil ?? { punkte: 'square', eckenQuadrat: 'square', eckenPunkt: 'square' },
    };
  };

  const typenNachId = async () => new Map((await deps.monitor.typen()).map((t) => [t.id, t]));

  const ressourceLaden = async (id: string) =>
    gefunden(await deps.monitor.ressource(id), 'Ressource nicht gefunden');

  const bildKeyPruefen = (...keys: (string | null | undefined)[]) => {
    for (const key of keys) {
      if (key && !istMonitorBildSchluessel(key)) {
        throw new HTTPException(400, { message: 'Ungültiges Bild.' });
      }
    }
  };

  const bildLoeschen = (key: string | null) =>
    key ? bestEffort(() => deps.monitorbilder.loeschen(key)) : Promise.resolve();

  /** The data of the form as stored; checks the type and the image keys. */
  const alsSchreiben = async (e: MonitorRessourceEingabe): Promise<MonitorRessourceSchreiben> => {
    const typ = (await deps.monitor.typen()).find((t) => t.id === e.typId);
    if (!typ) throw new HTTPException(400, { message: 'Der Typ existiert nicht.' });
    const frist = {
      startAm: e.startAm ? berlinTagAnfang(e.startAm) : null,
      ablaufAm: e.ablaufAm ? berlinTagEnde(e.ablaufAm) : null,
    };
    if (e.art === 'bild') {
      bildKeyPruefen(e.bildKey);
      return {
        titel: e.titel,
        typId: e.typId,
        art: 'bild',
        bildKey: e.bildKey,
        qrInhalt: null,
        qrBildFormat: null,
        qrLogo: null,
        qrLogoKey: null,
        qrStil: null,
        ...frist,
      };
    }
    bildKeyPruefen(e.bildKey, e.qrLogoKey);
    return {
      titel: e.titel,
      typId: e.typId,
      art: 'qr',
      bildKey: e.bildKey ?? null,
      qrInhalt: e.qrInhalt,
      qrBildFormat: e.qrBildFormat ?? null,
      qrLogo: e.qrLogo,
      qrLogoKey: e.qrLogoKey ?? null,
      qrStil: e.qrStil,
      ...frist,
    };
  };

  const eintragDtos = async (
    plan: Pick<MonitorPlanDaten, 'standardDauerS'>,
    eintraege: readonly MonitorPlanEintragDaten[],
    jetzt: Date,
  ): Promise<MonitorAnzeigeEintragDto[]> => {
    const [ressourcen, typen] = await Promise.all([
      deps.monitor.ressourcen(),
      deps.monitor.typen(),
    ]);
    const archiviert = new Set(typen.filter((t) => t.archiviertAm).map((t) => t.id));
    const liste = monitorPlaylist(plan, eintraege, ressourcen, archiviert, jetzt);
    const url = (key: string | null) => (key ? deps.monitorbilder.anzeigeUrl(key) : null);
    return Promise.all(
      liste.map(async ({ ressource: r, dauerS }): Promise<MonitorAnzeigeEintragDto> => ({
        id: r.id,
        art: r.art,
        bildUrl: await url(r.bildKey),
        qr:
          r.art === 'qr' && r.qrStil
            ? {
                inhalt: r.qrInhalt ?? '',
                bildFormat: r.qrBildFormat,
                logo: r.qrLogo ?? 'keins',
                logoUrl: await url(r.qrLogoKey),
                stil: r.qrStil,
              }
            : null,
        dauerS,
      })),
    );
  };

  const playlist = async (planId: string | null, jetzt: Date): Promise<MonitorPlaylistDto> => {
    const daten = planId ? await deps.monitor.plan(planId) : undefined;
    if (!daten) return { plan: null, eintraege: [], abgerufenAm: iso(jetzt) };
    return {
      plan: { modus: daten.plan.modus },
      eintraege: await eintragDtos(daten.plan, daten.eintraege, jetzt),
      abgerufenAm: iso(jetzt),
    };
  };

  const planListenDto = (p: MonitorPlanDaten): MonitorPlanListenDto => ({
    id: p.id,
    name: p.name,
    modus: p.modus,
    standardDauerS: p.standardDauerS,
    anzahlEintraege: p.anzahlEintraege,
  });

  const planDto = async (id: string): Promise<MonitorPlanDto> => {
    const { plan, eintraege } = gefunden(await deps.monitor.plan(id), 'Plan nicht gefunden');
    const [typen, ressourcen, monitore] = await Promise.all([
      typenNachId(),
      deps.monitor.ressourcen(),
      deps.monitor.monitore(),
    ]);
    const nachId = new Map(ressourcen.map((r) => [r.id, r]));
    return {
      ...planListenDto(plan),
      eintraege: eintraege.map((e) => ({
        typId: e.typId,
        typName: e.typId ? (typen.get(e.typId)?.name ?? '') : null,
        ressourceId: e.ressourceId,
        ressourceTitel: e.ressourceId ? (nachId.get(e.ressourceId)?.titel ?? '') : null,
        ressourceArt: e.ressourceId ? (nachId.get(e.ressourceId)?.art ?? null) : null,
        dauerS: e.dauerS,
      })),
      monitore: monitore.filter((m) => m.planId === id).map((m) => m.name),
    };
  };

  /** Checks that the entries point to existing types and resources. */
  const planPruefen = async (eintraege: readonly MonitorPlanEintragDaten[]) => {
    const [typen, ressourcen] = await Promise.all([typenNachId(), deps.monitor.ressourcen()]);
    const ids = new Set(ressourcen.map((r) => r.id));
    for (const e of eintraege) {
      if (e.typId ? !typen.has(e.typId) : !e.ressourceId || !ids.has(e.ressourceId)) {
        throw new HTTPException(400, { message: 'Ein Eintrag des Plans existiert nicht mehr.' });
      }
    }
  };

  const monitorDto = async (
    m: MonitorDaten,
    plaene?: readonly MonitorPlanDaten[],
  ): Promise<MonitorDto> => {
    const liste = plaene ?? (await deps.monitor.plaene());
    return {
      id: m.id,
      name: m.name,
      seitenverhaeltnisBreite: m.seitenverhaeltnisBreite,
      seitenverhaeltnisHoehe: m.seitenverhaeltnisHoehe,
      planId: m.planId,
      planName: liste.find((p) => p.id === m.planId)?.name ?? null,
      zuletztGesehenAm: m.zuletztGesehenAm && iso(m.zuletztGesehenAm),
      erstelltAm: iso(m.erstelltAm),
    };
  };

  const monitorSchreiben = async (e: {
    name: string;
    seitenverhaeltnisBreite: number;
    seitenverhaeltnisHoehe: number;
    planId?: string | null;
  }) => {
    if (e.planId && !(await deps.monitor.plan(e.planId))) {
      throw new HTTPException(400, { message: 'Der Plan existiert nicht.' });
    }
    const v = kuerzeVerhaeltnis(e.seitenverhaeltnisBreite, e.seitenverhaeltnisHoehe);
    return {
      name: e.name,
      seitenverhaeltnisBreite: v.breite,
      seitenverhaeltnisHoehe: v.hoehe,
      planId: e.planId ?? null,
    };
  };

  return (
    new Hono<AuthEnv>()
      // Typen
      .get('/monitor/typen', auth, verwalten, async (c) =>
        c.json((await deps.monitor.typen()).map(typDto)),
      )
      .post('/monitor/typen', auth, verwalten, zValidator('json', monitorTypSchema), async (c) => {
        const t = await mitNamen(
          () => deps.monitor.typAnlegen(c.req.valid('json').name),
          'einen Typ',
        );
        return c.json(typDto(t), 201);
      })
      .patch(
        '/monitor/typen/:id',
        auth,
        verwalten,
        zValidator('json', monitorTypAendernSchema),
        async (c) => {
          const t = gefunden(
            await mitNamen(
              () => deps.monitor.typAendern(c.req.param('id'), c.req.valid('json')),
              'einen Typ',
            ),
            'Typ nicht gefunden',
          );
          return c.json(typDto(t));
        },
      )

      // Ressourcen
      .post(
        '/monitor/bilder/upload',
        auth,
        verwalten,
        zValidator('json', monitorBildUploadSchema),
        async (c) => {
          const { contentType, groesse } = c.req.valid('json');
          const dto: MonitorBildUploadDto = await deps.monitorbilder.uploadVorbereiten(
            contentType,
            groesse,
          );
          return c.json(dto);
        },
      )
      .get('/monitor/ressourcen', auth, verwalten, async (c) => {
        const [ressourcen, typen] = await Promise.all([deps.monitor.ressourcen(), typenNachId()]);
        const jetzt = new Date();
        return c.json(await Promise.all(ressourcen.map((r) => ressourceDto(r, typen, jetzt))));
      })
      .get('/monitor/ressourcen/:id', auth, verwalten, async (c) =>
        c.json(
          await ressourceDto(
            await ressourceLaden(c.req.param('id')),
            await typenNachId(),
            new Date(),
          ),
        ),
      )
      .post(
        '/monitor/ressourcen',
        auth,
        verwalten,
        zValidator('json', monitorRessourceSchema),
        async (c) => {
          const id = await deps.monitor.ressourceAnlegen(
            await alsSchreiben(c.req.valid('json')),
            c.get('user').sub,
          );
          return c.json(
            await ressourceDto(await ressourceLaden(id), await typenNachId(), new Date()),
            201,
          );
        },
      )
      .patch(
        '/monitor/ressourcen/:id',
        auth,
        verwalten,
        zValidator('json', monitorRessourceSchema),
        async (c) => {
          const id = c.req.param('id');
          const alt = await ressourceLaden(id);
          const eingabe = c.req.valid('json');
          if (eingabe.art !== alt.art) {
            throw new HTTPException(409, {
              message: 'Die Art einer Ressource kann nicht geändert werden.',
            });
          }
          const neu = await alsSchreiben(eingabe);
          gefunden(await deps.monitor.ressourceAendern(id, neu), 'Ressource nicht gefunden');
          // Replaced images go only after the new data is saved.
          for (const key of [alt.bildKey, alt.qrLogoKey]) {
            if (key && key !== neu.bildKey && key !== neu.qrLogoKey) await bildLoeschen(key);
          }
          return c.json(
            await ressourceDto(await ressourceLaden(id), await typenNachId(), new Date()),
          );
        },
      )
      .delete('/monitor/ressourcen/:id', auth, verwalten, async (c) => {
        const id = c.req.param('id');
        const alt = await ressourceLaden(id);
        gefunden(await deps.monitor.ressourceLoeschen(id), 'Ressource nicht gefunden');
        await bildLoeschen(alt.bildKey);
        await bildLoeschen(alt.qrLogoKey);
        return c.json({ ok: true });
      })

      // Pläne
      .get('/monitor/plaene', auth, verwalten, async (c) =>
        c.json((await deps.monitor.plaene()).map(planListenDto)),
      )
      .post(
        '/monitor/plaene',
        auth,
        verwalten,
        zValidator('json', monitorPlanSchema),
        async (c) => {
          const daten = c.req.valid('json');
          const eintraege = daten.eintraege.map((e) => ({
            typId: e.ressourceId ? null : (e.typId ?? null),
            ressourceId: e.ressourceId ?? null,
            dauerS: e.dauerS ?? null,
          }));
          await planPruefen(eintraege);
          const id = await mitNamen(
            () => deps.monitor.planAnlegen({ ...daten, eintraege }),
            'einen Plan',
          );
          return c.json(await planDto(id), 201);
        },
      )
      .get('/monitor/plaene/:id', auth, verwalten, async (c) =>
        c.json(await planDto(c.req.param('id'))),
      )
      .get('/monitor/plaene/:id/vorschau', auth, verwalten, async (c) => {
        const id = c.req.param('id');
        gefunden(await deps.monitor.plan(id), 'Plan nicht gefunden');
        return c.json(await playlist(id, new Date()));
      })
      .patch(
        '/monitor/plaene/:id',
        auth,
        verwalten,
        zValidator('json', monitorPlanSchema),
        async (c) => {
          const id = c.req.param('id');
          const daten = c.req.valid('json');
          const eintraege = daten.eintraege.map((e) => ({
            typId: e.ressourceId ? null : (e.typId ?? null),
            ressourceId: e.ressourceId ?? null,
            dauerS: e.dauerS ?? null,
          }));
          await planPruefen(eintraege);
          gefunden(
            await mitNamen(
              () => deps.monitor.planAendern(id, { ...daten, eintraege }),
              'einen Plan',
            ),
            'Plan nicht gefunden',
          );
          return c.json(await planDto(id));
        },
      )
      .delete('/monitor/plaene/:id', auth, verwalten, async (c) => {
        gefunden(await deps.monitor.planLoeschen(c.req.param('id')), 'Plan nicht gefunden');
        return c.json({ ok: true });
      })

      // Monitore
      .get('/monitor/monitore', auth, verwalten, async (c) => {
        const [monitore, plaene] = await Promise.all([
          deps.monitor.monitore(),
          deps.monitor.plaene(),
        ]);
        return c.json(await Promise.all(monitore.map((m) => monitorDto(m, plaene))));
      })
      .post('/monitor/monitore', auth, verwalten, zValidator('json', monitorSchema), async (c) => {
        const daten = await monitorSchreiben(c.req.valid('json'));
        const token = monitorTokenErzeugen();
        const id = await mitNamen(
          () => deps.monitor.monitorAnlegen(daten, monitorTokenHash(token)),
          'einen Monitor',
        );
        const dto: MonitorMitTokenDto = {
          monitor: await monitorDto(
            gefunden(await deps.monitor.monitor(id), 'Monitor nicht gefunden'),
          ),
          token,
        };
        return c.json(dto, 201);
      })
      .patch(
        '/monitor/monitore/:id',
        auth,
        verwalten,
        zValidator('json', monitorSchema),
        async (c) => {
          const id = c.req.param('id');
          const daten = await monitorSchreiben(c.req.valid('json'));
          gefunden(
            await mitNamen(() => deps.monitor.monitorAendern(id, daten), 'einen Monitor'),
            'Monitor nicht gefunden',
          );
          return c.json(
            await monitorDto(gefunden(await deps.monitor.monitor(id), 'Monitor nicht gefunden')),
          );
        },
      )
      .delete('/monitor/monitore/:id', auth, verwalten, async (c) => {
        gefunden(await deps.monitor.monitorLoeschen(c.req.param('id')), 'Monitor nicht gefunden');
        return c.json({ ok: true });
      })
      .post('/monitor/monitore/:id/token', auth, verwalten, async (c) => {
        const id = c.req.param('id');
        const token = monitorTokenErzeugen();
        gefunden(
          await deps.monitor.tokenErneuern(id, monitorTokenHash(token)),
          'Monitor nicht gefunden',
        );
        const dto: MonitorMitTokenDto = {
          monitor: await monitorDto(
            gefunden(await deps.monitor.monitor(id), 'Monitor nicht gefunden'),
          ),
          token,
        };
        return c.json(dto);
      })

      // Public on purpose (no `auth`): the Raspberry Pi shows the page without a login, the secret token
      // in the URL is the credential. API Gateway needs a matching route without authorizer.
      .get('/monitor/anzeige/:token', async (c) => {
        const m = await deps.monitor.monitorPerTokenHash(monitorTokenHash(c.req.param('token')));
        if (!m) throw new HTTPException(404, { message: 'Link ungültig' });
        const jetzt = new Date();
        await bestEffort(() => deps.monitor.gesehen(m.id, jetzt));
        const dto: MonitorAnzeigeDto = {
          name: m.name,
          seitenverhaeltnis: { breite: m.seitenverhaeltnisBreite, hoehe: m.seitenverhaeltnisHoehe },
          ...(await playlist(m.planId, jetzt)),
        };
        c.header('Cache-Control', 'no-store');
        return c.json(dto);
      })
  );
};
