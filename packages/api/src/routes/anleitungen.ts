import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  anleitungBildAnfrageSchema,
  anleitungNeuSchema,
  anleitungSpeichernSchema,
  istAnleitungBildSchluessel,
  type Anleitung,
  type AnleitungBildUploadDto,
  type AnleitungListeEintrag,
  type AnleitungMitglied,
} from '@c4/shared';
import { type AnleitungDaten } from '../anleitungen';
import { type AuthEnv } from '../auth';
import type { RoutenKontext } from './kontext';

const KONFLIKT = 'Inzwischen geändert – bitte lade die Anleitung neu.';

export const anleitungenRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, anleitungenLesen, anleitungenSchreiben, protokollMitglieder, gefunden } = ctx;

  const mitgliederNachSub = async (): Promise<ReadonlyMap<string, AnleitungMitglied>> =>
    new Map(
      (await protokollMitglieder()).map((m) => [
        m.sub,
        {
          sub: m.sub,
          username: m.username,
          vorname: m.vorname,
          nachname: m.nachname,
          status: m.status,
          anrede: m.anrede,
        },
      ]),
    );

  const alsAnleitung = async (a: AnleitungDaten): Promise<Anleitung> => {
    const mitglieder = await mitgliederNachSub();
    const schritte = await Promise.all(
      a.schritte.map(async (s) => ({
        id: s.id,
        titel: s.titel,
        inhalt: s.inhalt,
        bilder: await Promise.all(
          s.bilder.map(async (schluessel) => ({
            schluessel,
            url: await deps.anleitungsbilder.anzeigeUrl(schluessel),
          })),
        ),
      })),
    );
    return {
      id: a.id,
      titel: a.titel,
      beschreibung: a.beschreibung,
      schritte,
      erstelltAm: a.erstelltAm.toISOString(),
      erstelltVon: mitglieder.get(a.erstelltVon) ?? null,
      geaendertAm: a.geaendertAm.toISOString(),
      geaendertVon: mitglieder.get(a.geaendertVon) ?? null,
    };
  };

  return (
    new Hono<AuthEnv>()
      .get('/anleitungen', auth, anleitungenLesen, async (c) => {
        const [liste, mitglieder] = await Promise.all([
          deps.anleitungen.liste(),
          mitgliederNachSub(),
        ]);
        const dtos: AnleitungListeEintrag[] = liste.map((a) => ({
          id: a.id,
          titel: a.titel,
          beschreibung: a.beschreibung,
          schrittTitel: a.schrittTitel,
          schrittAnzahl: a.schrittAnzahl,
          geaendertAm: a.geaendertAm.toISOString(),
          geaendertVon: mitglieder.get(a.geaendertVon) ?? null,
        }));
        return c.json(dtos);
      })
      .get('/anleitungen/:id', auth, anleitungenLesen, async (c) => {
        const a = gefunden(
          await deps.anleitungen.holen(c.req.param('id')),
          'Anleitung nicht gefunden',
        );
        return c.json(await alsAnleitung(a));
      })
      .post(
        '/anleitungen',
        auth,
        anleitungenSchreiben,
        zValidator('json', anleitungNeuSchema),
        async (c) => {
          const daten = c.req.valid('json');
          const id = await deps.anleitungen.anlegen({
            titel: daten.titel,
            beschreibung: daten.beschreibung,
            sub: c.get('user').sub,
          });
          return c.json({ id }, 201);
        },
      )
      .put(
        '/anleitungen/:id',
        auth,
        anleitungenSchreiben,
        zValidator('json', anleitungSpeichernSchema),
        async (c) => {
          const id = c.req.param('id');
          const daten = c.req.valid('json');
          const alt = gefunden(await deps.anleitungen.holen(id), 'Anleitung nicht gefunden');
          const erwartet = new Date(daten.geaendertAm);
          if (alt.geaendertAm.getTime() !== erwartet.getTime()) {
            throw new HTTPException(409, { message: KONFLIKT });
          }
          const neueKeys = daten.schritte.flatMap((s) => s.bilder);
          if (neueKeys.some((k) => !istAnleitungBildSchluessel(id, k))) {
            throw new HTTPException(400, { message: 'Ungültiges Bild.' });
          }
          const ergebnis = await deps.anleitungen.ersetzen(
            id,
            erwartet,
            { titel: daten.titel, beschreibung: daten.beschreibung, schritte: daten.schritte },
            c.get('user').sub,
          );
          if (ergebnis === 'nicht_gefunden') {
            throw new HTTPException(404, { message: 'Anleitung nicht gefunden' });
          }
          if (ergebnis === 'konflikt') throw new HTTPException(409, { message: KONFLIKT });
          // Images that no step references any more; failing to delete them must not fail the save.
          const behalten = new Set(neueKeys);
          const verwaist = alt.schritte.flatMap((s) => s.bilder).filter((k) => !behalten.has(k));
          if (verwaist.length > 0) {
            await deps.anleitungsbilder.schluesselLoeschen(verwaist).catch((err) => {
              console.error('anleitungsbilder: delete failed', err);
            });
          }
          const neu = gefunden(await deps.anleitungen.holen(id), 'Anleitung nicht gefunden');
          return c.json(await alsAnleitung(neu));
        },
      )
      .delete('/anleitungen/:id', auth, anleitungenSchreiben, async (c) => {
        const id = c.req.param('id');
        gefunden(await deps.anleitungen.loeschen(id), 'Anleitung nicht gefunden');
        await deps.anleitungsbilder.loeschen(id).catch((err) => {
          console.error('anleitungsbilder: delete failed', err);
        });
        return c.json({ ok: true });
      })
      // Upload URL for an image of the Anleitung (the browser scales it to a JPEG first).
      .post(
        '/anleitungen/:id/bilder',
        auth,
        anleitungenSchreiben,
        zValidator('json', anleitungBildAnfrageSchema),
        async (c) => {
          const a = gefunden(
            await deps.anleitungen.holen(c.req.param('id')),
            'Anleitung nicht gefunden',
          );
          const antwort: AnleitungBildUploadDto = await deps.anleitungsbilder.uploadVorbereiten(
            a.id,
            c.req.valid('json').groesse,
          );
          return c.json(antwort);
        },
      )
  );
};
