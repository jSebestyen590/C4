import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AuthEnv, requirePermission } from '../auth';
import type { RoutenKontext } from './kontext';

// Angebote der Märkte (docs/plans/angebote.md).
export const angeboteRoutes = (ctx: RoutenKontext) => {
  const { deps, auth } = ctx;
  const angeboteVerwalten = requirePermission('angebote:verwalten');

  return new Hono<AuthEnv>().post('/angebote/abruf', auth, angeboteVerwalten, async (c) => {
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
