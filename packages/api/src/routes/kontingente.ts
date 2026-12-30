import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  KONTINGENT_UEBERSICHT_STATI,
  datumAnzeigen,
  heuteBerlin,
  kontingentAbschlussEingabeSchema,
  kontingentBetraegeSchema,
  kontingentEingabeSchema,
  kontingentEintragEingabeSchema,
  kontingentStornoSchema,
  kontingentTastenBodySchema,
  rechnungEntwurfDatenSchema,
  steuersaetzeAm,
  type FinanzMitgliedDto,
  type KontingentAbschlussDto,
  type KontingentBetragDto,
  type KontingentDetailDto,
  type KontingentDto,
  type KontingentEintragDto,
  type KontingentEventDto,
  type KontingentUebersichtDto,
} from '@c4/shared';
import {
  KONTINGENT_SCHON_ENTWURF,
  KONTINGENT_SCHON_GESTELLT,
  KontingentKonflikt,
  KontingentUngueltig,
  type KontingentDetail,
  type KontingentEntwurf,
  type KontingentEventInfo,
  type KontingentMitStand,
} from '../kontingente';
import { type AuthEnv } from '../auth';
import { finanzenMitgliederLaden } from './finanzenMitglieder';
import type { RoutenKontext } from './kontext';

const abfrageSchema = z.object({
  status: z.enum(KONTINGENT_UEBERSICHT_STATI).default('offen'),
});

export const kontingenteRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, kasseZaehlen, finanzenLesen, finanzenBuchen, finanzenVerwalten, gefunden } =
    ctx;

  type Mitglied = (sub: string) => FinanzMitgliedDto | null;

  const eventDto = (e: KontingentEventInfo): KontingentEventDto => ({
    id: e.id,
    titel: e.titel,
    beginn: e.beginn.toISOString(),
    abgesagt: e.abgesagt,
  });

  const abschlussDto = (
    a: KontingentDetail['abschluesse'][number],
    alle: readonly KontingentDetail['abschluesse'][number][],
    entwuerfe: ReadonlyMap<string, KontingentEntwurf>,
    mitglied: Mitglied,
  ): KontingentAbschlussDto => ({
    id: a.id,
    art: a.art,
    betragCent: a.betragCent,
    notiz: a.notiz,
    stornoVon: a.stornoVon,
    stornoBegruendung: a.stornoBegruendung,
    storniert: alle.some((x) => x.stornoVon === a.id),
    rechnungsentwurfId: entwuerfe.get(a.id)?.entwurfId ?? null,
    rechnungId: entwuerfe.get(a.id)?.rechnung?.id ?? null,
    rechnungNummer: entwuerfe.get(a.id)?.rechnung?.nummer ?? null,
    erstelltAm: a.erstelltAm.toISOString(),
    erstelltVon: mitglied(a.erstelltVon),
  });

  const kontingentDto = (z: KontingentMitStand, mitglied: Mitglied): KontingentDto => ({
    id: z.row.id,
    eventId: z.row.eventId,
    art: z.row.art,
    mitglied: z.row.mitgliedSub ? mitglied(z.row.mitgliedSub) : null,
    externName: z.row.externName,
    notiz: z.row.notiz,
    erstelltAm: z.row.erstelltAm.toISOString(),
    stand: {
      eingezahltCent: z.stand.eingezahltCent,
      verbrauchtCent: z.stand.verbrauchtCent,
      restCent: z.stand.restCent,
      abschluss: z.stand.abschluss
        ? abschlussDto(
            z.stand.abschluss,
            [z.stand.abschluss],
            new Map([
              [z.stand.abschluss.id, { entwurfId: z.rechnungsentwurfId, rechnung: z.rechnung }],
            ]),
            mitglied,
          )
        : null,
    },
  });

  const detailDto = (k: KontingentDetail, mitglied: Mitglied): KontingentDetailDto => {
    const storniert = new Set(k.eintraege.flatMap((e) => (e.stornoVon ? [e.stornoVon] : [])));
    const eintraege: KontingentEintragDto[] = [...k.eintraege].reverse().map((e) => ({
      id: e.id,
      typ: e.typ,
      betragCent: e.betragCent,
      formel: e.formel,
      stornoVon: e.stornoVon,
      stornoBegruendung: e.stornoBegruendung,
      storniert: storniert.has(e.id),
      erstelltAm: e.erstelltAm.toISOString(),
      erstelltVon: mitglied(e.erstelltVon),
    }));
    return {
      ...kontingentDto(k, mitglied),
      eintraege,
      abschluesse: [...k.abschluesse]
        .reverse()
        .map((a) => abschlussDto(a, k.abschluesse, k.entwuerfe, mitglied)),
      event: eventDto(k.event),
      tasten: k.tasten.map((t) => ({ bezeichnung: t.bezeichnung, betragCent: t.betragCent })),
    };
  };

  /** Maps store errors: 409 (with `restCent`/`betragCent` hints) and 400. */
  const mitFehlern = async (c: Context, fn: () => Promise<Response>): Promise<Response> => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof KontingentKonflikt) {
        return c.json({ error: err.message, ...err.details }, 409);
      }
      if (err instanceof KontingentUngueltig) return c.json({ error: err.message }, 400);
      throw err;
    }
  };

  const ergebnis = (c: Context, e: { id: string; wiederholt?: boolean }) =>
    c.json({ id: e.id }, e.wiederholt ? 200 : 201);

  return (
    new Hono<AuthEnv>()
      .get('/kontingente', auth, kasseZaehlen, async (c) => {
        const eventId = c.req.query('eventId');
        if (!eventId) throw new HTTPException(400, { message: 'Das Event fehlt.' });
        const [liste, mitglied] = await Promise.all([
          deps.kontingente.fuerEvent(eventId),
          finanzenMitgliederLaden(deps),
        ]);
        const dto: KontingentDto[] = liste.map((z) => kontingentDto(z, mitglied));
        return c.json(dto);
      })
      .get('/kontingente/:id', auth, kasseZaehlen, async (c) => {
        const k = gefunden(
          await deps.kontingente.kontingent(c.req.param('id')),
          'Kontingent nicht gefunden',
        );
        return c.json(detailDto(k, await finanzenMitgliederLaden(deps)));
      })
      .post('/kontingente', auth, kasseZaehlen, zValidator('json', kontingentEingabeSchema), (c) =>
        mitFehlern(c, async () => {
          const eingabe = c.req.valid('json');
          if (eingabe.mitgliedSub && !(await deps.mitglieder.holen(eingabe.mitgliedSub))) {
            throw new HTTPException(400, { message: 'Das Mitglied gibt es nicht.' });
          }
          return ergebnis(c, await deps.kontingente.anlegen(eingabe, c.get('user').sub));
        }),
      )
      .post(
        '/kontingente/eintraege/:id/storno',
        auth,
        kasseZaehlen,
        zValidator('json', kontingentStornoSchema),
        (c) =>
          mitFehlern(c, async () =>
            ergebnis(
              c,
              gefunden(
                await deps.kontingente.eintragStornieren(
                  c.req.param('id'),
                  c.req.valid('json'),
                  c.get('user').sub,
                ),
                'Eintrag nicht gefunden',
              ),
            ),
          ),
      )
      .post(
        '/kontingente/abschluesse/:id/storno',
        auth,
        kasseZaehlen,
        zValidator('json', kontingentStornoSchema),
        (c) =>
          mitFehlern(c, async () =>
            ergebnis(
              c,
              gefunden(
                await deps.kontingente.abschlussStornieren(
                  c.req.param('id'),
                  c.req.valid('json'),
                  c.get('user').sub,
                ),
                'Abschluss nicht gefunden',
              ),
            ),
          ),
      )
      .post(
        '/kontingente/:id/eintraege',
        auth,
        kasseZaehlen,
        zValidator('json', kontingentEintragEingabeSchema),
        (c) =>
          mitFehlern(c, async () =>
            ergebnis(
              c,
              gefunden(
                await deps.kontingente.eintragAnlegen(
                  c.req.param('id'),
                  c.req.valid('json'),
                  c.get('user').sub,
                ),
                'Kontingent nicht gefunden',
              ),
            ),
          ),
      )
      .put(
        '/kontingente/:id/tasten',
        auth,
        kasseZaehlen,
        zValidator('json', kontingentTastenBodySchema),
        (c) =>
          mitFehlern(c, async () => {
            gefunden(
              await deps.kontingente.tastenErsetzen(c.req.param('id'), c.req.valid('json').tasten),
              'Kontingent nicht gefunden',
            );
            return c.json({ ok: true });
          }),
      )
      .post(
        '/kontingente/:id/abschluss',
        auth,
        kasseZaehlen,
        zValidator('json', kontingentAbschlussEingabeSchema),
        (c) =>
          mitFehlern(c, async () =>
            ergebnis(
              c,
              gefunden(
                await deps.kontingente.abschliessen(
                  c.req.param('id'),
                  c.req.valid('json'),
                  c.get('user').sub,
                ),
                'Kontingent nicht gefunden',
              ),
            ),
          ),
      )
      .get('/kontingent-betraege', auth, kasseZaehlen, async (c) => {
        const dto: KontingentBetragDto[] = (await deps.kontingente.betraege()).map((b) => ({
          id: b.id,
          bezeichnung: b.bezeichnung,
          betragCent: b.betragCent,
        }));
        return c.json(dto);
      })
      .put(
        '/kontingent-betraege',
        auth,
        finanzenVerwalten,
        zValidator('json', kontingentBetraegeSchema),
        async (c) => {
          await deps.kontingente.betraegeErsetzen(c.req.valid('json').betraege);
          return c.json({ ok: true });
        },
      )
      .get(
        '/finanzen/kontingente',
        auth,
        finanzenLesen,
        zValidator('query', abfrageSchema),
        async (c) => {
          const [liste, mitglied] = await Promise.all([
            deps.kontingente.uebersicht(c.req.valid('query').status),
            finanzenMitgliederLaden(deps),
          ]);
          const dto: KontingentUebersichtDto[] = liste.map((z) => ({
            ...kontingentDto(z, mitglied),
            event: eventDto(z.event),
            rechnungsentwurfId: z.rechnungsentwurfId,
            rechnungId: z.rechnung?.id ?? null,
            rechnungNummer: z.rechnung?.nummer ?? null,
          }));
          return c.json(dto);
        },
      )
      // Creates the prefilled Rechnungsentwurf of a Per-Rechnung Kontingent (once per Abschluss).
      .post('/finanzen/kontingente/:id/rechnungsentwurf', auth, finanzenBuchen, async (c) => {
        const k = gefunden(
          await deps.kontingente.kontingent(c.req.param('id')),
          'Kontingent nicht gefunden',
        );
        const abschluss = k.stand.abschluss;
        if (abschluss?.art !== 'rechnung') {
          return c.json({ error: 'Das Kontingent ist nicht „per Rechnung“ abgeschlossen.' }, 409);
        }
        const vorhanden = k.entwuerfe.get(abschluss.id);
        if (vorhanden?.rechnung) {
          return c.json(
            { error: KONTINGENT_SCHON_GESTELLT, rechnungId: vorhanden.rechnung.id },
            409,
          );
        }
        if (vorhanden) {
          return c.json(
            { error: KONTINGENT_SCHON_ENTWURF, rechnungsentwurfId: vorhanden.entwurfId },
            409,
          );
        }
        const datum = heuteBerlin(k.event.beginn);
        const einstellungen = await deps.finanzen.rechnungEinstellungen();
        // Same rate as when the Rechnung is issued: the maintained periods at today's date.
        const zeitraeume = await deps.finanzen.steuersatzZeitraeume();
        const daten = rechnungEntwurfDatenSchema.parse({
          empfaenger: k.row.mitgliedSub ? { typ: 'mitglied', sub: k.row.mitgliedSub } : null,
          leistungVon: datum,
          leistungBis: null,
          betreff: `Getränkekontingent ${k.event.titel}`.slice(0, 200),
          einleitung: abschluss.notiz,
          posten: [
            {
              art: 'frei',
              text: `Getränkekontingent ${k.event.titel} (${datumAnzeigen(datum)})`.slice(0, 200),
              anzahlMilli: 1000,
              einzelpreisCent: abschluss.betragCent,
              steuersatz: steuersaetzeAm(zeitraeume, heuteBerlin()).regel,
              erloesKontoId: einstellungen?.erloesKontoWaren ?? null,
            },
          ],
        });
        const sub = c.get('user').sub;
        const entwurfId = await deps.finanzen.rechnungEntwurfAnlegen(daten, sub);
        try {
          await deps.kontingente.rechnungsentwurfVermerken(k.row.id, abschluss.id, entwurfId, sub);
        } catch (err) {
          // A parallel request was faster: drop the draft just created.
          await deps.finanzen.rechnungEntwurfLoeschen(entwurfId);
          if (err instanceof KontingentKonflikt) return c.json({ error: err.message }, 409);
          throw err;
        }
        return c.json({ id: entwurfId }, 201);
      })
  );
};
