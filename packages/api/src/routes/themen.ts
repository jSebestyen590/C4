import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  datumBerlin,
  themaEingabeSchema,
  themaKommentarEingabeSchema,
  themaVerlauf,
  themenAbfrageSchema,
  type ProtokollKnoten,
  type ThemaDetailDto,
  type ThemaKommentarDto,
  type ThemaListeDto,
  type ThemaMitglied,
  type ThemaProtokollQuelle,
  type ThemaVerlaufEintrag,
  type VerlaufProtokoll,
} from '@c4/shared';
import { type ProtokollMitglied } from '../protokolleAnsicht';
import { type ThemaDaten, type ThemaKommentarDaten } from '../themen';
import { type AuthEnv } from '../auth';
import type { RoutenKontext } from './kontext';

/** Themen (see docs/themen.md): every member with `protokolle:lesen` (and a profile to submit / comment) sees, submits and comments; changing is for the submitter or `themen:verwalten`. */
export const themenRoutes = (ctx: RoutenKontext) => {
  const {
    deps,
    auth,
    protokolleLesen,
    protokollMitglieder,
    eigenesProfilMussExistieren,
    gefunden,
  } = ctx;

  type MitgliederNachSub = ReadonlyMap<string, ProtokollMitglied>;

  /** A member as the Themen show them; a member that is gone shows without username as `extern`. */
  const alsMitglied = (sub: string, mitglieder: MitgliederNachSub): ThemaMitglied => {
    const m = mitglieder.get(sub);
    return {
      sub,
      username: m?.username ?? null,
      vorname: m?.vorname ?? '',
      nachname: m?.nachname ?? '',
      status: m?.status ?? 'extern',
      anrede: m?.anrede ?? 'neutral',
    };
  };

  const mitgliederNachSub = async (): Promise<MitgliederNachSub> =>
    new Map((await protokollMitglieder()).map((m) => [m.sub, m]));

  const darfVerwalten = (permissions: readonly string[]): boolean =>
    permissions.includes('themen:verwalten');

  /** The submitter or `themen:verwalten` (403 otherwise). */
  const darfAendern = (t: ThemaDaten, sub: string, permissions: readonly string[]): boolean =>
    t.erstelltVon === sub || darfVerwalten(permissions);

  const nurBerechtigte = (t: ThemaDaten, sub: string, permissions: readonly string[]): void => {
    if (!darfAendern(t, sub, permissions)) {
      throw new HTTPException(403, { message: 'Das darfst du bei diesem Thema nicht.' });
    }
  };

  const themaLaden = async (id: string): Promise<ThemaDaten> =>
    gefunden(await deps.themen.byId(id), 'Thema nicht gefunden');

  /** The Sitzung of the protocols by protocol id (name and Berlin date). */
  const sitzungen = async (
    ids: ReadonlySet<string>,
  ): Promise<Map<string, ThemaProtokollQuelle>> => {
    if (ids.size === 0) return new Map();
    const protokolle = (await deps.protokolle.alle()).filter((p) => ids.has(p.id));
    const events = new Map(
      (await deps.kalender.eventsKurz(protokolle.map((p) => p.eventId))).map((e) => [e.id, e]),
    );
    return new Map(
      protokolle.map((p) => {
        const e = events.get(p.eventId);
        return [
          p.id,
          {
            protokollId: p.id,
            eventName: e?.titel ?? '',
            datum: datumBerlin(e?.beginn ?? p.erstelltAm.toISOString()),
          },
        ] as const;
      }),
    );
  };

  const alsListeDto = (
    t: ThemaDaten,
    mitglieder: MitgliederNachSub,
    quellen: ReadonlyMap<string, ThemaProtokollQuelle>,
    kommentarAnzahl: number,
  ): ThemaListeDto => ({
    id: t.id,
    titel: t.titel,
    beschreibung: t.beschreibung,
    status: t.status,
    erstelltVon: alsMitglied(t.erstelltVon, mitglieder),
    erstelltAm: t.erstelltAm.toISOString(),
    kommentarAnzahl,
    geschlossenVon: t.geschlossenVon ? alsMitglied(t.geschlossenVon, mitglieder) : null,
    geschlossenAm: t.geschlossenAm?.toISOString() ?? null,
    geschlossenDurch: (t.geschlossenDurch && quellen.get(t.geschlossenDurch)) || null,
  });

  /**
   * The notes taken at the Thema in closed normal protocols (see `themaVerlauf`). Only protocols whose
   * stored text mentions the id are parsed.
   */
  const verlaufLaden = async (themaId: string): Promise<ThemaVerlaufEintrag[]> => {
    const kurz = (await deps.protokolle.alle()).filter(
      (p) => p.status === 'abgeschlossen' && p.fassung === 'normal',
    );
    if (kurz.length === 0) return [];
    const [events, ganze] = await Promise.all([
      deps.kalender.eventsKurz(kurz.map((p) => p.eventId)),
      Promise.all(kurz.map((p) => deps.protokolle.holen(p.id))),
    ]);
    const eventNachId = new Map(events.map((e) => [e.id, e]));
    const protokolle: VerlaufProtokoll[] = [];
    for (const p of ganze) {
      if (!p || !p.inhalt.includes(themaId)) continue;
      let dokument: ProtokollKnoten;
      try {
        dokument = JSON.parse(p.inhalt) as ProtokollKnoten;
      } catch {
        continue;
      }
      const e = eventNachId.get(p.eventId);
      protokolle.push({
        protokollId: p.id,
        status: p.status,
        fassung: p.fassung,
        sitzungDatum: datumBerlin(e?.beginn ?? p.erstelltAm.toISOString()),
        sitzungTitel: e?.titel ?? '',
        dokument,
      });
    }
    return themaVerlauf(protokolle, themaId);
  };

  const alsKommentarDto = (
    k: ThemaKommentarDaten,
    mitglieder: MitgliederNachSub,
    sub: string,
    permissions: readonly string[],
  ): ThemaKommentarDto => ({
    id: k.id,
    verfasstVon: alsMitglied(k.verfasstVon, mitglieder),
    text: k.text,
    erstelltAm: k.erstelltAm.toISOString(),
    geaendertAm: k.geaendertAm?.toISOString() ?? null,
    eigener: k.verfasstVon === sub,
    loeschbar: k.verfasstVon === sub || darfVerwalten(permissions),
  });

  /** The Thema with comments and Verlauf as the caller sees it. */
  const detailFuer = async (
    t: ThemaDaten,
    sub: string,
    permissions: readonly string[],
  ): Promise<ThemaDetailDto> => {
    const [mitglieder, kommentare, verlauf] = await Promise.all([
      mitgliederNachSub(),
      deps.themen.kommentare(t.id),
      verlaufLaden(t.id),
    ]);
    const quellen = await sitzungen(new Set(t.geschlossenDurch ? [t.geschlossenDurch] : []));
    const darf = darfAendern(t, sub, permissions);
    return {
      ...alsListeDto(t, mitglieder, quellen, kommentare.length),
      geaendertAm: t.geaendertAm.toISOString(),
      kommentare: kommentare.map((k) => alsKommentarDto(k, mitglieder, sub, permissions)),
      verlauf,
      kannBearbeiten: darf && t.status === 'offen',
      kannStatusAendern: darf,
      kannLoeschen: darf && verlauf.length === 0,
    };
  };

  /** A comment of the Thema (404 when it belongs to another one). */
  const kommentarLaden = async (themaId: string, kid: string): Promise<ThemaKommentarDaten> => {
    await themaLaden(themaId);
    const k = gefunden(await deps.themen.kommentarById(kid), 'Kommentar nicht gefunden');
    if (k.themaId !== themaId) {
      throw new HTTPException(404, { message: 'Kommentar nicht gefunden' });
    }
    return k;
  };

  return new Hono<AuthEnv>()
    .get('/themen', auth, protokolleLesen, zValidator('query', themenAbfrageSchema), async (c) => {
      const liste = await deps.themen.liste(c.req.valid('query').status);
      const [mitglieder, anzahlen, quellen] = await Promise.all([
        mitgliederNachSub(),
        deps.themen.kommentarAnzahlen(liste.map((t) => t.id)),
        sitzungen(new Set(liste.flatMap((t) => (t.geschlossenDurch ? [t.geschlossenDurch] : [])))),
      ]);
      const dtos: ThemaListeDto[] = liste.map((t) =>
        alsListeDto(t, mitglieder, quellen, anzahlen.get(t.id) ?? 0),
      );
      return c.json(dtos);
    })
    .post('/themen', auth, protokolleLesen, zValidator('json', themaEingabeSchema), async (c) => {
      const { sub } = c.get('user');
      await eigenesProfilMussExistieren(sub);
      const daten = c.req.valid('json');
      const id = await deps.themen.anlegen({
        titel: daten.titel,
        beschreibung: daten.beschreibung,
        erstelltVon: sub,
      });
      return c.json(await detailFuer(await themaLaden(id), sub, c.get('permissions')), 201);
    })
    .get('/themen/:id', auth, protokolleLesen, async (c) => {
      const t = await themaLaden(c.req.param('id'));
      return c.json(await detailFuer(t, c.get('user').sub, c.get('permissions')));
    })
    .put(
      '/themen/:id',
      auth,
      protokolleLesen,
      zValidator('json', themaEingabeSchema),
      async (c) => {
        const { sub } = c.get('user');
        const t = await themaLaden(c.req.param('id'));
        nurBerechtigte(t, sub, c.get('permissions'));
        const daten = c.req.valid('json');
        const ergebnis = await deps.themen.aendern(
          t.id,
          { titel: daten.titel, beschreibung: daten.beschreibung },
          sub,
        );
        if (ergebnis === 'nicht_gefunden') {
          throw new HTTPException(404, { message: 'Thema nicht gefunden' });
        }
        if (ergebnis === 'geschlossen') {
          throw new HTTPException(409, {
            message:
              'Ein abgeschlossenes Thema kannst du nicht bearbeiten. Öffne es zuerst wieder.',
          });
        }
        return c.json(await detailFuer(await themaLaden(t.id), sub, c.get('permissions')));
      },
    )
    .post('/themen/:id/schliessen', auth, protokolleLesen, async (c) => {
      const { sub } = c.get('user');
      const t = await themaLaden(c.req.param('id'));
      nurBerechtigte(t, sub, c.get('permissions'));
      const ergebnis = await deps.themen.schliessen(t.id, sub, null);
      if (ergebnis === 'nicht_gefunden') {
        throw new HTTPException(404, { message: 'Thema nicht gefunden' });
      }
      if (ergebnis === 'bereits_geschlossen') {
        throw new HTTPException(409, { message: 'Das Thema ist schon abgeschlossen.' });
      }
      return c.json(await detailFuer(await themaLaden(t.id), sub, c.get('permissions')));
    })
    .post('/themen/:id/oeffnen', auth, protokolleLesen, async (c) => {
      const { sub } = c.get('user');
      const t = await themaLaden(c.req.param('id'));
      nurBerechtigte(t, sub, c.get('permissions'));
      if (t.status === 'offen') {
        throw new HTTPException(409, { message: 'Das Thema ist schon offen.' });
      }
      gefunden(await deps.themen.oeffnen(t.id, sub), 'Thema nicht gefunden');
      return c.json(await detailFuer(await themaLaden(t.id), sub, c.get('permissions')));
    })
    .delete('/themen/:id', auth, protokolleLesen, async (c) => {
      const t = await themaLaden(c.req.param('id'));
      nurBerechtigte(t, c.get('user').sub, c.get('permissions'));
      if ((await verlaufLaden(t.id)).length > 0) {
        throw new HTTPException(409, {
          message:
            'Das Thema steht in einem abgeschlossenen Protokoll und kann nicht gelöscht werden.',
        });
      }
      gefunden(await deps.themen.loeschen(t.id), 'Thema nicht gefunden');
      return c.json({ ok: true });
    })
    .post(
      '/themen/:id/kommentare',
      auth,
      protokolleLesen,
      zValidator('json', themaKommentarEingabeSchema),
      async (c) => {
        const { sub } = c.get('user');
        await eigenesProfilMussExistieren(sub);
        const t = await themaLaden(c.req.param('id'));
        const kid = await deps.themen.kommentarAnlegen(t.id, sub, c.req.valid('json').text);
        const k = gefunden(await deps.themen.kommentarById(kid), 'Kommentar nicht gefunden');
        return c.json(
          alsKommentarDto(k, await mitgliederNachSub(), sub, c.get('permissions')),
          201,
        );
      },
    )
    .put(
      '/themen/:id/kommentare/:kid',
      auth,
      protokolleLesen,
      zValidator('json', themaKommentarEingabeSchema),
      async (c) => {
        const { sub } = c.get('user');
        const k = await kommentarLaden(c.req.param('id'), c.req.param('kid'));
        if (k.verfasstVon !== sub) {
          throw new HTTPException(403, {
            message: 'Du kannst nur deine eigenen Kommentare ändern.',
          });
        }
        gefunden(
          await deps.themen.kommentarAendern(k.id, c.req.valid('json').text),
          'Kommentar nicht gefunden',
        );
        const neu = gefunden(await deps.themen.kommentarById(k.id), 'Kommentar nicht gefunden');
        return c.json(alsKommentarDto(neu, await mitgliederNachSub(), sub, c.get('permissions')));
      },
    )
    .delete('/themen/:id/kommentare/:kid', auth, protokolleLesen, async (c) => {
      const { sub } = c.get('user');
      const k = await kommentarLaden(c.req.param('id'), c.req.param('kid'));
      if (k.verfasstVon !== sub && !darfVerwalten(c.get('permissions'))) {
        throw new HTTPException(403, {
          message: 'Du kannst nur deine eigenen Kommentare löschen.',
        });
      }
      gefunden(await deps.themen.kommentarLoeschen(k.id), 'Kommentar nicht gefunden');
      return c.json({ ok: true });
    });
};
