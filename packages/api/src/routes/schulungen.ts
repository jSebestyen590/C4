import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  EINLADEN_MONATE_STANDARD,
  GUELTIGKEIT_MONATE_MAX,
  datumSchema,
  einladungsvorschlag,
  emEinladungsvorschlag,
  faelligkeit,
  heuteBerlin,
  schulungAbschlussSchema,
  schulungAntwortSchema,
  schulungEingabeSchema,
  umfrageLaeuft,
  zustaendigkeitEingabeSchema,
  pruefeSchulungsKette,
  type MeineSchulungenDto,
  type SchulungDetailDto,
  type SchulungDto,
  type SchulungTerminDto,
  type SchulungsKettenDto,
} from '@c4/shared';
import { bestEffort } from '../benachrichtigungen';
import { SCHULUNG_ARCHIV_PRAEFIXE, archivLaden } from '../finanzarchiv';
import { type AuthEnv } from '../auth';
import { baueSchulungAnsicht, schulungFehler } from '../schulungAnsicht';
import type { SchulungKern, StandZeile } from '../schulungen';
import type { RoutenKontext } from './kontext';

const archivSchema = z.object({ archiviert: z.boolean() });
const vorschlagSchema = z.object({
  datum: datumSchema,
  monate: z.coerce
    .number()
    .int()
    .min(0)
    .max(GUELTIGKEIT_MONATE_MAX)
    .default(EINLADEN_MONATE_STANDARD),
  /** `1`: also propose EMs with an expiring Nachweis. */
  em: z.enum(['0', '1']).optional(),
});

export const schulungenRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, gefunden } = ctx;
  const ansicht = baueSchulungAnsicht(deps);

  const verwalter = (permissions: readonly string[]) =>
    permissions.includes('schulungen:verwalten');
  const verboten = (): never => {
    throw new HTTPException(403, { message: 'Forbidden' });
  };
  const nurVerwalter = (permissions: readonly string[]) => {
    if (!verwalter(permissions)) verboten();
  };

  const zaehlen = (
    zeilen: readonly StandZeile[],
    heute: string,
  ): NonNullable<SchulungDto['faellig']> => {
    const z = { nie: 0, abgelaufen: 0, laeuftAb: 0, offen: 0 };
    for (const zeile of zeilen) {
      const f = faelligkeit(zeile.gueltigBisListe, zeile.offen, heute);
      if (f.zustand === 'nie') z.nie++;
      else if (f.zustand === 'abgelaufen') z.abgelaufen++;
      else if (f.zustand === 'laeuft_ab') z.laeuftAb++;
      if (f.offen > 0) z.offen++;
    }
    return z;
  };

  const alsSchulung = (
    s: SchulungKern,
    posten: { id: string; name: string } | undefined,
    darfVerwalten: boolean,
    stand: readonly StandZeile[] | undefined,
    heute: string,
  ): SchulungDto => ({
    id: s.id,
    name: s.name,
    beschreibung: s.beschreibung,
    gueltigkeitMonate: s.gueltigkeitMonate,
    archiviert: s.archiviert,
    zustaendigerPosten: posten ?? null,
    darfVerwalten,
    faellig: darfVerwalten && stand ? zaehlen(stand, heute) : null,
  });

  /** The Schulung of a Termin and whether the caller manages it; 404 for unknown Termine. */
  const terminMitRecht = async (terminId: string, sub: string, permissions: readonly string[]) => {
    const termin = gefunden(await deps.schulungen.terminHolen(terminId), 'Termin nicht gefunden');
    if (!(await ansicht.darfSchulung(sub, permissions as never, termin.schulungId))) verboten();
    return termin;
  };

  return (
    new Hono<AuthEnv>()
      // Before `/schulungen/:id`.
      .get('/schulungen/kette', auth, async (c) => {
        nurVerwalter(c.get('permissions'));
        const { eintraege, zaehler } = await deps.schulungen.kettenDaten();
        const archiv = deps.finanzarchiv.eingerichtet
          ? await archivLaden(deps.finanzarchiv, [], SCHULUNG_ARCHIV_PRAEFIXE)
              .then(({ objekte }) => ({ objekte }))
              .catch(() => {
                throw new HTTPException(502, {
                  message: 'Das Archiv ist nicht erreichbar. Bitte versuche es später noch einmal.',
                });
              })
          : null;
        const ergebnis = await pruefeSchulungsKette(eintraege, zaehler, archiv);
        const dto: SchulungsKettenDto = {
          ...ergebnis,
          zaehlerWert: zaehler.wert,
          zaehlerHash: zaehler.letzterHash,
          zaehlerPasst: !ergebnis.fehler.some((f) => f.art === 'zaehler'),
          archivEingerichtet: archiv !== null,
          ok: ergebnis.fehler.length === 0,
          geprueftAm: new Date().toISOString(),
        };
        return c.json(dto);
      })
      .get('/schulungen', auth, async (c) => {
        const { sub } = c.get('user');
        const permissions = c.get('permissions');
        const heute = heuteBerlin();
        const mitArchiv = c.req.query('archiv') === '1' && verwalter(permissions);
        const [alle, eigene, postenJeSchulung] = await Promise.all([
          deps.schulungen.alle(),
          deps.schulungen.zustaendigeSchulungen(sub, heute),
          deps.schulungen.zustaendigePosten(heute),
        ]);
        const sichtbar = alle.filter((s) => mitArchiv || !s.archiviert);
        const darf = (id: string) => verwalter(permissions) || eigene.has(id);
        const stand = await deps.schulungen.standAlle(
          sichtbar.filter((s) => darf(s.id)).map((s) => s.id),
        );
        return c.json(
          sichtbar.map((s) =>
            alsSchulung(s, postenJeSchulung.get(s.id), darf(s.id), stand.get(s.id), heute),
          ) satisfies SchulungDto[],
        );
      })
      .post('/schulungen', auth, zValidator('json', schulungEingabeSchema), async (c) => {
        nurVerwalter(c.get('permissions'));
        const id = await deps.schulungen.anlegen(c.req.valid('json')).catch(schulungFehler);
        return c.json({ id }, 201);
      })
      // Before `/schulungen/:id`: "meine" is no id.
      .get('/schulungen/meine', auth, async (c) => {
        const { sub } = c.get('user');
        const heute = heuteBerlin();
        const [alle, { nachweise, offen }] = await Promise.all([
          deps.schulungen.alle(),
          deps.schulungen.meine(sub),
        ]);
        const antwort: MeineSchulungenDto = {
          offen,
          schulungen: alle
            .filter((s) => !s.archiviert || nachweise.some((n) => n.schulungId === s.id))
            .map((s) => {
              const f = faelligkeit(
                nachweise.find((n) => n.schulungId === s.id)?.gueltigBisListe ?? [],
                0,
                heute,
              );
              return {
                schulungId: s.id,
                name: s.name,
                zustand: f.zustand,
                gueltigBis: f.gueltigBis,
              };
            }),
        };
        return c.json(antwort);
      })
      .get('/schulungen/:id', auth, async (c) => {
        const { sub } = c.get('user');
        const permissions = c.get('permissions');
        const heute = heuteBerlin();
        const s = gefunden(
          await deps.schulungen.holen(c.req.param('id')),
          'Schulung nicht gefunden',
        );
        const [darf, zustaendigkeiten, posten, termine] = await Promise.all([
          ansicht.darfSchulung(sub, permissions, s.id, heute),
          deps.schulungen.zustaendigkeiten(s.id),
          deps.schulungen.zustaendigePosten(heute),
          deps.schulungen.termine(s.id),
        ]);
        let stand: StandZeile[] | undefined;
        let faelligkeiten: SchulungDetailDto['faelligkeiten'] = null;
        if (darf) {
          stand = await deps.schulungen.stand(s.id);
          faelligkeiten = ansicht.faelligkeiten(stand, await ansicht.mitgliederAnsicht(), heute);
        }
        const terminDtos: SchulungTerminDto[] = termine.map((t) => {
          const aktive = t.teilnehmende.filter((x) => x.aktiv);
          return {
            id: t.id,
            eventId: t.eventId,
            datum: t.datum,
            titel: t.titel,
            abgesagt: t.abgesagt,
            abgeschlossen: t.abgeschlossen,
            einladenMonate: t.einladenMonate,
            bestaetigt: darf ? aktive.filter((x) => x.antwort === 'bestaetigt').length : null,
            abgelehnt: darf ? aktive.filter((x) => x.antwort === 'abgelehnt').length : null,
            offen: darf ? aktive.filter((x) => x.antwort === null).length : null,
          };
        });
        // Polls finding a date, still without a (living) event; only for those who manage the Schulung.
        const terminfindungen: SchulungDetailDto['terminfindungen'] = [];
        if (darf) {
          const verknuepft = [...(await deps.umfragen.schulungsUmfragen())].filter(
            ([, schulungId]) => schulungId === s.id,
          );
          for (const [umfrageId] of verknuepft) {
            const u = await deps.umfragen.holen(umfrageId);
            if (!u || (u.eventId && (await deps.kalender.event(u.eventId)))) continue;
            terminfindungen.push({
              umfrageId,
              titel: u.titel,
              endetAm: u.endetAm,
              beendet: !umfrageLaeuft(u),
              eventId: null,
            });
          }
        }
        const dto: SchulungDetailDto = {
          ...alsSchulung(s, posten.get(s.id), darf, stand, heute),
          zustaendigkeiten,
          terminfindungen,
          termine: terminDtos,
          faelligkeiten,
        };
        return c.json(dto);
      })
      .put('/schulungen/:id', auth, zValidator('json', schulungEingabeSchema), async (c) => {
        nurVerwalter(c.get('permissions'));
        gefunden(
          await deps.schulungen
            .aktualisieren(c.req.param('id'), c.req.valid('json'))
            .catch(schulungFehler),
          'Schulung nicht gefunden',
        );
        return c.json({ ok: true });
      })
      .put('/schulungen/:id/archiv', auth, zValidator('json', archivSchema), async (c) => {
        nurVerwalter(c.get('permissions'));
        const { archiviert } = c.req.valid('json');
        gefunden(
          await deps.schulungen.archivieren(c.req.param('id'), archiviert),
          'Schulung nicht gefunden',
        );
        return c.json({ archiviert });
      })
      .delete('/schulungen/:id', auth, async (c) => {
        nurVerwalter(c.get('permissions'));
        gefunden(
          await deps.schulungen.loeschen(c.req.param('id')).catch(schulungFehler),
          'Schulung nicht gefunden',
        );
        return c.json({ ok: true });
      })
      .post(
        '/schulungen/:id/zustaendigkeiten',
        auth,
        zValidator('json', zustaendigkeitEingabeSchema),
        async (c) => {
          nurVerwalter(c.get('permissions'));
          const id = gefunden(
            await deps.schulungen
              .zustaendigkeitAnlegen(c.req.param('id'), c.req.valid('json'))
              .catch(schulungFehler),
            'Schulung nicht gefunden',
          );
          return c.json({ id }, 201);
        },
      )
      .put(
        '/schulungen/:id/zustaendigkeiten/:zid',
        auth,
        zValidator('json', zustaendigkeitEingabeSchema),
        async (c) => {
          nurVerwalter(c.get('permissions'));
          gefunden(
            await deps.schulungen
              .zustaendigkeitAendern(c.req.param('id'), c.req.param('zid'), c.req.valid('json'))
              .catch(schulungFehler),
            'Zuständigkeit nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      .delete('/schulungen/:id/zustaendigkeiten/:zid', auth, async (c) => {
        nurVerwalter(c.get('permissions'));
        gefunden(
          await deps.schulungen.zustaendigkeitLoeschen(c.req.param('id'), c.req.param('zid')),
          'Zuständigkeit nicht gefunden',
        );
        return c.json({ ok: true });
      })
      .get(
        '/schulungen/:id/einladungsvorschlag',
        auth,
        zValidator('query', vorschlagSchema),
        async (c) => {
          const { sub } = c.get('user');
          const id = c.req.param('id');
          gefunden(await deps.schulungen.holen(id), 'Schulung nicht gefunden');
          if (!(await ansicht.darfSchulung(sub, c.get('permissions'), id))) verboten();
          const { datum, monate, em } = c.req.valid('query');
          const heute = heuteBerlin();
          const stand = await deps.schulungen.stand(id);
          const mitglieder = stand.map((z) => ({
            sub: z.sub,
            gueltigBis: faelligkeit(z.gueltigBisListe, z.offen, heute).gueltigBis,
          }));
          const subs = einladungsvorschlag(mitglieder, datum, monate);
          if (em === '1') {
            const ems = (await deps.schulungen.standEm(id)).map((z) => ({
              sub: z.sub,
              gueltigBis: faelligkeit(z.gueltigBisListe, z.offen, heute).gueltigBis,
            }));
            subs.push(...emEinladungsvorschlag(ems, datum, monate));
          }
          return c.json({ subs });
        },
      )
      .post(
        '/schulungen/termine/:terminId/abschluss',
        auth,
        zValidator('json', schulungAbschlussSchema),
        async (c) => {
          const { sub } = c.get('user');
          await terminMitRecht(c.req.param('terminId'), sub, c.get('permissions'));
          const ergebnis = gefunden(
            await deps.schulungen
              .abschliessen(c.req.param('terminId'), c.req.valid('json'), sub)
              .catch(schulungFehler),
            'Termin nicht gefunden',
          );
          await bestEffort(async () => deps.schulungNachAbschluss?.(ergebnis));
          return c.json({
            seq: ergebnis.seq,
            datum: ergebnis.datum,
            gueltigBis: ergebnis.gueltigBis,
          });
        },
      )
      .post(
        '/schulungen/termine/:terminId/nachtrag',
        auth,
        zValidator('json', schulungAbschlussSchema),
        async (c) => {
          const { sub } = c.get('user');
          await terminMitRecht(c.req.param('terminId'), sub, c.get('permissions'));
          const ergebnis = gefunden(
            await deps.schulungen
              .nachtragen(c.req.param('terminId'), c.req.valid('json'), sub)
              .catch(schulungFehler),
            'Termin nicht gefunden',
          );
          await bestEffort(async () => deps.schulungNachAbschluss?.(ergebnis));
          return c.json({
            seq: ergebnis.seq,
            datum: ergebnis.datum,
            gueltigBis: ergebnis.gueltigBis,
          });
        },
      )
      .put(
        '/schulungen/termine/:terminId/antwort',
        auth,
        zValidator('json', schulungAntwortSchema),
        async (c) => {
          const { sub } = c.get('user');
          const { teilgenommen } = c.req.valid('json');
          gefunden(
            await deps.schulungen
              .antworten(c.req.param('terminId'), sub, teilgenommen)
              .catch(schulungFehler),
            'Termin nicht gefunden',
          );
          return c.json({ teilgenommen });
        },
      )
  );
};
