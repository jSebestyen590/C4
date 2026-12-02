import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  bezeichnungFuer,
  heuteBerlin,
  ueberlassungEnde,
  rechteUeberlassungAendernSchema,
  rechteUeberlassungDatenSchema,
  type RechteUeberlassung,
  type UeberlassungMitglied,
} from '@c4/shared';
import { type AuthEnv } from '../auth';
import { type MitgliedRow } from '../db/schema';
import { type Konto } from '../admin';
import { rechteAktiv } from '../posten';
import { wirkung, type UeberlassungDetail } from '../rechteUeberlassungen';
import { meldeUeberlassung } from '../rechteUeberlassungBenachrichtigung';
import { bestEffort } from '../benachrichtigungen';
import type { RoutenKontext } from './kontext';

const VERGEBEN = 'rechte:vergeben';

export const rechteUeberlassungenRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, mitgliedMussExistieren, akteurMitName } = ctx;

  const mitgliedDto = (
    sub: string,
    zeilen: Map<string, MitgliedRow>,
    konten: Map<string, Konto>,
  ): UeberlassungMitglied => ({
    sub,
    username: konten.get(sub)?.username ?? null,
    vorname: zeilen.get(sub)?.vorname ?? '',
    nachname: zeilen.get(sub)?.nachname ?? '',
    status: zeilen.get(sub)?.status ?? 'anwaerter',
    anrede: zeilen.get(sub)?.anrede ?? 'neutral',
  });

  /** Posten the member holds with active rights (the rights of those Posten may be managed). */
  const eigenePostenIds = async (sub: string, heute: string): Promise<Set<string>> =>
    new Set(
      (await deps.posten.besetzungenVon(sub))
        .filter((b) => rechteAktiv(b, heute))
        .map((b) => b.postenId),
    );

  /**
   * Who may change or end a Überlassung: `rechte:vergeben` always, the rights-active holders of the Posten
   * for a Überlassung from that (non-archived) Posten. Direct grants only with `rechte:vergeben`.
   */
  const darfVerwalten = (
    u: UeberlassungDetail,
    permissions: readonly string[],
    eigenePosten: ReadonlySet<string>,
  ): boolean =>
    permissions.includes(VERGEBEN) ||
    (u.posten !== null && !u.posten.archiviert && eigenePosten.has(u.posten.id));

  const alsDtos = async (
    liste: UeberlassungDetail[],
    akteur: string,
    permissions: readonly string[],
  ): Promise<RechteUeberlassung[]> => {
    const heute = heuteBerlin();
    const [rows, konten, eigenePosten] = await Promise.all([
      deps.mitglieder.alle(),
      deps.userAdmin.konten(),
      eigenePostenIds(akteur, heute),
    ]);
    const zeilen = new Map(rows.map((r) => [r.sub, r]));
    return liste.map((u) => {
      const { wirksameRechte, hinweis } = wirkung(u, heute);
      const bis = ueberlassungEnde(u, u.besetzung ?? undefined);
      return {
        id: u.id,
        empfaenger: mitgliedDto(u.empfaengerSub, zeilen, konten),
        rechte: u.rechte,
        start: u.start,
        ende: u.ende,
        besetzungId: u.besetzungId,
        posten: u.posten && {
          id: u.posten.id,
          name: u.posten.name,
          bezeichnungMaennlich: u.posten.bezeichnungMaennlich,
          bezeichnungWeiblich: u.posten.bezeichnungWeiblich,
          bezeichnungNeutral: u.posten.bezeichnungNeutral,
        },
        ueberlassenVon: mitgliedDto(u.besetzung?.mitgliedSub ?? u.erstelltVonSub, zeilen, konten),
        erstelltVon: mitgliedDto(u.erstelltVonSub, zeilen, konten),
        wirksam: wirksameRechte.length > 0,
        wirksameRechte,
        hinweis,
        wirksamBis: bis.ende,
        wirksamBisAusPosten: bis.ausPosten,
        darfBearbeiten: darfVerwalten(u, permissions, eigenePosten),
      };
    });
  };

  const nichtGefunden = () => new HTTPException(404, { message: 'Überlassung nicht gefunden' });

  return new Hono<AuthEnv>()
    .get('/rechte-ueberlassungen', auth, async (c) => {
      const postenId = c.req.query('posten');
      const mitglied = c.req.query('mitglied');
      if (!postenId === !mitglied) {
        throw new HTTPException(400, {
          message: 'Gib entweder einen Posten oder ein Mitglied an.',
        });
      }
      const permissions = c.get('permissions');
      const akteur = c.get('user').sub;
      if (postenId) {
        if (!permissions.includes('posten:lesen'))
          throw new HTTPException(403, { message: 'Forbidden' });
        const p = await deps.posten.holen(postenId);
        if (!p || (p.archiviert && !permissions.includes('posten:bearbeiten'))) {
          throw new HTTPException(404, { message: 'Posten nicht gefunden' });
        }
        return c.json(
          await alsDtos(await deps.rechteUeberlassungen.fuerPosten(postenId), akteur, permissions),
        );
      }
      // Everyone may read the rights passed on to themselves (profile page).
      if (mitglied !== akteur && !permissions.includes('mitglieder:lesen')) {
        throw new HTTPException(403, { message: 'Forbidden' });
      }
      return c.json(
        await alsDtos(
          await deps.rechteUeberlassungen.fuerMitglied(mitglied as string),
          akteur,
          permissions,
        ),
      );
    })
    .post(
      '/rechte-ueberlassungen',
      auth,
      zValidator('json', rechteUeberlassungDatenSchema),
      async (c) => {
        const daten = c.req.valid('json');
        const akteur = c.get('user').sub;
        const permissions = c.get('permissions');
        const heute = heuteBerlin();
        if (daten.ende !== null && daten.ende < heute) {
          throw new HTTPException(400, { message: 'Das Ende liegt in der Vergangenheit.' });
        }
        if (daten.empfaengerSub === akteur) {
          throw new HTTPException(400, {
            message: 'Du kannst dir selbst keine Rechte überlassen.',
          });
        }

        let besetzungId: string | null = null;
        let eigeneBesetzung: { startDatum: string; endDatum: string | null } | undefined;
        let postenBezeichnung: ((anrede: Parameters<typeof bezeichnungFuer>[1]) => string) | null =
          null;
        if (daten.postenId) {
          const p = await deps.posten.holen(daten.postenId);
          if (!p) throw new HTTPException(404, { message: 'Posten nicht gefunden' });
          if (p.archiviert) throw new HTTPException(400, { message: 'Der Posten ist archiviert.' });
          const eigene = p.besetzungen
            .filter((b) => b.mitgliedSub === akteur && rechteAktiv(b, heute))
            .sort((a, b) => b.startDatum.localeCompare(a.startDatum))[0];
          if (!eigene) {
            throw new HTTPException(permissions.includes(VERGEBEN) ? 400 : 403, {
              message: 'Du hast diesen Posten nicht inne.',
            });
          }
          if (daten.rechte.some((r) => !p.rechte.includes(r))) {
            throw new HTTPException(403, { message: 'Der Posten gewährt diese Rechte nicht.' });
          }
          besetzungId = eigene.id;
          eigeneBesetzung = eigene;
          postenBezeichnung = (anrede) => bezeichnungFuer(p, anrede);
        } else {
          if (!permissions.includes(VERGEBEN)) {
            throw new HTTPException(403, { message: 'Du darfst keine Rechte vergeben.' });
          }
          if (daten.rechte.some((r) => !permissions.includes(r))) {
            throw new HTTPException(403, {
              message: 'Du kannst nur Rechte vergeben, die du selbst hast.',
            });
          }
        }
        await mitgliedMussExistieren(daten.empfaengerSub);

        const id = await deps.rechteUeberlassungen.anlegen({
          empfaengerSub: daten.empfaengerSub,
          besetzungId,
          rechte: daten.rechte,
          start: daten.start,
          ende: daten.ende,
          erstelltVonSub: akteur,
        });
        await bestEffort(async () => {
          const [von, profil] = await Promise.all([
            akteurMitName(akteur),
            deps.mitglieder.holen(akteur),
          ]);
          const bis = ueberlassungEnde({ ende: daten.ende, besetzungId }, eigeneBesetzung);
          await meldeUeberlassung(deps.benachrichtigungen, {
            empfaengerSub: daten.empfaengerSub,
            vonName: von.name,
            postenBezeichnung: postenBezeichnung?.(profil?.anrede ?? 'neutral') ?? null,
            rechte: daten.rechte,
            start: daten.start,
            ende: bis.ende,
            heute,
          });
        });
        return c.json({ id }, 201);
      },
    )
    .put(
      '/rechte-ueberlassungen/:id',
      auth,
      zValidator('json', rechteUeberlassungAendernSchema),
      async (c) => {
        const daten = c.req.valid('json');
        const permissions = c.get('permissions');
        const u = await deps.rechteUeberlassungen.laden(c.req.param('id'));
        if (!u) throw nichtGefunden();
        const eigenePosten = await eigenePostenIds(c.get('user').sub, heuteBerlin());
        if (!darfVerwalten(u, permissions, eigenePosten)) {
          throw new HTTPException(403, { message: 'Du darfst diese Überlassung nicht ändern.' });
        }
        // Rights that were already part of it may stay; only added ones are checked.
        const neu = daten.rechte.filter((r) => !u.rechte.includes(r));
        if (u.posten) {
          if (neu.some((r) => !u.posten?.rechte.includes(r))) {
            throw new HTTPException(403, { message: 'Der Posten gewährt diese Rechte nicht.' });
          }
        } else if (neu.some((r) => !permissions.includes(r))) {
          throw new HTTPException(403, {
            message: 'Du kannst nur Rechte vergeben, die du selbst hast.',
          });
        }
        if (!(await deps.rechteUeberlassungen.aendern(u.id, daten))) throw nichtGefunden();
        return c.json({ ok: true });
      },
    )
    .delete('/rechte-ueberlassungen/:id', auth, async (c) => {
      const akteur = c.get('user').sub;
      const u = await deps.rechteUeberlassungen.laden(c.req.param('id'));
      if (!u) throw nichtGefunden();
      const eigenePosten = await eigenePostenIds(akteur, heuteBerlin());
      // The recipient may always give their rights back.
      if (u.empfaengerSub !== akteur && !darfVerwalten(u, c.get('permissions'), eigenePosten)) {
        throw new HTTPException(403, { message: 'Du darfst diese Überlassung nicht beenden.' });
      }
      if (!(await deps.rechteUeberlassungen.loeschen(u.id))) throw nichtGefunden();
      return c.json({ ok: true });
    });
};
