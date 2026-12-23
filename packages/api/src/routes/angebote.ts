import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  MAERKTE,
  angebotAbgelaufen,
  heuteBerlin,
  marktSchema,
  merklisteSetzenSchema,
  merklisteVergleichenSchema,
  mitTitelNorm,
  treffer,
  vergleich,
  vergleichePreis,
  type AngebotDto,
  zuordnungEingabeSchema,
  type MarktId,
} from '@c4/shared';
import { type AuthEnv, requirePermission } from '../auth';
import type { RoutenKontext } from './kontext';

const suchSchema = z.object({ q: z.string().max(200).optional() });

/** `markt` repeated or comma separated; none means all active markets. */
const maerkteLesen = (roh: string[]): MarktId[] => {
  const namen = roh.flatMap((w) => w.split(',')).filter((w) => w.trim() !== '');
  if (namen.length === 0) return MAERKTE.filter((m) => m.aktiv).map((m) => m.id);
  const ergebnis = z.array(marktSchema).safeParse(namen.map((n) => n.trim()));
  if (!ergebnis.success)
    throw new HTTPException(400, { message: 'Bitte wähle einen gültigen Markt.' });
  return [...new Set(ergebnis.data)];
};

// Angebote der Märkte (docs/plans/angebote.md).
export const angeboteRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, gefunden } = ctx;
  const angeboteLesen = requirePermission('angebote:lesen');
  const angeboteVerwalten = requirePermission('angebote:verwalten');

  return new Hono<AuthEnv>()
    .get('/angebote/vergleich', auth, angeboteLesen, async (c) => {
      const [merkliste, aktuelle, stand] = await Promise.all([
        deps.angebote.merkliste(),
        deps.angebote.aktuelleAngebote(),
        deps.angebote.stand(),
      ]);
      return c.json({ vergleich: vergleich(merkliste, aktuelle, heuteBerlin()), stand });
    })
    .get('/angebote/stand', auth, angeboteLesen, async (c) => c.json(await deps.angebote.stand()))
    .get('/angebote/merkliste', auth, angeboteVerwalten, async (c) =>
      c.json(await deps.angebote.merkliste()),
    )
    .get('/angebote/merkliste/:wareId/treffer', auth, angeboteVerwalten, async (c) => {
      const [merkliste, aktuelle] = await Promise.all([
        deps.angebote.merkliste(),
        deps.angebote.aktuelleAngebote(),
      ]);
      const eintrag = gefunden(
        merkliste.find((e) => e.ware.id === c.req.param('wareId')),
        'Die Ware gibt es nicht oder sie ist archiviert.',
      );
      // All current matches of the Ware (not only the best per market), cheapest first.
      const heute = heuteBerlin();
      const liste: AngebotDto[] = treffer(
        eintrag.ware,
        eintrag.suchbegriffe,
        eintrag.zuordnungen,
        aktuelle.filter((a) => !angebotAbgelaufen(a, heute)).map(mitTitelNorm),
      ).map((a) => {
        const angebot: AngebotDto = { ...a };
        delete (angebot as Partial<typeof a>).titelNorm;
        return angebot;
      });
      return c.json(liste.sort(vergleichePreis));
    })
    .patch(
      '/angebote/merkliste',
      auth,
      angeboteVerwalten,
      zValidator('json', merklisteVergleichenSchema),
      async (c) => {
        const ok = await deps.angebote.vergleichenSetzen(
          c.req.valid('json').aenderungen,
          c.get('user').sub,
        );
        gefunden(ok, 'Mindestens eine Ware wurde nicht gefunden.');
        return c.json({ ok: true });
      },
    )
    .put(
      '/angebote/merkliste/:wareId',
      auth,
      angeboteVerwalten,
      zValidator('json', merklisteSetzenSchema),
      async (c) => {
        const ok = await deps.angebote.merklisteSetzen(
          c.req.param('wareId'),
          c.req.valid('json').suchbegriffe,
          c.req.valid('json').vergleichen,
          c.get('user').sub,
        );
        gefunden(ok, 'Die Ware wurde nicht gefunden.');
        return c.json({ ok: true });
      },
    )
    .post(
      '/angebote/zuordnungen',
      auth,
      angeboteVerwalten,
      zValidator('json', zuordnungEingabeSchema),
      async (c) => {
        const z = await deps.angebote.zuordnungAnlegen(c.req.valid('json'), c.get('user').sub);
        return c.json(gefunden(z, 'Die Ware wurde nicht gefunden.'), 201);
      },
    )
    .delete('/angebote/zuordnungen/:id', auth, angeboteVerwalten, async (c) => {
      gefunden(
        await deps.angebote.zuordnungLoeschen(c.req.param('id')),
        'Die Zuordnung wurde nicht gefunden.',
      );
      return c.body(null, 204);
    })
    .get('/angebote', auth, angeboteLesen, zValidator('query', suchSchema), async (c) => {
      const q = c.req.valid('query').q?.trim() ?? '';
      const maerkte = maerkteLesen(c.req.queries('markt') ?? []);
      return c.json(
        q === ''
          ? []
          : (await deps.angebote.suche(q, maerkte)).filter(
              (a) => !angebotAbgelaufen(a, heuteBerlin()),
            ),
      );
    })
    .post('/angebote/abruf', auth, angeboteVerwalten, async (c) => {
      if (await deps.angebote.laufenderAbruf())
        throw new HTTPException(409, { message: 'Es läuft bereits ein Abruf. Bitte warte kurz.' });
      try {
        await deps.angeboteAbrufStarten();
      } catch (err) {
        console.error(
          'Angebote fetch could not be started',
          err instanceof Error ? err.message : err,
        );
        throw new HTTPException(502, {
          message: 'Der Abruf konnte nicht gestartet werden. Versuche es später noch einmal.',
        });
      }
      return c.json({ gestartet: true }, 202);
    });
};
