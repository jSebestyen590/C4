import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  eventEingabeSchema,
  heuteBerlin,
  stimmzettelFehler,
  stimmzettelSchema,
  umfrageEingabeSchema,
  umfrageLaeuft,
  ungueltigNachAenderung,
  ausVorlage,
  ausVorlageZuZeit,
  bedarfZusammen,
  dienstVerteilung,
  MAX_DAUER_MS,
  terminSpanne,
  terminWahlSchema,
  type EventEingabe,
  type UmfrageListeDto,
  type UmfrageTermin,
  privatpartyOptionName,
} from '@c4/shared';
import { bestEffort } from '../benachrichtigungen';
import { baueSchulungAnsicht } from '../schulungAnsicht';
import { UmfrageKonflikt, type UmfragenCursor } from '../umfragen';
import {
  alsDetailDto,
  alsListeDto,
  darfBearbeiten,
  darfAbstimmen,
  darfSehen,
  gueltigAbgestimmt,
  kreisDerUmfrage,
  type Aufrufer,
} from '../umfrageAnsicht';
import { meldeErneutAbstimmen, meldeNeueUmfrage, meldeTermin } from '../umfrageBenachrichtigungen';
import { istDeaktiviert } from '../mitglieder';
import { terminQuellen as terminQuellenModul } from '../umfrageSpeichern';
import { type AuthEnv } from '../auth';
import type { RoutenKontext } from './kontext';
import { cursorSchreiben, cursorLesen, MITGLIED_DEAKTIVIERT } from './kontext';

/** Ended polls per page, and how many are read from the database at once to fill one. */
export const UMFRAGEN_SEITE = 20;

const UMFRAGEN_STAPEL = 50;

export const umfragenRoutes = (ctx: RoutenKontext) => {
  const {
    deps,
    auth,
    umfragenLesen,
    umfragenVerwalten,
    kalenderFehler,
    umfrageKontext,
    umfrageSpeichern,
    terminVorbereiten,
    eigenesProfilMussExistieren,
    gefunden,
    akteurMitName,
  } = ctx;

  const schulungAnsicht = baueSchulungAnsicht(deps);

  const umfrageAufrufer = (c: {
    get(k: 'user'): { sub: string };
    get(k: 'permissions'): string[];
  }): Aufrufer => ({
    sub: c.get('user').sub,
    verwaltung: c.get('permissions').includes('umfragen:verwalten'),
  });

  /** Ids of the polls linked to a Schulung the caller manages (all with `schulungen:verwalten`). */
  const schulungsUmfragen = async (c: Parameters<typeof umfrageAufrufer>[0]) => {
    const alle = await deps.umfragen.schulungsUmfragen();
    if (alle.size === 0) return undefined;
    if (c.get('permissions').includes('schulungen:verwalten')) return new Set(alle.keys());
    const zustaendig = await deps.schulungen.zustaendigeSchulungen(
      c.get('user').sub,
      heuteBerlin(),
    );
    return new Set(
      [...alle].flatMap(([umfrageId, schulungId]) =>
        zustaendig.has(schulungId) ? [umfrageId] : [],
      ),
    );
  };

  /**
   * Like `umfrageAufrufer`; holders of `privatpartys:verwalten` also see, handle and vote in the polls of
   * Privatpartys (`mitParty`), and those who manage a Schulung handle its Terminfindungen.
   */
  const aufruferMitParty = async (
    c: Parameters<typeof umfrageAufrufer>[0],
    mitParty = true,
  ): Promise<Aufrufer> => {
    const a = umfrageAufrufer(c);
    if (a.verwaltung) return a;
    const [privatpartys, schulungen] = await Promise.all([
      mitParty && c.get('permissions').includes('privatpartys:verwalten')
        ? deps.privatpartys.umfrageIds()
        : undefined,
      schulungsUmfragen(c),
    ]);
    return { ...a, ...(privatpartys && { privatpartys }), ...(schulungen && { schulungen }) };
  };

  /** Names of the Schulungen the given polls are linked to (empty when none is linked). */
  const schulungNamen = async (
    liste: readonly { schulung?: { schulungId: string } | null }[],
  ): Promise<Map<string, string>> =>
    liste.some((u) => u.schulung)
      ? new Map((await deps.schulungen.alle()).map((s) => [s.id, s.name]))
      : new Map();

  /** The DTO with `schulung: { id, name }` of the linked Schulung (null when not linked). */
  const mitSchulung = <T extends UmfrageListeDto>(
    dto: T,
    u: { schulung?: { schulungId: string } | null },
    namen: ReadonlyMap<string, string>,
  ): T => {
    const id = u.schulung?.schulungId;
    const name = id ? namen.get(id) : undefined;
    return { ...dto, schulung: id && name !== undefined ? { id, name } : null };
  };

  /** The poll if the caller may see it; 404 otherwise, so other polls stay hidden. */
  const sichtbareUmfrage = async (id: string, a: Aufrufer) => {
    const [u, k] = await Promise.all([deps.umfragen.holen(id), umfrageKontext()]);
    if (!u || !darfSehen(u, kreisDerUmfrage(u, k), a)) {
      throw new HTTPException(404, { message: 'Umfrage nicht gefunden' });
    }
    return { u, k };
  };

  const terminQuellen = (termin: UmfrageTermin, nurAktive: boolean) =>
    terminQuellenModul(deps.kalender, termin, nurAktive);

  /** Dauer and Bedarf of a scheduling poll for display (all Dienstformen of a Vorlage together). */
  const terminAnzeige = async (termin: UmfrageTermin) => {
    const [{ vorlage, kategorie }, dienstformen] = await Promise.all([
      terminQuellen(termin, false),
      deps.kalender.dienstformen(true),
    ]);
    const plaetze = vorlage
      ? vorlage.schichten.flatMap((s) => (s.art === 'betrieb' ? s.bedarfe : []))
      : termin.bedarf
        ? [termin.bedarf]
        : [];
    const zusammen = bedarfZusammen(plaetze);
    return {
      terminDauer: kategorie?.dauer ?? null,
      terminBedarf:
        kategorie?.art === 'dienste' && plaetze.length > 0
          ? {
              minimum: zusammen.minimum,
              wunsch: zusammen.wunsch,
              dienstformen: zusammen.dienstformIds.map(
                (id) => dienstformen.find((d) => d.id === id)?.name ?? id,
              ),
            }
          : null,
    };
  };

  /** 400 when one of the members is deactivated (unknown subs are left to the store). */
  const personenAktivPruefen = async (subs: readonly string[]) => {
    if (subs.length === 0) return;
    const rows = await deps.mitglieder.alle();
    const deaktiviert = new Set(rows.filter(istDeaktiviert).map((r) => r.sub));
    if (subs.some((s) => deaktiviert.has(s))) {
      throw new HTTPException(400, { message: MITGLIED_DEAKTIVIERT });
    }
  };

  return (
    new Hono<AuthEnv>()
      .get('/umfragen', auth, umfragenLesen, async (c) => {
        const a = await aufruferMitParty(c);
        const [liste, k] = await Promise.all([
          deps.umfragen.laufende(heuteBerlin()),
          umfrageKontext(),
        ]);
        const namen = await schulungNamen(liste);
        return c.json(
          liste.flatMap((u) => {
            const kreis = kreisDerUmfrage(u, k);
            return darfSehen(u, kreis, a)
              ? [mitSchulung(alsListeDto(u, k, a, kreis), u, namen)]
              : [];
          }),
        );
      })
      // Ended polls page by page; `weiter` is the cursor of the next page (null: no more).
      .get('/umfragen/beendet', auth, umfragenLesen, async (c) => {
        const a = await aufruferMitParty(c);
        const heute = heuteBerlin();
        const k = await umfrageKontext();
        let nach = cursorLesen(c.req.query('nach'));
        const seite: {
          dto: UmfrageListeDto;
          cursor: UmfragenCursor;
          schulung?: { schulungId: string } | null;
        }[] = [];
        // Visibility is checked here, so read on until the page and one more are found.
        for (;;) {
          const stapel = await deps.umfragen.beendete(heute, UMFRAGEN_STAPEL, nach);
          for (const u of stapel) {
            const kreis = kreisDerUmfrage(u, k);
            nach = { erstelltAm: u.erstelltAm, id: u.id };
            if (darfSehen(u, kreis, a))
              seite.push({ dto: alsListeDto(u, k, a, kreis), cursor: nach, schulung: u.schulung });
            if (seite.length > UMFRAGEN_SEITE) break;
          }
          if (seite.length > UMFRAGEN_SEITE || stapel.length < UMFRAGEN_STAPEL) break;
        }
        const umfragen = seite.slice(0, UMFRAGEN_SEITE);
        const letzte = umfragen.at(-1)?.cursor;
        const namen = await schulungNamen(umfragen);
        return c.json({
          umfragen: umfragen.map((e) => mitSchulung(e.dto, e, namen)),
          weiter: seite.length > UMFRAGEN_SEITE && letzte ? cursorSchreiben(letzte) : null,
        });
      })
      .get('/umfragen/:id', auth, umfragenLesen, async (c) => {
        const a = await aufruferMitParty(c);
        const { u, k } = await sichtbareUmfrage(c.req.param('id'), a);
        const dto = mitSchulung(alsDetailDto(u, k, a), u, await schulungNamen([u]));
        return c.json(u.termin ? { ...dto, ...(await terminAnzeige(u.termin)) } : dto);
      })
      .post(
        '/umfragen',
        auth,
        umfragenLesen,
        zValidator('json', umfrageEingabeSchema),
        async (c) => {
          const sub = c.get('user').sub;
          await eigenesProfilMussExistieren(sub);
          const eingabe = await terminVorbereiten(c.req.valid('json'));
          const verknuepfung = eingabe.schulung;
          if (verknuepfung && eingabe.termin) {
            await schulungAnsicht.schulungTerminPruefen(
              sub,
              c.get('permissions'),
              verknuepfung.schulungId,
              eingabe.termin.kategorieId,
            );
          }
          await personenAktivPruefen([...eingabe.pflicht.personen, ...eingabe.optional.personen]);
          const id = await deps.umfragen.anlegen(umfrageSpeichern(eingabe), sub, verknuepfung);
          await bestEffort(async () => {
            const [u, k, akteur] = await Promise.all([
              deps.umfragen.holen(id),
              umfrageKontext(),
              akteurMitName(sub),
            ]);
            if (u) await meldeNeueUmfrage(deps.benachrichtigungen, u, k, akteur);
          });
          return c.json({ id }, 201);
        },
      )
      .put(
        '/umfragen/:id',
        auth,
        umfragenLesen,
        zValidator('json', umfrageEingabeSchema),
        async (c) => {
          const a = await aufruferMitParty(c, false);
          const { u, k } = await sichtbareUmfrage(c.req.param('id'), a);
          if (!darfBearbeiten(u, a)) throw new HTTPException(403, { message: 'Forbidden' });
          if (!umfrageLaeuft(u)) {
            throw new HTTPException(409, { message: 'Die Umfrage ist beendet.' });
          }
          const eingabe = await terminVorbereiten(c.req.valid('json'));
          // The link to a Schulung is immutable (left out = unchanged); the Kategorie stays Teilnahme.
          const neu = eingabe.schulung;
          if (
            neu &&
            (neu.schulungId !== u.schulung?.schulungId ||
              neu.einladenMonate !== u.schulung.einladenMonate ||
              neu.em !== u.schulung.em)
          ) {
            throw new HTTPException(400, {
              message: 'Die Schulung einer Terminfindung lässt sich nicht ändern.',
            });
          }
          if (u.schulung && !eingabe.termin) {
            throw new HTTPException(400, {
              message: 'Eine Terminfindung einer Schulung bleibt eine Terminumfrage.',
            });
          }
          if (u.schulung && eingabe.termin) {
            const kategorie = (await deps.kalender.kategorien(true)).find(
              (x) => x.id === eingabe.termin!.kategorieId,
            );
            if (kategorie && kategorie.art !== 'teilnahme') {
              throw new HTTPException(400, {
                message: 'Schulungstermine brauchen eine Kategorie mit Teilnahme.',
              });
            }
          }
          // Persons already in the circle may stay, even if they were deactivated since.
          const bisher = new Set([...u.pflicht.personen, ...u.optional.personen]);
          await personenAktivPruefen(
            [...eingabe.pflicht.personen, ...eingabe.optional.personen].filter(
              (p) => !bisher.has(p),
            ),
          );
          if (eingabe.anonym !== u.anonym && u.abgaben.length > 0) {
            throw new HTTPException(400, {
              message: 'Nach der ersten Stimme lässt sich „anonym“ nicht mehr ändern.',
            });
          }
          const daten = umfrageSpeichern(eingabe, u);
          const aenderung = ungueltigNachAenderung(
            daten.fragen.map((f) => ({
              ...f,
              optionIds: f.optionen.map((o) => o.id),
              leerErlaubt: daten.termin !== null || daten.terminFrei,
            })),
            u.stimmen,
            u.abgaben.map((x) => x.sub),
          );
          const schonOffen = new Set(u.abgaben.filter((x) => x.erneutNoetig).map((x) => x.sub));
          const betroffen = aenderung.erneut.filter((s) => !schonOffen.has(s));
          if (betroffen.length > 0 && !eingabe.bestaetigt) {
            return c.json(
              {
                error: 'Durch die Änderung müssen einige erneut abstimmen.',
                betroffene: betroffen.length,
              },
              409,
            );
          }
          gefunden(
            await deps.umfragen.aktualisieren(u.id, daten, aenderung),
            'Umfrage nicht gefunden',
          );
          await bestEffort(async () => {
            const neu = await deps.umfragen.holen(u.id);
            if (!neu) return;
            const vorher = kreisDerUmfrage(u, k);
            const hinzu = new Set(
              [...kreisDerUmfrage(neu, k).keys()].filter((s) => !vorher.has(s)),
            );
            await Promise.all([
              meldeErneutAbstimmen(
                deps.benachrichtigungen,
                neu,
                betroffen.filter((s) => s !== a.sub),
              ),
              hinzu.size > 0
                ? meldeNeueUmfrage(
                    deps.benachrichtigungen,
                    neu,
                    k,
                    await akteurMitName(a.sub),
                    hinzu,
                  )
                : undefined,
            ]);
          });
          return c.json({ ok: true });
        },
      )
      .post('/umfragen/:id/beenden', auth, umfragenLesen, async (c) => {
        const a = await aufruferMitParty(c);
        const { u } = await sichtbareUmfrage(c.req.param('id'), a);
        if (!darfBearbeiten(u, a)) throw new HTTPException(403, { message: 'Forbidden' });
        if (!umfrageLaeuft(u))
          throw new HTTPException(409, { message: 'Die Umfrage ist beendet.' });
        await deps.umfragen.beenden(u.id, new Date());
        return c.json({ ok: true });
      })
      .post(
        '/umfragen/:id/event',
        auth,
        umfragenLesen,
        zValidator('json', terminWahlSchema),
        async (c) => {
          const a = await aufruferMitParty(c);
          const permissions = c.get('permissions');
          const { u, k } = await sichtbareUmfrage(c.req.param('id'), a);
          if (!darfBearbeiten(u, a)) throw new HTTPException(403, { message: 'Forbidden' });
          const termin = u.termin;
          if (!termin) throw new HTTPException(400, { message: 'Das ist keine Terminumfrage.' });
          if (umfrageLaeuft(u)) {
            throw new HTTPException(409, { message: 'Beende die Umfrage zuerst.' });
          }
          // A deleted event may be created again.
          if (u.eventId && (await deps.kalender.event(u.eventId))) {
            throw new HTTPException(409, {
              message: 'Aus dieser Umfrage gibt es schon ein Event.',
            });
          }
          const { optionId } = c.req.valid('json');
          const option = u.fragen[0]?.optionen.find((o) => o.id === optionId);
          if (!option?.termin) throw new HTTPException(400, { message: 'Unbekannter Termin.' });
          const { vorlage, kategorie } = await terminQuellen(termin, true);
          if (!kategorie || (termin.vorlageId && !vorlage)) {
            throw new HTTPException(409, {
              message: `${vorlage || !termin.vorlageId ? 'Die Kategorie' : 'Die Vorlage'} gibt es nicht mehr. Lege das Event im Kalender an.`,
            });
          }
          const gueltig = gueltigAbgestimmt(u);
          const vorhanden = new Set(k.mitglieder.map((m) => m.sub));
          const zustimmende = [
            ...new Set(
              u.stimmen
                .filter(
                  (s) => s.optionId === option.id && gueltig.has(s.sub) && vorhanden.has(s.sub),
                )
                .map((s) => s.sub),
            ),
          ];
          // A title taken over from the Vorlage or Kategorie stays empty, so the event follows them.
          const vorgabe = vorlage?.titel || kategorie.name;
          const titel = u.titel === vorgabe ? (vorlage?.titel ?? '') : u.titel;
          const teilnahme = kategorie.art === 'teilnahme';
          // The poll of a Privatparty: the chosen option is one of its wish dates (found by its name).
          const privatparty = await deps.privatpartys.nachUmfrage(u.id);
          if (
            privatparty &&
            (privatparty.status === 'abgesagt' ||
              (privatparty.status === 'zugesagt' &&
                privatparty.eventId &&
                (await deps.kalender.event(privatparty.eventId))))
          ) {
            throw new HTTPException(409, {
              message: 'Die Privatparty ist bereits zugesagt oder abgesagt.',
            });
          }
          const wunschTermin = privatparty?.termine.find(
            (t) =>
              t.datum === option.termin!.datum && privatpartyOptionName(t) === option.termin!.name,
          );
          let eingabe: EventEingabe;
          if (vorlage && privatparty) {
            // No contact data or request title in the event, only the Vorlage's (else a plain) title.
            const ausDerVorlage = wunschTermin
              ? ausVorlageZuZeit(
                  vorlage,
                  option.termin.datum,
                  wunschTermin.beginn,
                  wunschTermin.ende,
                  kategorie,
                )
              : ausVorlage(vorlage, option.termin.datum, kategorie);
            eingabe = {
              ...ausDerVorlage,
              titel: vorlage.titel.trim() || 'Privatparty',
              teilnahmeStatus: teilnahme ? [] : null,
              eingeladen: teilnahme ? zustimmende : [],
            };
          } else if (vorlage) {
            const ausDerVorlage = ausVorlage(vorlage, option.termin.datum, kategorie);
            eingabe = {
              ...ausDerVorlage,
              titel,
              beschreibung: u.beschreibung ?? ausDerVorlage.beschreibung,
              teilnahmeStatus: teilnahme ? [] : null,
              eingeladen: teilnahme ? zustimmende : [],
            };
          } else {
            const { beginn, ende } = terminSpanne(termin, option.termin, kategorie.dauer);
            // One Schicht from the start, at most 24 hours (multi-day events get more by hand).
            const schichtEnde = new Date(
              Math.min(new Date(ende).getTime(), new Date(beginn).getTime() + MAX_DAUER_MS),
            ).toISOString();
            eingabe = eventEingabeSchema.parse({
              titel,
              beschreibung: u.beschreibung,
              kategorieId: kategorie.id,
              beginn,
              ende,
              schichten:
                !teilnahme && termin.bedarf
                  ? [{ art: 'betrieb', beginn, ende: schichtEnde, bedarfe: [termin.bedarf] }]
                  : [],
              teilnahmeStatus: teilnahme ? [] : null,
              eingeladen: teilnahme ? zustimmende : [],
            });
          }
          // The poll of a Schulung: the event becomes its Termin (same checks as creating one in the calendar).
          let schulung: { schulungId: string; einladenMonate: number } | undefined;
          if (u.schulung) {
            await schulungAnsicht.schulungTerminPruefen(
              a.sub,
              permissions,
              u.schulung.schulungId,
              kategorie.id,
            );
            schulung = {
              schulungId: u.schulung.schulungId,
              einladenMonate: u.schulung.einladenMonate,
            };
          }
          const eventId = await (
            schulung
              ? deps.kalender.eventAnlegen(eingabe, a.sub, schulung)
              : deps.kalender.eventAnlegen(eingabe, a.sub)
          ).catch(kalenderFehler);
          await deps.umfragen.eventSetzen(u.id, eventId, option.id);
          if (privatparty) {
            await deps.privatpartys.zusagen(privatparty.id, wunschTermin?.id ?? null, eventId);
          }
          if (!teilnahme) {
            // Everybody who agreed gets one Dienst: first up to every Minimum, then every Wunsch.
            const schichten = (await deps.kalender.event(eventId))?.schichten ?? [];
            const plaetze = schichten.flatMap((sch) =>
              sch.art === 'betrieb' ? sch.bedarfe.map((b) => ({ schichtId: sch.id, ...b })) : [],
            );
            for (const { sub, platz } of dienstVerteilung(plaetze, zustimmende)) {
              await deps.kalender
                .dienstEintragen(
                  platz.schichtId,
                  { dienstformId: platz.dienstformId, kommentar: null, mitgliedSub: sub },
                  a.sub,
                )
                .catch((err: unknown) => console.error('Poll: entering a Dienst failed', err));
            }
          }
          await bestEffort(() =>
            meldeTermin(
              deps.benachrichtigungen,
              { titel: u.titel, eventId, text: option.text },
              [...kreisDerUmfrage(u, k).keys()].filter((s) => s !== a.sub),
              new Set(zustimmende),
            ),
          );
          return c.json({ eventId }, 201);
        },
      )
      .delete('/umfragen/:id', auth, umfragenVerwalten, async (c) => {
        gefunden(await deps.umfragen.loeschen(c.req.param('id')), 'Umfrage nicht gefunden');
        return c.json({ ok: true });
      })
      .put(
        '/umfragen/:id/stimme',
        auth,
        umfragenLesen,
        zValidator('json', stimmzettelSchema),
        async (c) => {
          const a = await aufruferMitParty(c);
          const { u, k } = await sichtbareUmfrage(c.req.param('id'), a);
          if (!darfAbstimmen(u, kreisDerUmfrage(u, k), a)) {
            throw new HTTPException(403, { message: 'Du bist bei dieser Umfrage nicht gefragt.' });
          }
          if (!umfrageLaeuft(u))
            throw new HTTPException(409, { message: 'Die Umfrage ist beendet.' });
          await eigenesProfilMussExistieren(a.sub);
          const zettel = c.req.valid('json');
          const fehler = stimmzettelFehler(
            u.fragen.map((f) => ({
              ...f,
              optionIds: f.optionen.map((o) => o.id),
              leerErlaubt: u.termin !== null || u.terminFrei,
            })),
            zettel,
          );
          if (fehler) throw new HTTPException(400, { message: fehler });
          await deps.umfragen
            .abstimmen(
              u.id,
              a.sub,
              zettel.antworten.flatMap((x) => [
                ...x.optionIds.map((optionId) => ({
                  frageId: x.frageId,
                  optionId,
                  freitext: null,
                })),
                ...(x.freitext
                  ? [{ frageId: x.frageId, optionId: null, freitext: x.freitext }]
                  : []),
              ]),
            )
            .catch((e: unknown) => {
              if (e instanceof UmfrageKonflikt)
                throw new HTTPException(409, { message: e.message });
              throw e;
            });
          return c.json({ ok: true });
        },
      )
  );
  // ----- Waren: Lagerorte;
};
