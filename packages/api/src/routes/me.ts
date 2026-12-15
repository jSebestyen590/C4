import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  emailAendernSchema,
  emailBestaetigenSchema,
  mitgliedAktualisierenSchema,
  passwortAendernSchema,
  profilbildAnfrageSchema,
  setUsernameSchema,
  type Me,
  type PasskeysAnzahl,
} from '@c4/shared';
import { UsernameTakenError } from '../admin';
import { CodeUngueltig, EmailVergeben, NeuAnmeldungNoetig } from '../emailaenderung';
import { AktuellesPasswortFalsch, PasswortZuSchwach, ZuvieleVersuche } from '../passwortaenderung';
import { kanaeleSchreiben } from '../mitglieder';
import { meldeMitgliedAktiviert } from '../mitgliedAktiviertBenachrichtigung';
import { profilbildPrefix } from '../profilbilder';
import { type AuthEnv } from '../auth';
import { bestEffort } from '../benachrichtigungen';
import type { RoutenKontext } from './kontext';

/** Maps the email-change errors to HTTP statuses the web app can tell apart. */
async function emailAenderung(aktion: () => Promise<void>): Promise<void> {
  try {
    await aktion();
  } catch (err) {
    if (err instanceof NeuAnmeldungNoetig)
      throw new HTTPException(403, { message: 'Erneute Anmeldung erforderlich' });
    if (err instanceof EmailVergeben)
      throw new HTTPException(409, { message: 'E-Mail-Adresse bereits vergeben' });
    if (err instanceof CodeUngueltig) throw new HTTPException(400, { message: 'Ungültiger Code' });
    throw err;
  }
}

/** Maps the password-change errors to HTTP statuses the web app can tell apart. */
async function passwortAenderung(aktion: () => Promise<void>): Promise<void> {
  try {
    await aktion();
  } catch (err) {
    if (err instanceof NeuAnmeldungNoetig)
      throw new HTTPException(403, { message: 'Erneute Anmeldung erforderlich' });
    if (err instanceof AktuellesPasswortFalsch)
      throw new HTTPException(400, { message: 'Aktuelles Passwort falsch' });
    if (err instanceof PasswortZuSchwach)
      throw new HTTPException(400, {
        message:
          'Das neue Passwort erfüllt die Regeln nicht: mindestens 12 Zeichen, Groß- und Kleinbuchstaben und eine Ziffer.',
      });
    if (err instanceof ZuvieleVersuche)
      throw new HTTPException(429, { message: 'Zu viele Versuche, versuch es später noch mal' });
    throw err;
  }
}

export const meRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, profilBearbeiten, alsMitglied } = ctx;

  const eigenePosten = async (sub: string) =>
    (await deps.posten.aktuelleNachMitglied(undefined, sub)).get(sub) ?? [];

  /**
   * Whether the member already activated their account. The new member is announced when they set
   * their first username: only the member sets it, and the profile page saves the name before it, so
   * the message carries the current name. The dedupe key keeps it to one message.
   */
  const istAktiviert = async (kennung: string) =>
    Boolean(await deps.userAdmin.getPreferredUsername(kennung));

  return new Hono<AuthEnv>()
    .get('/me', auth, async (c) => {
      const user = c.get('user');
      const me: Me = {
        sub: user.sub,
        anrede: c.get('profil')?.anrede ?? 'neutral',
        preferredUsername: await deps.userAdmin.getPreferredUsername(user.username ?? user.sub),
        groups: user.groups,
        permissions: c.get('permissions'),
      };
      return c.json(me);
    })
    .put('/me/username', auth, zValidator('json', setUsernameSchema), async (c) => {
      const user = c.get('user');
      const { username } = c.req.valid('json');
      const kennung = user.username ?? user.sub;
      const warAktiviert = await istAktiviert(kennung);
      try {
        await deps.userAdmin.setPreferredUsername(user.username ?? user.sub, username);
      } catch (err) {
        if (err instanceof UsernameTakenError) {
          throw new HTTPException(409, { message: 'Username already taken' });
        }
        throw err;
      }
      if (!warAktiviert) {
        await bestEffort(async () => {
          const profil = await deps.mitglieder.holen(user.sub);
          await meldeMitgliedAktiviert(deps.benachrichtigungen, {
            sub: user.sub,
            username,
            vorname: profil?.vorname ?? '',
            nachname: profil?.nachname ?? '',
            status: profil?.status ?? 'anwaerter',
            anrede: profil?.anrede ?? 'neutral',
          });
        });
      }
      return c.json({ username });
    })
    .put('/me/email', auth, profilBearbeiten, zValidator('json', emailAendernSchema), async (c) => {
      await emailAenderung(() =>
        deps.emailAenderung.anfordern(c.get('accessToken'), c.req.valid('json').email),
      );
      return c.json({ ok: true });
    })
    .post(
      '/me/email/bestaetigen',
      auth,
      profilBearbeiten,
      zValidator('json', emailBestaetigenSchema),
      async (c) => {
        await emailAenderung(() =>
          deps.emailAenderung.bestaetigen(c.get('accessToken'), c.req.valid('json').code),
        );
        return c.json({ ok: true });
      },
    )
    .put(
      '/me/passwort',
      auth,
      profilBearbeiten,
      zValidator('json', passwortAendernSchema),
      async (c) => {
        const { aktuellesPasswort, neuesPasswort } = c.req.valid('json');
        await passwortAenderung(() =>
          deps.passwortaenderung.aendern(c.get('accessToken'), aktuellesPasswort, neuesPasswort),
        );
        return c.json({ ok: true });
      },
    )
    .get('/me/passkeys', auth, async (c) => {
      try {
        const anzahl: PasskeysAnzahl = { anzahl: await deps.passkeys.anzahl(c.get('accessToken')) };
        return c.json(anzahl);
      } catch (err) {
        if (err instanceof NeuAnmeldungNoetig)
          throw new HTTPException(403, { message: 'Erneute Anmeldung erforderlich' });
        throw err;
      }
    })
    .get('/me/mitglied', auth, profilBearbeiten, async (c) => {
      const row = await deps.mitglieder.holen(c.get('user').sub);
      if (!row) throw new HTTPException(404, { message: 'Mitglied nicht gefunden' });
      return c.json(
        await alsMitglied(
          row.sub,
          row,
          (await deps.userAdmin.konten()).get(row.sub),
          undefined,
          await eigenePosten(row.sub),
        ),
      );
    })
    .put(
      '/me/mitglied',
      auth,
      profilBearbeiten,
      zValidator('json', mitgliedAktualisierenSchema),
      async (c) => {
        const { sub } = c.get('user');
        const { profilbildKey, kontaktkanaele, ...daten } = c.req.valid('json');
        if (profilbildKey && !profilbildKey.startsWith(profilbildPrefix(sub))) {
          throw new HTTPException(400, { message: 'Ungültiges Profilbild' });
        }
        const vorher = await deps.mitglieder.holen(sub);
        await deps.mitglieder.speichern(sub, {
          ...daten,
          kontaktkanaele: kanaeleSchreiben(kontaktkanaele),
          profilbildKey,
        });
        if (vorher?.profilbildKey && vorher.profilbildKey !== profilbildKey) {
          await deps.profilbilder.loeschen(vorher.profilbildKey).catch((err) => {
            console.error('profilbild: delete failed', err);
          });
        }
        const row = await deps.mitglieder.holen(sub);
        if (!row) throw new Error('Mitglied nach dem Speichern nicht gefunden');
        return c.json(
          await alsMitglied(
            sub,
            row,
            (await deps.userAdmin.konten()).get(sub),
            undefined,
            await eigenePosten(sub),
          ),
        );
      },
    )
    .post(
      '/me/profilbild',
      auth,
      profilBearbeiten,
      zValidator('json', profilbildAnfrageSchema),
      async (c) =>
        c.json(await deps.profilbilder.uploadVorbereiten(c.get('user').sub, c.req.valid('json'))),
    );
};
