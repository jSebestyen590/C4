import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  FEEDBACK_STATI,
  feedbackAnlegenSchema,
  feedbackBearbeitenSchema,
  feedbackBildPrefix,
  feedbackBildUploadSchema,
  feedbackKommentarSchema,
  feedbackStatusSchema,
  istFeedbackBildSchluessel,
  type FeedbackBildUploadDto,
  type FeedbackDto,
  type FeedbackListenEintragDto,
  type FeedbackStatus,
} from '@c4/shared';
import { bestEffort } from '../benachrichtigungen';
import { mitgliederMitRecht } from '../privatpartyBenachrichtigungen';
import { meldeKommentar, meldeNeuesFeedback, meldeStatus } from '../feedbackBenachrichtigungen';
import type { FeedbackDaten, FeedbackEintragDaten } from '../feedback';
import { mitgliedDto } from '../protokolleAnsicht';
import { requirePermission, type AuthEnv } from '../auth';
import type { RoutenKontext } from './kontext';

const GESCHLOSSEN_MELDUNG = 'Abgeschlossenes Feedback kann nicht mehr geändert werden.';

export const feedbackRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, protokollMitglieder, gefunden, akteurMitName } = ctx;

  /** The members by sub, as the thread shows them. */
  const mitgliederNachSub = async () =>
    new Map((await protokollMitglieder()).map((m) => [m.sub, mitgliedDto(m)]));

  const listenEintrag = (
    f: FeedbackDaten,
    anzahlKommentare: number,
    mitglieder: ReadonlyMap<string, ReturnType<typeof mitgliedDto>>,
  ): FeedbackListenEintragDto => ({
    id: f.id,
    art: f.art,
    titel: f.titel,
    status: f.status,
    ersteller: mitglieder.get(f.erstelltVon) ?? null,
    erstelltAm: f.erstelltAm.toISOString(),
    letzteAktivitaet: f.letzteAktivitaet.toISOString(),
    anzahlKommentare,
  });

  const alsDto = async (
    f: FeedbackDaten,
    eintraege: FeedbackEintragDaten[],
    sub: string,
    darfVerwalten: boolean,
  ): Promise<FeedbackDto> => {
    const mitglieder = await mitgliederNachSub();
    return {
      ...listenEintrag(f, eintraege.filter((e) => e.typ === 'kommentar').length, mitglieder),
      text: f.text,
      seite: f.seite,
      geraet: f.geraet,
      bildUrl: f.bildKey ? await deps.feedbackbilder.anzeigeUrl(f.bildKey) : null,
      bearbeitetAm: f.bearbeitetAm?.toISOString() ?? null,
      abgeschlossenVon: f.abgeschlossenVon ? (mitglieder.get(f.abgeschlossenVon) ?? null) : null,
      abgeschlossenAm: f.abgeschlossenAm?.toISOString() ?? null,
      eintraege: eintraege.map((e) => ({
        id: e.id,
        typ: e.typ,
        autor: mitglieder.get(e.autor) ?? null,
        text: e.text,
        erstelltAm: e.erstelltAm.toISOString(),
        bearbeitetAm: e.bearbeitetAm?.toISOString() ?? null,
        darfBearbeiten: e.typ === 'kommentar' && e.autor === sub && f.status === 'offen',
      })),
      darfBearbeiten: f.erstelltVon === sub && f.status === 'offen',
      darfVerwalten,
    };
  };

  const laden = async (id: string) =>
    gefunden(await deps.feedback.byId(id), 'Feedback nicht gefunden');

  const dtoFuer = async (id: string, sub: string, darfVerwalten: boolean) => {
    const { feedback, eintraege } = await laden(id);
    return alsDto(feedback, eintraege, sub, darfVerwalten);
  };

  /** The Feedback the person created and that is still open (403 / 409 otherwise). */
  const eigenesOffenesLaden = async (id: string, sub: string) => {
    const daten = await laden(id);
    if (daten.feedback.erstelltVon !== sub) {
      throw new HTTPException(403, { message: 'Du kannst nur dein eigenes Feedback ändern.' });
    }
    if (daten.feedback.status !== 'offen') {
      throw new HTTPException(409, { message: GESCHLOSSEN_MELDUNG });
    }
    return daten;
  };

  /** An image key must be one the person uploaded themselves. */
  const bildKeyPruefen = (key: string | null | undefined, sub: string) => {
    if (key && (!istFeedbackBildSchluessel(key) || !key.startsWith(feedbackBildPrefix(sub)))) {
      throw new HTTPException(400, { message: 'Ungültiges Bild.' });
    }
  };

  const bildLoeschen = (key: string | null) =>
    key ? bestEffort(() => deps.feedbackbilder.loeschen(key)) : Promise.resolve();

  const verwalter = (c: { get(k: 'permissions'): readonly string[] }) =>
    c.get('permissions').includes('feedback:verwalten');

  /** A comment of the Feedback that the person wrote and may still change (404 / 403 / 409 otherwise). */
  const eigenenKommentarLaden = async (id: string, eintragId: string, sub: string) => {
    const daten = await laden(id);
    const e = daten.eintraege.find((x) => x.id === eintragId && x.typ === 'kommentar');
    if (!e) throw new HTTPException(404, { message: 'Kommentar nicht gefunden' });
    if (e.autor !== sub) {
      throw new HTTPException(403, { message: 'Du kannst nur deine eigenen Kommentare ändern.' });
    }
    if (daten.feedback.status !== 'offen') {
      throw new HTTPException(409, { message: GESCHLOSSEN_MELDUNG });
    }
    return daten;
  };

  return new Hono<AuthEnv>()
    .get('/feedback', auth, async (c) => {
      const status = c.req.query('status') ?? 'offen';
      if (!(FEEDBACK_STATI as readonly string[]).includes(status)) {
        throw new HTTPException(400, { message: 'Ungültiger Status.' });
      }
      const [liste, mitglieder] = await Promise.all([
        deps.feedback.liste(status as FeedbackStatus),
        mitgliederNachSub(),
      ]);
      const dtos: FeedbackListenEintragDto[] = liste.map((f) =>
        listenEintrag(f, f.anzahlKommentare, mitglieder),
      );
      return c.json(dtos);
    })
    .post('/feedback/bild', auth, zValidator('json', feedbackBildUploadSchema), async (c) => {
      const { contentType, groesse } = c.req.valid('json');
      const dto: FeedbackBildUploadDto = await deps.feedbackbilder.uploadVorbereiten(
        c.get('user').sub,
        contentType,
        groesse,
      );
      return c.json(dto);
    })
    .get('/feedback/:id', auth, async (c) =>
      c.json(await dtoFuer(c.req.param('id'), c.get('user').sub, verwalter(c))),
    )
    .post('/feedback', auth, zValidator('json', feedbackAnlegenSchema), async (c) => {
      const sub = c.get('user').sub;
      const daten = c.req.valid('json');
      bildKeyPruefen(daten.bildKey, sub);
      const id = await deps.feedback.anlegen({
        art: daten.art,
        titel: daten.titel,
        text: daten.text,
        seite: daten.seite || null,
        geraet: daten.geraet || null,
        bildKey: daten.bildKey || null,
        erstelltVon: sub,
      });
      await bestEffort(async () =>
        meldeNeuesFeedback(
          deps.benachrichtigungen,
          { id, titel: daten.titel },
          await akteurMitName(sub),
          await mitgliederMitRecht(deps, 'feedback:verwalten'),
        ),
      );
      return c.json(await dtoFuer(id, sub, verwalter(c)), 201);
    })
    .patch('/feedback/:id', auth, zValidator('json', feedbackBearbeitenSchema), async (c) => {
      const sub = c.get('user').sub;
      const id = c.req.param('id');
      const { feedback: alt } = await eigenesOffenesLaden(id, sub);
      const daten = c.req.valid('json');
      bildKeyPruefen(daten.bildKey, sub);
      const bildKey = daten.bildKey === undefined ? alt.bildKey : daten.bildKey || null;
      gefunden(
        await deps.feedback.aendern(id, {
          art: daten.art,
          titel: daten.titel,
          text: daten.text,
          bildKey,
        }),
        'Feedback nicht gefunden',
      );
      if (alt.bildKey && alt.bildKey !== bildKey) await bildLoeschen(alt.bildKey);
      return c.json(await dtoFuer(id, sub, verwalter(c)));
    })
    .delete('/feedback/:id', auth, async (c) => {
      const id = c.req.param('id');
      const { feedback } = await eigenesOffenesLaden(id, c.get('user').sub);
      gefunden(await deps.feedback.loeschen(id), 'Feedback nicht gefunden');
      await bildLoeschen(feedback.bildKey);
      return c.json({ ok: true });
    })
    .post(
      '/feedback/:id/kommentare',
      auth,
      zValidator('json', feedbackKommentarSchema),
      async (c) => {
        const sub = c.get('user').sub;
        const id = c.req.param('id');
        const { feedback } = await laden(id);
        if (feedback.status !== 'offen') {
          throw new HTTPException(409, {
            message: 'Abgeschlossenes Feedback kann nicht mehr kommentiert werden.',
          });
        }
        const { text } = c.req.valid('json');
        await deps.feedback.kommentarAnlegen(id, sub, text);
        await bestEffort(async () =>
          meldeKommentar(
            deps.benachrichtigungen,
            feedback,
            await akteurMitName(sub),
            await mitgliederMitRecht(deps, 'feedback:verwalten'),
            text,
          ),
        );
        return c.json(await dtoFuer(id, sub, verwalter(c)), 201);
      },
    )
    .patch(
      '/feedback/:id/kommentare/:eintragId',
      auth,
      zValidator('json', feedbackKommentarSchema),
      async (c) => {
        const sub = c.get('user').sub;
        const id = c.req.param('id');
        const eintragId = c.req.param('eintragId');
        await eigenenKommentarLaden(id, eintragId, sub);
        gefunden(
          await deps.feedback.kommentarAendern(eintragId, c.req.valid('json').text),
          'Kommentar nicht gefunden',
        );
        return c.json(await dtoFuer(id, sub, verwalter(c)));
      },
    )
    .delete('/feedback/:id/kommentare/:eintragId', auth, async (c) => {
      const sub = c.get('user').sub;
      const id = c.req.param('id');
      const eintragId = c.req.param('eintragId');
      await eigenenKommentarLaden(id, eintragId, sub);
      gefunden(await deps.feedback.kommentarLoeschen(eintragId), 'Kommentar nicht gefunden');
      return c.json(await dtoFuer(id, sub, verwalter(c)));
    })
    .post(
      '/feedback/:id/status',
      auth,
      requirePermission('feedback:verwalten'),
      zValidator('json', feedbackStatusSchema),
      async (c) => {
        const sub = c.get('user').sub;
        const id = c.req.param('id');
        const { feedback } = await laden(id);
        const { status, kommentar } = c.req.valid('json');
        if (feedback.status === status) {
          throw new HTTPException(409, {
            message:
              status === 'abgeschlossen'
                ? 'Das Feedback ist bereits abgeschlossen.'
                : 'Das Feedback ist bereits offen.',
          });
        }
        gefunden(
          await deps.feedback.statusSetzen(id, status, sub, kommentar || null),
          'Feedback nicht gefunden',
        );
        await bestEffort(async () =>
          meldeStatus(
            deps.benachrichtigungen,
            feedback,
            await akteurMitName(sub),
            status,
            kommentar || null,
          ),
        );
        return c.json(await dtoFuer(id, sub, true));
      },
    );
};
