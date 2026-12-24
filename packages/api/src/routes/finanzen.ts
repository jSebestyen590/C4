import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import { createHash, randomUUID } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import {
  BELEGE_MAX,
  pruefeArchiv,
  belegBuchenSchema,
  belegEinreichenSchema,
  steuersatzGueltigAm,
  steuersatzZeitraumEingabeSchema,
  type SteuersatzZeitraumDto,
  belegEntwurfDatenSchema,
  belegVerwerfenSchema,
  posteingangAbfrageSchema,
  posteingangGrundSchema,
  type PosteingangAbrufDto,
  type PosteingangDetailDto,
  type PosteingangDto,
  type PosteingangEintragDto,
  type PosteingangStatusDto,
  formatEuro,
  hexZuBase64,
  type EinreichungDetailDto,
  type EinreichungAuswahlDto,
  type EinreichungDto,
  belegDateiUploadSchema,
  belegEntwurfSchema,
  eRechnungLesenSchema,
  eRechnungVorbelegung,
  type BelegDubletteDto,
  type BelegEntwurfDaten,
  type ERechnungLesenDto,
  type PositionsZuordnungDto,
  artikelAendernSchema,
  belegeAbfrageSchema,
  type ArtikelDto,
  erstattungEingabeSchema,
  rechnungsstellerAendernSchema,
  rechnungsstellerEingabeSchema,
  warengruppeKategorieSchema,
  meineAuslagen,
  type AuslageMitgliedDto,
  type MeineAuslagenDto,
  type AuslagenDto,
  type BelegDetailDto,
  type BelegEntwurfDto,
  type BelegeSeiteDto,
  type BelegListeDto,
  type BelegUploadDto,
  type ArtikelKategorieVorschlaege,
  type BelegWareDto,
  type WarengruppeKategorieDto,
  buchungEingabeSchema,
  JOURNAL_MAX,
  kasseAendernSchema,
  kasseEingabeSchema,
  KASSENABRECHNUNGEN_MAX,
  kassenabrechnungEingabeSchema,
  kassenabrechnungenAbfrageSchema,
  kassenzaehlungEingabeSchema,
  kassenzaehlungenAbfrageSchema,
  eventKassenSchema,
  type EventKassenDto,
  type KasseDto,
  type KasseKurzDto,
  type KassenabrechnungDetailDto,
  type KassenabrechnungListeDto,
  type KassenabrechnungenSeiteDto,
  type KassenabrechnungVorschauDto,
  type KassenzaehlungDto,
  journalAbfrageSchema,
  kontoAendernSchema,
  kontoArchivSchema,
  kontoEingabeSchema,
  pruefeKette,
  kanonisch,
  kanonischJson,
  heuteBerlin,
  ersterOffenerTag,
  festgeschriebenBis,
  festschreibungEingabeSchema,
  DATENEXPORT_TABELLEN,
  beschreibungTxt,
  datenexportEingabeSchema,
  indexXml,
  GDPDU_DTD,
  GDPDU_DTD_NAME,
  tabelleAlsCsv,
  type DatenexportDto,
  type DatenexportErgebnisDto,
  type DatenexportStartDto,
  monatAnzeigen,
  naechsterFestschreibbarerMonat,
  type FestschreibungDto,
  type FestschreibungErgebnisDto,
  type FestschreibungsUebersichtDto,
  stornoEingabeSchema,
  type BuchungDetailDto,
  type BuchungenSeiteDto,
  type BuchungListeDto,
  type FinanzMitgliedDto,
  type BargeldUebersichtDto,
  type ZaehlungDetailDto,
  type ZaehlungListeDto,
  type ZaehlungenSeiteDto,
  zaehlungEingabeSchema,
  zaehlungenAbfrageSchema,
  ZAEHLUNGEN_MAX,
  type KettenErgebnisDto,
  type KontoDto,
} from '@c4/shared';
import {
  BuchungUngueltig,
  RechnungsstellerArchiviert,
  FestschreibungKonflikt,
  KontoKonflikt,
  KontoUngueltig,
  StornoKonflikt,
} from '../finanzen';
import {
  BelegWarnungenOffen,
  type EinreichungEintrag,
  type EntwurfAenderung,
  type ERechnungAnhang,
  type PosteingangAktion,
  type PosteingangEintrag,
} from '../finanzenBelege';
import { eRechnungAusArchiv } from '../eRechnung/datei';
import { rechnungsstellerFinden } from '../eRechnung/rechnungssteller';
import { bestEffort, type Sendung } from '../benachrichtigungen';
import { mitgliederMitRecht } from '../privatpartyBenachrichtigungen';
import { WarenKonflikt, WarenUngueltig } from '../waren';
import { type AuthEnv } from '../auth';
import { archivLaden } from '../finanzarchiv';
import type { RoutenKontext } from './kontext';
import { finanzenMitgliederLaden } from './finanzenMitglieder';

const ENTWURF_SPEICHERN_FEHLER: Record<Exclude<EntwurfAenderung, 'ok' | 'fehlt'>, string> = {
  eingegangen:
    'Einen Eingang aus dem Posteingang übernimmst du zuerst, danach kannst du ihn ändern.',
  verworfen: 'Ein verworfener Beleg kann nicht mehr geändert werden.',
  eingereicht: '',
};
const ENTWURF_LOESCHEN_FEHLER: Record<Exclude<EntwurfAenderung, 'ok' | 'fehlt'>, string> = {
  eingereicht: 'Einen eingereichten Beleg kannst du nicht löschen, verwirf ihn mit Grund.',
  eingegangen: 'Ein Eingang aus dem Posteingang kann nicht gelöscht werden, verwirf ihn mit Grund.',
  verworfen: 'Ein verworfener Beleg kann nicht gelöscht werden.',
};

export const finanzenRoutes = (ctx: RoutenKontext) => {
  const {
    deps,
    auth,
    kasseZaehlen,
    finanzenLesen,
    finanzenBuchen,
    belegeEinreichen,
    finanzenVerwalten,
    finanzenPruefen,
    finanzenPruefenOderVerwalten,
    gefunden,
  } = ctx;

  /** Display data of the creators in Finanzen DTOs; null if the member has no profile any more. */
  const finanzenMitglieder = () => finanzenMitgliederLaden(deps);

  /**
   * What the API reads from the file of a draft (never what the client says). `undefined`: keep the stored
   * result (same file as before). A file that cannot be read (logged) counts as no e-invoice; the draft is
   * saved anyway.
   */
  const eRechnungFuerEntwurf = async (
    daten: BelegEntwurfDaten,
    vorher?: { daten: BelegEntwurfDaten; eRechnungPruefung: unknown },
  ): Promise<ERechnungAnhang | undefined> => {
    const datei = daten.datei;
    if (!datei) return { modell: null, pruefung: null };
    const gleicheDatei = vorher?.daten.datei?.sha256 === datei.sha256;
    // An XML file always yields a result: none stored means it was never read.
    if (gleicheDatei && (datei.typ !== 'application/xml' || vorher?.eRechnungPruefung))
      return undefined;
    try {
      const gelesen = await eRechnungAusArchiv(deps.finanzarchiv, datei);
      return { modell: gelesen?.modell ?? null, pruefung: gelesen?.pruefung ?? null };
    } catch (err) {
      console.error('E-invoice of a Beleg file could not be read', err);
      // Never keep the result of another file; the same file keeps what is stored.
      return gleicheDatei ? undefined : { modell: null, pruefung: null };
    }
  };

  const anzeigeName = (m: FinanzMitgliedDto | null) =>
    m ? (m.username ?? `${m.vorname} ${m.nachname}`) : 'Jemand';

  /** A row of the Posteingang list: mail head plus what the e-invoice says (booked entries: what the Beleg says). */
  const posteingangZeile = (
    e: PosteingangEintrag,
    mitglied: (sub: string) => FinanzMitgliedDto | null,
  ): PosteingangEintragDto => {
    const g = e.gebucht;
    return {
      id: e.id,
      status: e.status,
      absender: g ? g.absender : e.mail?.vonName || e.mail?.von || null,
      absenderAdresse: g ? null : (e.mail?.von ?? null),
      betreff: g ? g.betreff : (e.mail?.betreff ?? null),
      eingang: g ? (g.eingang ?? g.am) : (e.mail?.eingang ?? e.erstelltAm),
      lieferant: g ? g.lieferant : e.eRechnung?.verkaeufer.name?.trim() || null,
      betragCent: g ? g.betragCent : (e.eRechnung?.summen.bruttoCent ?? null),
      rechnungsdatum: g ? g.rechnungsdatum : e.eRechnung?.datum || null,
      pruefstufe: g ? g.pruefstufe : (e.eRechnungPruefung?.stufe ?? null),
      hatDatei: g ? g.dateiName !== null : e.daten.datei !== null,
      dateiName: g ? g.dateiName : (e.daten.datei?.name ?? null),
      verworfenGrund: e.verworfenGrund,
      verworfenAm: e.verworfenAm,
      anhangNr: e.anhangNr,
      anhaengeGesamt: e.anhaengeGesamt,
      doppelteNummer: e.doppelteNummer,
      beleg: g ? { id: g.belegId, nummer: g.belegNummer } : null,
      gebuchtAm: g?.am ?? null,
      gebuchtVon: g ? mitglied(g.von) : null,
    };
  };

  /** Turns the result of a status change of a Posteingang entry into an error; `falsch` is the 409 text. */
  const posteingangErgebnis = (aktion: PosteingangAktion, falsch: string) => {
    if (aktion === 'fehlt') throw new HTTPException(404, { message: 'Eintrag nicht gefunden' });
    if (aktion === 'falscher_status') throw new HTTPException(409, { message: falsch });
    if (aktion === 'ohne_datei')
      throw new HTTPException(409, {
        message: 'Eine Mail ohne Anhang kannst du nur verwerfen.',
      });
  };

  /** Sends a push after the request's work is done; a failure never fails the request. */
  const pushSenden = (sendung: () => Promise<Sendung | null>) =>
    bestEffort(async () => {
      const s = await sendung();
      if (s) await deps.benachrichtigungen.senden(s);
    });

  /** `belege.status` push to the submitter of a Beleg. */
  const statusPush = (sub: string, titel: string, text: string) =>
    pushSenden(async () => ({
      subs: [sub],
      art: 'belege.status',
      titel,
      text,
      url: '/app/belege',
    }));

  /** The own submission without the file reference, plus the presigned URL for the detail view. */
  const einreichungDto = (
    e: EinreichungEintrag,
    mitglied: (sub: string) => FinanzMitgliedDto | null,
  ): EinreichungDto => ({
    id: e.id,
    status: e.status,
    belegdatum: e.belegdatum,
    betragCent: e.betragCent,
    rechnungssteller: e.rechnungssteller,
    notiz: e.notiz,
    verworfenGrund: e.verworfenGrund,
    belegNummer: e.belegNummer,
    eingereichtAm: e.eingereichtAm,
    gebuchtCent: e.gebuchtCent,
    gebuchtVonAnrede: e.gebuchtVon ? (mitglied(e.gebuchtVon)?.anrede ?? null) : null,
  });

  /** Maps the domain errors of the Finanzen store to HTTP statuses. */
  const finanzenFehler = (err: unknown): never => {
    if (err instanceof BuchungUngueltig) throw new HTTPException(400, { message: err.message });
    if (err instanceof KontoUngueltig) throw new HTTPException(400, { message: err.message });
    if (err instanceof StornoKonflikt) throw new HTTPException(409, { message: err.message });
    if (err instanceof FestschreibungKonflikt)
      throw new HTTPException(409, { message: err.message });
    if (err instanceof KontoKonflikt) throw new HTTPException(409, { message: err.message });
    if (err instanceof WarenUngueltig) throw new HTTPException(400, { message: err.message });
    if (err instanceof WarenKonflikt) throw new HTTPException(409, { message: err.message });
    throw err;
  };

  return (
    new Hono<AuthEnv>()
      .get('/finanzen/konten', auth, finanzenLesen, async (c) => {
        const mitArchiv = c.req.query('archiviert') === '1';
        const dto: KontoDto[] = await deps.finanzen.konten(mitArchiv);
        return c.json(dto);
      })
      .post(
        '/finanzen/konten',
        auth,
        finanzenVerwalten,
        zValidator('json', kontoEingabeSchema),
        async (c) => {
          const id = await deps.finanzen.kontoAnlegen(c.req.valid('json')).catch(finanzenFehler);
          return c.json({ id }, 201);
        },
      )
      .put(
        '/finanzen/konten/:id/archiv',
        auth,
        finanzenVerwalten,
        zValidator('json', kontoArchivSchema),
        async (c) => {
          gefunden(
            await deps.finanzen
              .kontoArchivieren(c.req.param('id'), c.req.valid('json').archiviert)
              .catch(finanzenFehler),
            'Konto nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      .put(
        '/finanzen/konten/:id',
        auth,
        finanzenVerwalten,
        zValidator('json', kontoAendernSchema),
        async (c) => {
          const daten = c.req.valid('json');
          gefunden(
            await deps.finanzen
              .kontoAendern(c.req.param('id'), {
                ...(daten.name !== undefined && { name: daten.name }),
                ...(daten.art !== undefined && { art: daten.art }),
                ...(daten.parentId !== undefined && { parentId: daten.parentId }),
                ...(daten.stueckelung !== undefined && { stueckelung: daten.stueckelung }),
                ...(daten.steuersatzArt !== undefined && {
                  steuersatzArt: daten.steuersatzArt,
                }),
                ...(daten.euerZeile !== undefined && { euerZeile: daten.euerZeile }),
              })
              .catch(finanzenFehler),
            'Konto nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      // The whole journal matching the filters, newest first, capped at JOURNAL_MAX (the page
      // sorts it itself); `gekappt` says that older matches were left out.
      .get(
        '/finanzen/buchungen',
        auth,
        finanzenLesen,
        zValidator('query', journalAbfrageSchema),
        async (c) => {
          const abfrage = c.req.valid('query');
          const [liste, mitglied] = await Promise.all([
            deps.finanzen.journal({ ...abfrage, limit: JOURNAL_MAX + 1 }),
            finanzenMitglieder(),
          ]);
          const dto: BuchungenSeiteDto = {
            buchungen: liste.slice(0, JOURNAL_MAX).map((b): BuchungListeDto => ({
              ...b,
              erstelltVon: mitglied(b.erstelltVon),
            })),
            gekappt: liste.length > JOURNAL_MAX,
          };
          return c.json(dto);
        },
      )
      .get('/finanzen/buchungen/:id', auth, finanzenLesen, async (c) => {
        const [b, mitglied] = await Promise.all([
          deps.finanzen.buchung(c.req.param('id')),
          finanzenMitglieder(),
        ]);
        const buchung = gefunden(b, 'Buchung nicht gefunden');
        const dto: BuchungDetailDto = { ...buchung, erstelltVon: mitglied(buchung.erstelltVon) };
        return c.json(dto);
      })
      .post(
        '/finanzen/buchungen',
        auth,
        finanzenBuchen,
        zValidator('json', buchungEingabeSchema),
        async (c) => {
          const ergebnis = await deps.finanzen
            .buchen(c.req.valid('json'), c.get('user').sub)
            .catch(finanzenFehler);
          return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
        },
      )
      .post(
        '/finanzen/buchungen/:id/storno',
        auth,
        finanzenBuchen,
        zValidator('json', stornoEingabeSchema),
        async (c) => {
          const ergebnis = gefunden(
            await deps.finanzen
              .stornieren(c.req.param('id'), c.req.valid('json'), c.get('user').sub)
              .catch(finanzenFehler),
            'Buchung nicht gefunden',
          );
          return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
        },
      )
      // Bargeld: the Fächer of the Safe with their stock, and the Zählung protocol.
      .get('/finanzen/bargeld', auth, finanzenLesen, async (c) => {
        const dto: BargeldUebersichtDto = await deps.finanzen.bargeld();
        return c.json(dto);
      })
      .post(
        '/finanzen/zaehlungen',
        auth,
        finanzenBuchen,
        zValidator('json', zaehlungEingabeSchema),
        async (c) => {
          const ergebnis = await deps.finanzen
            .zaehlen(c.req.valid('json'), c.get('user').sub)
            .catch(finanzenFehler);
          return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
        },
      )
      .get(
        '/finanzen/zaehlungen',
        auth,
        finanzenLesen,
        zValidator('query', zaehlungenAbfrageSchema),
        async (c) => {
          const [liste, mitglied] = await Promise.all([
            deps.finanzen.zaehlungen({ ...c.req.valid('query'), limit: ZAEHLUNGEN_MAX + 1 }),
            finanzenMitglieder(),
          ]);
          const dto: ZaehlungenSeiteDto = {
            zaehlungen: liste.slice(0, ZAEHLUNGEN_MAX).map((z): ZaehlungListeDto => ({
              ...z,
              gezaehltVon: mitglied(z.gezaehltVon),
            })),
            gekappt: liste.length > ZAEHLUNGEN_MAX,
          };
          return c.json(dto);
        },
      )
      .get('/finanzen/zaehlungen/:id', auth, finanzenLesen, async (c) => {
        const [z, mitglied] = await Promise.all([
          deps.finanzen.zaehlung(c.req.param('id')),
          finanzenMitglieder(),
        ]);
        const zaehlung = gefunden(z, 'Zählung nicht gefunden');
        const dto: ZaehlungDetailDto = { ...zaehlung, gezaehltVon: mitglied(zaehlung.gezaehltVon) };
        return c.json(dto);
      })
      // Barkassen: master data, Abrechnung by the Finanzer:in and the Dienst-Zählung at events.
      .get('/finanzen/kassen', auth, finanzenLesen, async (c) => {
        const dto: KasseDto[] = await deps.finanzen.kassen(c.req.query('archiviert') === '1');
        return c.json(dto);
      })
      .post(
        '/finanzen/kassen',
        auth,
        finanzenVerwalten,
        zValidator('json', kasseEingabeSchema),
        async (c) => {
          const kontoId = await deps.finanzen
            .kasseAnlegen(c.req.valid('json'))
            .catch(finanzenFehler);
          return c.json({ kontoId }, 201);
        },
      )
      .put(
        '/finanzen/kassen/:kontoId',
        auth,
        finanzenVerwalten,
        zValidator('json', kasseAendernSchema),
        async (c) => {
          gefunden(
            await deps.finanzen
              .kasseAendern(c.req.param('kontoId'), c.req.valid('json'))
              .catch(finanzenFehler),
            'Kasse nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      .get('/finanzen/kassen/:kontoId/abrechnung', auth, finanzenLesen, async (c) => {
        const [v, mitglied] = await Promise.all([
          deps.finanzen.kassenAbrechnungVorschau(c.req.param('kontoId')),
          finanzenMitglieder(),
        ]);
        const vorschau = gefunden(v, 'Kasse nicht gefunden');
        const dto: KassenabrechnungVorschauDto = {
          ...vorschau,
          zaehlungen: vorschau.zaehlungen.map((z) => ({
            ...z,
            gezaehltVon: mitglied(z.gezaehltVon),
          })),
        };
        return c.json(dto);
      })
      .post(
        '/finanzen/kassenabrechnungen',
        auth,
        finanzenBuchen,
        zValidator('json', kassenabrechnungEingabeSchema),
        async (c) => {
          const ergebnis = await deps.finanzen
            .kasseAbrechnen(c.req.valid('json'), c.get('user').sub)
            .catch(finanzenFehler);
          return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
        },
      )
      .get(
        '/finanzen/kassenabrechnungen',
        auth,
        finanzenLesen,
        zValidator('query', kassenabrechnungenAbfrageSchema),
        async (c) => {
          const [liste, mitglied] = await Promise.all([
            deps.finanzen.kassenabrechnungen({
              ...c.req.valid('query'),
              limit: KASSENABRECHNUNGEN_MAX + 1,
            }),
            finanzenMitglieder(),
          ]);
          const dto: KassenabrechnungenSeiteDto = {
            abrechnungen: liste
              .slice(0, KASSENABRECHNUNGEN_MAX)
              .map((a): KassenabrechnungListeDto => ({
                ...a,
                erstelltVon: mitglied(a.erstelltVon),
              })),
            gekappt: liste.length > KASSENABRECHNUNGEN_MAX,
          };
          return c.json(dto);
        },
      )
      .get('/finanzen/kassenabrechnungen/:id', auth, finanzenLesen, async (c) => {
        const [a, mitglied] = await Promise.all([
          deps.finanzen.kassenabrechnung(c.req.param('id')),
          finanzenMitglieder(),
        ]);
        const abrechnung = gefunden(a, 'Kassenabrechnung nicht gefunden');
        const dto: KassenabrechnungDetailDto = {
          ...abrechnung,
          erstelltVon: mitglied(abrechnung.erstelltVon),
        };
        return c.json(dto);
      })
      // The Kassen of an event (Finanzer:in): explicit list, or back to the default of the Kategorie.
      .put(
        '/finanzen/events/:eventId/kassen',
        auth,
        finanzenBuchen,
        zValidator('json', eventKassenSchema),
        async (c) => {
          gefunden(
            await deps.finanzen
              .eventKassenFestlegen(c.req.param('eventId'), c.req.valid('json').kontoIds)
              .catch(finanzenFehler),
            'Event nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      .delete('/finanzen/events/:eventId/kassen', auth, finanzenBuchen, async (c) => {
        gefunden(
          await deps.finanzen
            .eventKassenFestlegen(c.req.param('eventId'), null)
            .catch(finanzenFehler),
          'Event nicht gefunden',
        );
        return c.json({ ok: true });
      })
      // For everyone who may count: the active Kassen without stock and the counts of an event.
      .get('/kassen', auth, kasseZaehlen, async (c) => {
        const dto: KasseKurzDto[] = await deps.finanzen.kassenKurz();
        return c.json(dto);
      })
      .get(
        '/kassen/zaehlungen',
        auth,
        kasseZaehlen,
        zValidator('query', kassenzaehlungenAbfrageSchema),
        async (c) => {
          const [e, mitglied] = await Promise.all([
            deps.finanzen.eventKassen(c.req.valid('query').eventId),
            finanzenMitglieder(),
          ]);
          const eintrag = gefunden(e, 'Event nicht gefunden');
          const dto: EventKassenDto = {
            ...eintrag,
            zaehlungen: eintrag.zaehlungen.map((z): KassenzaehlungDto => ({
              ...z,
              gezaehltVon: mitglied(z.gezaehltVon),
            })),
          };
          return c.json(dto);
        },
      )
      .post(
        '/kassen/zaehlungen',
        auth,
        kasseZaehlen,
        zValidator('json', kassenzaehlungEingabeSchema),
        async (c) => {
          const ergebnis = await deps.finanzen
            .kasseZaehlen(c.req.valid('json'), c.get('user').sub)
            .catch(finanzenFehler);
          return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
        },
      )
      // Belege: Rechnungssteller, drafts, booking, file upload and the Auslagen of members.
      .get('/finanzen/rechnungssteller', auth, finanzenLesen, async (c) =>
        c.json(await deps.finanzen.rechnungssteller(c.req.query('archiviert') === '1')),
      )
      .post(
        '/finanzen/rechnungssteller',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungsstellerEingabeSchema),
        async (c) => {
          try {
            const id = await deps.finanzen.rechnungsstellerAnlegen(c.req.valid('json'));
            return c.json({ id }, 201);
          } catch (err) {
            if (err instanceof RechnungsstellerArchiviert)
              return c.json(
                {
                  error: err.message,
                  archivierterRechnungssteller: { id: err.id, name: err.name },
                },
                409,
              );
            return finanzenFehler(err);
          }
        },
      )
      .patch(
        '/finanzen/rechnungssteller/:id',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungsstellerAendernSchema),
        async (c) => {
          gefunden(
            await deps.finanzen
              .rechnungsstellerAendern(c.req.param('id'), c.req.valid('json'))
              .catch(finanzenFehler),
            'Rechnungssteller nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      .get('/finanzen/rechnungssteller/:id/zuordnungen', auth, finanzenLesen, async (c) => {
        const [liste, mitglied] = await Promise.all([
          deps.finanzen.zuordnungen(c.req.param('id')),
          finanzenMitglieder(),
        ]);
        return c.json<PositionsZuordnungDto[]>(
          liste.map((z) => ({ ...z, gemerktVon: mitglied(z.gemerktVon) })),
        );
      })
      .delete(
        '/finanzen/rechnungssteller/:id/zuordnungen/:zid',
        auth,
        finanzenBuchen,
        async (c) => {
          gefunden(
            await deps.finanzen.zuordnungLoeschen(c.req.param('id'), c.req.param('zid')),
            'Zuordnung nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      .get(
        '/finanzen/belege',
        auth,
        finanzenLesen,
        zValidator('query', belegeAbfrageSchema),
        async (c) => {
          const [liste, mitglied] = await Promise.all([
            deps.finanzen.belege({ ...c.req.valid('query'), limit: BELEGE_MAX + 1 }),
            finanzenMitglieder(),
          ]);
          const gebucht = liste.filter((b) => b.status !== 'entwurf');
          const dto: BelegeSeiteDto = {
            belege: [
              ...liste.filter((b) => b.status === 'entwurf'),
              ...gebucht.slice(0, BELEGE_MAX),
            ].map(({ mitgliedId, eingereichtVon, ...rest }): BelegListeDto => ({
              ...rest,
              mitglied: mitgliedId ? mitglied(mitgliedId) : null,
              eingereichtVon: eingereichtVon ? mitglied(eingereichtVon) : null,
            })),
            gekappt: gebucht.length > BELEGE_MAX,
          };
          return c.json(dto);
        },
      )
      .get('/finanzen/belege/:id', auth, finanzenLesen, async (c) => {
        const [b, mitglied] = await Promise.all([
          deps.finanzen.beleg(c.req.param('id')),
          finanzenMitglieder(),
        ]);
        const { mitgliedId, erstelltVon, eingereichtVon, datei, privat, ...beleg } = gefunden(
          b,
          'Beleg nicht gefunden',
        );
        const dto: BelegDetailDto = {
          ...beleg,
          privat: privat && {
            positionen: privat.positionen,
            privatCent: privat.privatCent,
            mitglied: privat.mitgliedId ? mitglied(privat.mitgliedId) : null,
          },
          mitglied: mitgliedId ? mitglied(mitgliedId) : null,
          erstelltVon: mitglied(erstelltVon),
          eingereichtVon: eingereichtVon ? mitglied(eingereichtVon) : null,
          datei: datei && { ...datei, url: await deps.finanzarchiv.anzeigeUrl(datei.schluessel) },
        };
        return c.json(dto);
      })
      // Reads the e-invoice of an uploaded file (XML or ZUGFeRD/Factur-X PDF) and prepares a draft from it.
      .post(
        '/finanzen/belege/e-rechnung-lesen',
        auth,
        finanzenBuchen,
        zValidator('json', eRechnungLesenSchema),
        async (c) => {
          const { datei } = c.req.valid('json');
          let gelesen;
          try {
            gelesen = await eRechnungAusArchiv(deps.finanzarchiv, datei);
          } catch (err) {
            console.error('E-invoice could not be read', err);
            throw new HTTPException(404, { message: 'Die Datei liegt nicht im Archiv.' });
          }
          if (!gelesen) return c.json<ERechnungLesenDto>({ erkannt: false });
          const { modell, pruefung } = gelesen;
          let dto: ERechnungLesenDto = {
            erkannt: true,
            modell,
            pruefung,
            vorschlag: null,
            rechnungsstellerId: null,
            archivierterRechnungssteller: null,
            neuerRechnungssteller: null,
            dublette: null,
            bezugBeleg: null,
            kategorieId: null,
            zuordnungen: [],
          };
          if (modell) {
            const treffer = rechnungsstellerFinden(
              await deps.finanzen.rechnungssteller(true),
              modell.verkaeufer,
            );
            const historie = treffer
              ? await deps.finanzen.rechnungsstellerHistorie(treffer.id, modell.nummer)
              : null;
            const zuordnungen = treffer
              ? await deps.finanzen.zuordnungenFuerVorbelegung(treffer.id)
              : [];
            // The booked Beleg the invoice refers to (BT-25), found like the duplicate check.
            let bezugBeleg: BelegDubletteDto | null = null;
            if (treffer)
              for (const bezug of modell.bezuege) {
                bezugBeleg =
                  (await deps.finanzen.rechnungsstellerHistorie(treffer.id, bezug.nummer))
                    .dublette ?? null;
                if (bezugBeleg) break;
              }
            dto = {
              ...dto,
              bezugBeleg,
              vorschlag: eRechnungVorbelegung(modell, historie?.kategorieId ?? null, zuordnungen),
              zuordnungen,
              rechnungsstellerId: treffer && !treffer.archiviert ? treffer.id : null,
              archivierterRechnungssteller: treffer?.archiviert
                ? { id: treffer.id, name: treffer.name }
                : null,
              neuerRechnungssteller: treffer
                ? null
                : {
                    name: modell.verkaeufer.name?.trim() || 'Unbekannt',
                    ustId: modell.verkaeufer.ustIdNr,
                    steuernummer: modell.verkaeufer.steuernummer,
                  },
              dublette: historie?.dublette ?? null,
              kategorieId: historie?.kategorieId ?? null,
            };
          }
          return c.json(dto);
        },
      )
      .post('/finanzen/belege/:id/kopieren', auth, finanzenBuchen, async (c) => {
        const id = gefunden(
          await deps.finanzen.entwurfKopieren(c.req.param('id'), c.get('user').sub),
          'Beleg nicht gefunden',
        );
        return c.json({ id }, 201);
      })
      .post(
        '/finanzen/beleg-entwuerfe',
        auth,
        finanzenBuchen,
        zValidator('json', belegEntwurfSchema),
        async (c) => {
          const daten = c.req.valid('json').daten;
          const id = await deps.finanzen.entwurfAnlegen(
            daten,
            c.get('user').sub,
            await eRechnungFuerEntwurf(daten),
          );
          return c.json({ id }, 201);
        },
      )
      .get('/finanzen/beleg-entwuerfe/:id', auth, finanzenLesen, async (c) => {
        const [e, warnungen, mitglied] = await Promise.all([
          deps.finanzen.entwurf(c.req.param('id')),
          deps.finanzen.belegWarnungen(c.req.param('id')),
          finanzenMitglieder(),
        ]);
        const entwurf = gefunden(e, 'Entwurf nicht gefunden');
        const dto: BelegEntwurfDto = {
          id: entwurf.id,
          daten: entwurf.daten,
          dateiUrl: entwurf.daten.datei
            ? await deps.finanzarchiv.anzeigeUrl(entwurf.daten.datei.schluessel)
            : null,
          warnungen: warnungen ?? [],
          status: entwurf.status,
          eingereichtVon: entwurf.eingereichtVon ? mitglied(entwurf.eingereichtVon) : null,
          eingereichtAm: entwurf.eingereichtAm,
          verworfenGrund: entwurf.verworfenGrund,
          erstelltVon: mitglied(entwurf.erstelltVon),
          erstelltAm: entwurf.erstelltAm,
          geaendertAm: entwurf.geaendertAm,
          eRechnung: entwurf.eRechnung,
          eRechnungPruefung: entwurf.eRechnungPruefung,
          posteingang: entwurf.posteingang,
        };
        return c.json(dto);
      })
      .put(
        '/finanzen/beleg-entwuerfe/:id',
        auth,
        finanzenBuchen,
        zValidator('json', belegEntwurfSchema),
        async (c) => {
          const id = c.req.param('id');
          const daten = c.req.valid('json').daten;
          const vorher = gefunden(await deps.finanzen.entwurf(id), 'Entwurf nicht gefunden');
          // The file of an entry from the Rechnungs-Mail inbox is the received business letter: it stays as it is.
          if (vorher.posteingang && daten.datei?.sha256 !== vorher.daten.datei?.sha256)
            throw new HTTPException(409, {
              message: 'Die Datei eines Posteingang-Eintrags kann nicht geändert werden.',
            });
          const ergebnis = await deps.finanzen.entwurfSpeichern(
            id,
            daten,
            await eRechnungFuerEntwurf(daten, vorher),
          );
          if (ergebnis === 'fehlt')
            throw new HTTPException(404, { message: 'Entwurf nicht gefunden' });
          if (ergebnis !== 'ok')
            throw new HTTPException(409, { message: ENTWURF_SPEICHERN_FEHLER[ergebnis] });
          return c.json({ ok: true });
        },
      )
      .delete('/finanzen/beleg-entwuerfe/:id', auth, finanzenBuchen, async (c) => {
        if (await deps.finanzen.posteingangEintrag(c.req.param('id')))
          throw new HTTPException(409, {
            message:
              'Ein Eingang aus dem Posteingang kann nicht gelöscht werden, verwirf ihn mit Grund.',
          });
        const ergebnis = await deps.finanzen.entwurfLoeschen(c.req.param('id'));
        if (ergebnis === 'fehlt')
          throw new HTTPException(404, { message: 'Entwurf nicht gefunden' });
        if (ergebnis !== 'ok')
          throw new HTTPException(409, { message: ENTWURF_LOESCHEN_FEHLER[ergebnis] });
        return c.json({ ok: true });
      })
      .post(
        '/finanzen/beleg-entwuerfe/:id/buchen',
        auth,
        finanzenBuchen,
        zValidator('json', belegBuchenSchema),
        async (c) => {
          const id = c.req.param('id');
          const mitglied = await finanzenMitglieder();
          const entwurf = await deps.finanzen.entwurf(id);
          const zahler = entwurf?.daten.zahlweg === 'auslage' ? entwurf.daten.mitgliedId : null;
          if (zahler && !mitglied(zahler))
            throw new HTTPException(400, { message: 'Das Mitglied der Auslage gibt es nicht.' });
          // The file must be in the archive before booking (no S3 call inside the transaction). An
          // already booked draft is gone: the retry skips this and gets its idempotent answer.
          const datei = entwurf?.daten.datei;
          if (deps.finanzarchiv.eingerichtet && datei) {
            let pruefsumme: string | null;
            try {
              pruefsumme = await deps.finanzarchiv.dateiPruefsumme(datei.schluessel);
            } catch {
              throw new HTTPException(503, {
                message:
                  'Das Finanzarchiv ist nicht erreichbar. Bitte versuche es später noch einmal.',
              });
            }
            if (pruefsumme !== hexZuBase64(datei.sha256))
              throw new HTTPException(409, {
                message:
                  'Die Datei ist nicht hochgeladen. Lade sie im Beleg noch einmal hoch und buche dann erneut.',
              });
          }
          try {
            const ergebnis = gefunden(
              await deps.finanzen.entwurfBuchen(id, c.req.valid('json'), c.get('user').sub),
              'Entwurf nicht gefunden',
            );
            if (!ergebnis.wiederholt && entwurf?.eingereichtVon) {
              const betrag = entwurf.daten.eingereichtBetragCent;
              await statusPush(
                entwurf.eingereichtVon,
                'Dein Beleg wurde gebucht',
                betrag === null || betrag === undefined
                  ? 'Dein Beleg wurde gebucht.'
                  : `Dein Beleg über ${formatEuro(betrag)} wurde gebucht.`,
              );
            }
            return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
          } catch (err) {
            if (err instanceof BelegWarnungenOffen)
              return c.json({ error: err.message, warnungen: err.warnungen }, 409);
            return finanzenFehler(err);
          }
        },
      )
      .post(
        '/finanzen/beleg-entwuerfe/:id/verwerfen',
        auth,
        finanzenBuchen,
        zValidator('json', belegVerwerfenSchema),
        async (c) => {
          const id = c.req.param('id');
          const { grund } = c.req.valid('json');
          const entwurf = gefunden(await deps.finanzen.entwurf(id), 'Entwurf nicht gefunden');
          const ergebnis = await deps.finanzen.entwurfVerwerfen(id, grund, c.get('user').sub);
          if (ergebnis === 'fehlt')
            throw new HTTPException(404, { message: 'Entwurf nicht gefunden' });
          if (ergebnis === 'nicht_eingereicht')
            throw new HTTPException(409, {
              message: 'Nur eingereichte Belege kannst du verwerfen.',
            });
          if (entwurf.eingereichtVon)
            await statusPush(
              entwurf.eingereichtVon,
              'Dein Beleg wurde verworfen',
              `Dein Beleg wurde verworfen: ${grund}`,
            );
          return c.json({ ok: true });
        },
      )
      // ----- Posteingang (mails of the Rechnungs-Mail inbox, see docs/finanzen.md)
      .get('/finanzen/posteingang-status', auth, finanzenLesen, async (c) => {
        const [eingerichtet, stand, offen] = await Promise.all([
          deps.rechnungsmail.eingerichtet(),
          deps.rechnungsmailStand.status(),
          deps.finanzen.posteingangOffen(),
        ]);
        const dto: PosteingangStatusDto = {
          eingerichtet,
          letzterAbruf: stand.letzterAbruf?.toISOString() ?? null,
          fehler: stand.fehler,
          offen,
        };
        return c.json(dto);
      })
      .post('/finanzen/posteingang/abrufen', auth, finanzenBuchen, async (c) => {
        if (!(await deps.rechnungsmail.eingerichtet()))
          throw new HTTPException(409, {
            message: 'Das Rechnungs-Postfach ist noch nicht eingerichtet.',
          });
        const ergebnis = await deps.rechnungsmailAbrufen(new Date());
        if (ergebnis.laeuftSchon)
          throw new HTTPException(409, { message: 'Der Abruf läuft gerade schon.' });
        if (ergebnis.fehler)
          throw new HTTPException(502, { message: 'Der Abruf ist fehlgeschlagen.' });
        const dto: PosteingangAbrufDto = {
          neu: ergebnis.neu,
          doppelt: ergebnis.doppelt,
          fehler: null,
        };
        return c.json(dto);
      })
      .get(
        '/finanzen/posteingang',
        auth,
        finanzenLesen,
        zValidator('query', posteingangAbfrageSchema),
        async (c) => {
          const [liste, mitglied] = await Promise.all([
            deps.finanzen.posteingang(c.req.valid('query').ansicht),
            finanzenMitglieder(),
          ]);
          const dto: PosteingangDto = {
            eintraege: liste.map((e) => posteingangZeile(e, mitglied)),
          };
          return c.json(dto);
        },
      )
      .get('/finanzen/posteingang/:id', auth, finanzenLesen, async (c) => {
        const [e, mitglied] = await Promise.all([
          deps.finanzen.posteingangEintrag(c.req.param('id')),
          finanzenMitglieder(),
        ]);
        const eintrag = gefunden(e, 'Eintrag nicht gefunden');
        const datei = eintrag.daten.datei;
        const dto: PosteingangDetailDto = {
          ...posteingangZeile(eintrag, mitglied),
          mail: eintrag.mail,
          datei: datei && { ...datei, url: await deps.finanzarchiv.anzeigeUrl(datei.schluessel) },
          mailUrl: eintrag.mailSchluessel
            ? await deps.finanzarchiv.anzeigeUrl(eintrag.mailSchluessel)
            : null,
          eRechnung: eintrag.eRechnung,
          eRechnungPruefung: eintrag.eRechnungPruefung,
          entscheidungen: eintrag.entscheidungen.map((x) => ({
            id: x.id,
            entscheidung: x.entscheidung,
            grund: x.grund,
            von: mitglied(x.von),
            am: x.am,
          })),
          geschwister: eintrag.geschwister,
        };
        return c.json(dto);
      })
      .post('/finanzen/posteingang/:id/uebernehmen', auth, finanzenBuchen, async (c) => {
        const id = c.req.param('id');
        posteingangErgebnis(
          await deps.finanzen.posteingangUebernehmen(id, c.get('user').sub, new Date()),
          'Der Eingang wurde schon bearbeitet.',
        );
        return c.json({ id });
      })
      .post(
        '/finanzen/posteingang/:id/verwerfen',
        auth,
        finanzenBuchen,
        zValidator('json', posteingangGrundSchema),
        async (c) => {
          posteingangErgebnis(
            await deps.finanzen.posteingangVerwerfen(
              c.req.param('id'),
              c.req.valid('json').grund,
              c.get('user').sub,
              new Date(),
            ),
            'Der Eingang wurde schon bearbeitet.',
          );
          return c.json({ ok: true });
        },
      )
      .post(
        '/finanzen/posteingang/:id/wieder-oeffnen',
        auth,
        finanzenBuchen,
        zValidator('json', posteingangGrundSchema),
        async (c) => {
          posteingangErgebnis(
            await deps.finanzen.posteingangWiederOeffnen(
              c.req.param('id'),
              c.req.valid('json').grund,
              c.get('user').sub,
              new Date(),
            ),
            'Nur verworfene Eingänge kannst du wieder öffnen.',
          );
          return c.json({ ok: true });
        },
      )
      // ----- Einreichungen of members (own ones only)
      .post(
        '/finanzen/einreichungen/upload',
        auth,
        belegeEinreichen,
        zValidator('json', belegDateiUploadSchema),
        async (c) => {
          const upload = await deps.finanzarchiv.uploadVorbereiten(c.req.valid('json'));
          const dto: BelegUploadDto = { ...upload, schonGebucht: null };
          return c.json(dto);
        },
      )
      .post(
        '/finanzen/einreichungen',
        auth,
        belegeEinreichen,
        zValidator('json', belegEinreichenSchema),
        async (c) => {
          const sub = c.get('user').sub;
          const eingabe = c.req.valid('json');
          // A retry (bad connection) with the same key answers with the first submission, no second push.
          const schon = await deps.finanzen.einreichungZuSchluessel(
            sub,
            eingabe.idempotenzSchluessel,
          );
          if (schon) return c.json({ id: schon }, 200);
          if (eingabe.rechnungsstellerId) {
            const steller = await deps.finanzen.rechnungssteller(false);
            if (!steller.some((r) => r.id === eingabe.rechnungsstellerId))
              throw new HTTPException(400, { message: 'Den Rechnungssteller gibt es nicht.' });
          }
          // The rate of every item must be valid on the Belegdatum.
          const zeitraeume = await deps.finanzen.steuersatzZeitraeume();
          if (
            eingabe.posten.some(
              (p) => !steuersatzGueltigAm(zeitraeume, p.steuersatz, eingabe.belegdatum),
            )
          )
            throw new HTTPException(400, {
              message: 'Ein Steuersatz gilt am Belegdatum nicht.',
            });
          const daten = belegEntwurfDatenSchema.parse({
            rechnungsstellerId: eingabe.rechnungsstellerId,
            rechnungsstellerName: eingabe.rechnungsstellerName,
            belegdatum: eingabe.belegdatum,
            posten: eingabe.posten,
            zahlweg: 'auslage',
            mitgliedId: sub,
            datei: eingabe.datei,
            // The Finanzer:in sees the stated amount as the Belegsumme and can correct it.
            belegsummeCent: eingabe.betragCent,
            eingereichtBetragCent: eingabe.betragCent,
            notiz: eingabe.notiz,
          });
          let angelegt: { id: string; wiederholt?: true };
          try {
            angelegt = await deps.finanzen.einreichungAnlegen(
              daten,
              sub,
              eingabe.idempotenzSchluessel,
              await eRechnungFuerEntwurf(daten),
            );
          } catch (err) {
            return finanzenFehler(err);
          }
          const id = angelegt.id;
          if (angelegt.wiederholt) return c.json({ id }, 200);
          await pushSenden(async () => {
            const absender = anzeigeName((await finanzenMitglieder())(sub));
            return {
              subs: await mitgliederMitRecht(deps, 'finanzen:buchen'),
              ausser: [sub],
              art: 'belege.eingereicht',
              titel: 'Neuer Beleg eingereicht',
              text: `Neuer Beleg von ${absender}: ${formatEuro(eingabe.betragCent)}`,
              url: `/app/finanzen/belege/entwurf/${id}`,
            };
          });
          return c.json({ id }, 201);
        },
      )
      .get('/finanzen/einreichungen', auth, belegeEinreichen, async (c) => {
        const [liste, mitglied] = await Promise.all([
          deps.finanzen.einreichungen(c.get('user').sub),
          finanzenMitglieder(),
        ]);
        const dto: EinreichungDto[] = liste.map((e) => einreichungDto(e, mitglied));
        return c.json(dto);
      })
      // Before `/finanzen/einreichungen/:id`, which would swallow it.
      .get('/finanzen/einreichungen/auslagen', auth, belegeEinreichen, async (c) => {
        const roh = await deps.finanzen.auswertungAuslagen({ mitgliedId: c.get('user').sub });
        const dto: MeineAuslagenDto | null = meineAuslagen(roh, heuteBerlin());
        return c.json(dto);
      })
      .get('/finanzen/einreichungen/auswahl', auth, belegeEinreichen, async (c) => {
        const [steller, konten, waren, artikelVorschlaege, steuersatzZeitraeume] =
          await Promise.all([
            deps.finanzen.rechnungssteller(false),
            deps.finanzen.kontenOhneSalden(false),
            deps.finanzen.belegWaren(),
            deps.finanzen.artikelVorschlaege(),
            deps.finanzen.steuersatzZeitraeume(),
          ]);
        const dto: EinreichungAuswahlDto = {
          rechnungssteller: steller.map((r) => ({ id: r.id, name: r.name })),
          kategorien: konten
            .filter((k) => k.art === 'aufwand' && !k.archiviert)
            .map((k) => ({ id: k.id, name: k.name })),
          waren,
          artikelVorschlaege,
          steuersatzZeitraeume: steuersatzZeitraeume.map((z) => ({
            id: z.id,
            ab: z.ab,
            regel: z.regel,
            ermaessigt: z.ermaessigt,
          })),
        };
        return c.json(dto);
      })
      .get('/finanzen/einreichungen/:id', auth, belegeEinreichen, async (c) => {
        const e = gefunden(
          await deps.finanzen.einreichung(c.req.param('id'), c.get('user').sub),
          'Einreichung nicht gefunden',
        );
        const konten = new Map(
          (await deps.finanzen.kontenOhneSalden(true)).map((k) => [k.id, k.name]),
        );
        const waren = new Map((await deps.finanzen.belegWaren()).map((w) => [w.id, w]));
        const dto: EinreichungDetailDto = {
          ...einreichungDto(e, await finanzenMitglieder()),
          posten: e.posten.map((p) => {
            const w = p.wareId ? waren.get(p.wareId) : undefined;
            return {
              kategorie: p.kategorieId ? (konten.get(p.kategorieId) ?? null) : null,
              text: p.text,
              betragCent: p.betragCent,
              steuersatz: p.steuersatz,
              ware: w?.name ?? null,
              gebinde: w?.gebinde.find((g) => g.id === p.gebindeId)?.bezeichnung ?? null,
              anzahlMilli: p.anzahlMilli,
            };
          }),
          dateiUrl: e.datei ? await deps.finanzarchiv.anzeigeUrl(e.datei.schluessel) : null,
          dateiName: e.datei?.name ?? null,
          dateiTyp: e.datei?.typ ?? null,
          eRechnung: e.eRechnung,
          eRechnungPruefung: e.eRechnungPruefung,
          zurueckziehbar: e.status === 'eingereicht',
        };
        return c.json(dto);
      })
      .delete('/finanzen/einreichungen/:id', auth, belegeEinreichen, async (c) => {
        const ergebnis = await deps.finanzen.einreichungZurueckziehen(
          c.req.param('id'),
          c.get('user').sub,
        );
        if (ergebnis === 'fehlt')
          throw new HTTPException(404, { message: 'Einreichung nicht gefunden' });
        if (ergebnis === 'nicht_eingereicht')
          throw new HTTPException(409, {
            message: 'Der Beleg ist schon in Bearbeitung und lässt sich nicht mehr zurückziehen.',
          });
        return c.json({ ok: true });
      })
      // Presigned upload of a Beleg file straight into the archive; `schonGebucht` hints at a duplicate.
      .post(
        '/finanzen/beleg-dateien/upload',
        auth,
        finanzenBuchen,
        zValidator('json', belegDateiUploadSchema),
        async (c) => {
          const datei = c.req.valid('json');
          const [upload, schonGebucht] = await Promise.all([
            deps.finanzarchiv.uploadVorbereiten(datei),
            deps.finanzen.dateiGebucht(datei.sha256),
          ]);
          const dto: BelegUploadDto = { ...upload, schonGebucht };
          return c.json(dto);
        },
      )
      // Warengruppe -> Kategorie: the Aufwand Konto suggested for Ware items of the group.
      .get('/finanzen/warengruppen-kategorien', auth, finanzenLesen, async (c) => {
        const dto: WarengruppeKategorieDto[] = await deps.finanzen.warengruppenKategorien();
        return c.json(dto);
      })
      .put(
        '/finanzen/warengruppen/:id/kategorie',
        auth,
        finanzenBuchen,
        zValidator('json', warengruppeKategorieSchema),
        async (c) => {
          gefunden(
            await deps.finanzen
              .warengruppeKategorieSetzen(c.req.param('id'), c.req.valid('json').kategorieId)
              .catch(finanzenFehler),
            'Warengruppe nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      // Waren with Gebinde, deposit, MHD kind and suggested Kategorie for the Ware items of a Beleg.
      .get('/finanzen/beleg-waren', auth, finanzenLesen, async (c) => {
        const dto: BelegWareDto[] = await deps.finanzen.belegWaren();
        return c.json(dto);
      })
      // Artikel names of booked Kategorie items with the Kategorien used for them (most often first).
      .get('/finanzen/artikel-vorschlaege', auth, finanzenLesen, async (c) => {
        const dto: ArtikelKategorieVorschlaege = await deps.finanzen.artikelVorschlaege();
        return c.json(dto);
      })
      // Artikel with their default tax rate, Kategorien, number of booked Posten and latest booking.
      .get('/finanzen/artikel', auth, finanzenLesen, async (c) => {
        const dto: ArtikelDto[] = await deps.finanzen.artikel();
        return c.json(dto);
      })
      .patch(
        '/finanzen/artikel/:id',
        auth,
        finanzenBuchen,
        zValidator('json', artikelAendernSchema),
        async (c) => {
          gefunden(
            await deps.finanzen.artikelSteuersatzArtSetzen(
              c.req.param('id'),
              c.req.valid('json').steuersatzArt,
            ),
            'Artikel nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      // Tax rate periods (regular and reduced rate valid from a date); changing them needs the same
      // right as the Kontenplan.
      .get('/finanzen/steuersatz-zeitraeume', auth, finanzenLesen, async (c) => {
        const dto: SteuersatzZeitraumDto[] = await deps.finanzen.steuersatzZeitraeume();
        return c.json(dto);
      })
      .post(
        '/finanzen/steuersatz-zeitraeume',
        auth,
        finanzenVerwalten,
        zValidator('json', steuersatzZeitraumEingabeSchema),
        async (c) => {
          const id = await deps.finanzen
            .steuersatzZeitraumAnlegen(c.req.valid('json'), c.get('user').sub)
            .catch(finanzenFehler);
          return c.json({ id }, 201);
        },
      )
      .delete('/finanzen/steuersatz-zeitraeume/:id', auth, finanzenVerwalten, async (c) => {
        gefunden(
          await deps.finanzen.steuersatzZeitraumLoeschen(c.req.param('id')).catch(finanzenFehler),
          'Zeitraum nicht gefunden',
        );
        return c.json({ ok: true });
      })
      .get('/finanzen/auslagen', auth, finanzenLesen, async (c) => {
        const [liste, mitglied] = await Promise.all([
          deps.finanzen.auslagen(),
          finanzenMitglieder(),
        ]);
        const dto: AuslagenDto = {
          mitglieder: liste.map((m): AuslageMitgliedDto => ({
            ...m,
            mitglied: mitglied(m.mitgliedId),
          })),
        };
        return c.json(dto);
      })
      .post(
        '/finanzen/erstattungen',
        auth,
        finanzenBuchen,
        zValidator('json', erstattungEingabeSchema),
        async (c) => {
          const eingabe = c.req.valid('json');
          const mitglied = (await finanzenMitglieder())(eingabe.mitgliedId);
          if (!mitglied) throw new HTTPException(400, { message: 'Das Mitglied gibt es nicht.' });
          const name = mitglied.username ?? `${mitglied.vorname} ${mitglied.nachname}`;
          const ergebnis = await deps.finanzen
            .erstatten(eingabe, c.get('user').sub, name)
            .catch(finanzenFehler);
          if (!ergebnis.wiederholt) {
            const eingereicht = await deps.finanzen.eingereichteBelege(eingabe.belegIds);
            const jeMitglied = new Map<string, number>();
            for (const e of eingereicht)
              jeMitglied.set(
                e.eingereichtVon,
                (jeMitglied.get(e.eingereichtVon) ?? 0) + e.summeCent,
              );
            for (const [sub, summe] of jeMitglied)
              await statusPush(
                sub,
                'Deine Auslagen wurden erstattet',
                `Deine Auslagen über ${formatEuro(summe)} wurden erstattet.`,
              );
          }
          return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
        },
      )
      // Festschreibung (GoBD): closed months, one after the other; see docs/finanzen.md.
      .get('/finanzen/festschreibungen', auth, finanzenLesen, async (c) => {
        const [eintraege, frueh, mitglied] = await Promise.all([
          deps.finanzen.festschreibungen(),
          deps.finanzen.fruehesteBuchung(),
          finanzenMitglieder(),
        ]);
        const monate = eintraege.map((f) => f.monat);
        const festBis = festgeschriebenBis(monate);
        const naechsterMonat = naechsterFestschreibbarerMonat({
          letzterFest: [...monate].sort().at(-1) ?? null,
          fruehesteBuchung: frueh,
          heuteBerlin: heuteBerlin(),
        });
        const dto: FestschreibungsUebersichtDto = {
          festgeschriebenBis: festBis,
          ersterOffenerTag: ersterOffenerTag(festBis),
          naechsterMonat,
          hinweise: naechsterMonat
            ? await deps.finanzen.festschreibungHinweise(naechsterMonat)
            : [],
          liste: eintraege.map((f): FestschreibungDto => ({
            id: f.id,
            monat: f.monat,
            bisSeq: f.bisSeq,
            kopfHash: f.kopfHash,
            anzahl: f.anzahl,
            exportSchluessel: f.exportSchluessel,
            festgeschriebenVon: mitglied(f.festgeschriebenVon),
            festgeschriebenAm: f.festgeschriebenAm.toISOString(),
          })),
        };
        return c.json(dto);
      })
      .post(
        '/finanzen/festschreibungen',
        auth,
        finanzenVerwalten,
        zValidator('json', festschreibungEingabeSchema),
        async (c) => {
          const { monat } = c.req.valid('json');
          const sub = c.get('user').sub;
          const konflikt = (message: string) => new HTTPException(409, { message });
          const eintraege = await deps.finanzen.festschreibungen();
          const schon = eintraege.find((f) => f.monat === monat);
          if (schon) {
            const ergebnis: FestschreibungErgebnisDto = {
              id: schon.id,
              monat: schon.monat,
              bisSeq: schon.bisSeq,
              kopfHash: schon.kopfHash,
              anzahl: schon.anzahl,
              wiederholt: true,
            };
            return c.json(ergebnis, 200);
          }
          const naechster = naechsterFestschreibbarerMonat({
            letzterFest:
              eintraege
                .map((f) => f.monat)
                .sort()
                .at(-1) ?? null,
            fruehesteBuchung: await deps.finanzen.fruehesteBuchung(),
            heuteBerlin: heuteBerlin(),
          });
          if (naechster !== monat)
            throw konflikt(
              naechster
                ? `Als Nächstes ist ${monatAnzeigen(naechster)} dran.`
                : 'Es kann kein Monat festgeschrieben werden.',
            );
          const daten = await deps.finanzen.kettenDaten();
          const kette = await pruefeKette(daten.buchungen);
          if (
            kette.fehler.length > 0 ||
            daten.zaehlerWert !== kette.letzteSeq ||
            daten.zaehlerHash !== kette.kopfHash
          )
            throw konflikt('Die Kette hat Fehler, Festschreibung nicht möglich.');
          const imMonat = daten.buchungen.filter((b) => b.datum.slice(0, 7) === monat.slice(0, 7));
          const jetzt = new Date();
          const schluessel = `festschreibung/${monat.slice(0, 7)}-${kette.letzteSeq}`;
          try {
            await deps.finanzarchiv.exportSchreiben(
              `${schluessel}.jsonl`,
              imMonat
                .map(
                  (b) =>
                    kanonischJson({
                      hash: b.hash,
                      prev_hash: b.prevHash,
                      buchung: JSON.parse(kanonisch(b)),
                    }) + '\n',
                )
                .join(''),
            );
            await deps.finanzarchiv.exportSchreiben(
              `${schluessel}.json`,
              JSON.stringify({
                monat,
                bis_seq: kette.letzteSeq,
                kopf_hash: kette.kopfHash,
                anzahl: imMonat.length,
                erstellt_am: jetzt.toISOString(),
              }),
            );
          } catch {
            throw new HTTPException(503, {
              message:
                'Das Finanzarchiv ist nicht erreichbar. Bitte versuche es später noch einmal.',
            });
          }
          await deps.finanzen
            .festschreibungAnlegen({
              monat,
              bisSeq: kette.letzteSeq,
              kopfHash: kette.kopfHash,
              anzahl: imMonat.length,
              exportSchluessel: `${schluessel}.jsonl`,
              sub,
              jetzt,
              erwarteterZaehler: daten.zaehlerWert,
            })
            .catch(finanzenFehler);
          await pushSenden(async () => ({
            subs: await mitgliederMitRecht(deps, 'finanzen:pruefen'),
            art: 'finanzen.festgeschrieben',
            titel: `Monat ${monatAnzeigen(monat)} festgeschrieben`,
            text: `Kopf-Hash: ${kette.kopfHash.slice(0, 16)}…, Nr. bis ${kette.letzteSeq}`,
            url: '/app/finanzen/festschreibung',
          }));
          const neu = (await deps.finanzen.festschreibungen()).find((f) => f.monat === monat);
          const ergebnis: FestschreibungErgebnisDto = {
            id: neu?.id ?? '',
            monat,
            bisSeq: kette.letzteSeq,
            kopfHash: kette.kopfHash,
            anzahl: imMonat.length,
          };
          return c.json(ergebnis, 201);
        },
      )
      // Verifies the whole hash chain and compares the counter with the last booking.
      .get('/finanzen/kette', auth, finanzenPruefen, async (c) => {
        const daten = await deps.finanzen.kettenDaten();
        const ergebnis = await pruefeKette(daten.buchungen);
        const zaehlerPasst =
          daten.zaehlerWert === ergebnis.letzteSeq && daten.zaehlerHash === ergebnis.kopfHash;
        const { fehler: archivFehler, ...archivZahlen } = deps.finanzarchiv.eingerichtet
          ? await pruefeArchiv(
              daten.buchungen,
              await archivLaden(deps.finanzarchiv, daten.belegDateien).catch(() => {
                throw new HTTPException(502, {
                  message:
                    'Das Finanzarchiv ist nicht erreichbar. Bitte versuche es später noch einmal.',
                });
              }),
            )
          : {
              fehler: [],
              exporte: 0,
              anker: 0,
              festschreibungen: 0,
              belegdateien: 0,
              nichtExportiert: 0,
            };
        const fehler = [...ergebnis.fehler, ...archivFehler];
        const dto: KettenErgebnisDto = {
          ...ergebnis,
          fehler,
          archiv: { ...archivZahlen, eingerichtet: deps.finanzarchiv.eingerichtet },
          zaehlerWert: daten.zaehlerWert,
          zaehlerHash: daten.zaehlerHash,
          zaehlerPasst,
          ok: zaehlerPasst && fehler.length === 0,
          geprueftAm: new Date().toISOString(),
        };
        return c.json(dto);
      })
      // ZIP with CSV files + index.xml (GDPdU) for the tax office; the file goes to the archive, the
      // client downloads it through a presigned URL (API Gateway limits responses to 6 MB).
      .post(
        '/finanzen/datenexporte',
        auth,
        finanzenPruefenOderVerwalten,
        zValidator('json', datenexportEingabeSchema),
        async (c) => {
          const { von, bis, mitBelegdateien } = c.req.valid('json');
          if (!deps.finanzarchiv.eingerichtet)
            throw new HTTPException(503, {
              message: 'Das Finanzarchiv ist nicht eingerichtet. Ein Export ist nicht möglich.',
            });
          const sub = c.get('user').sub;
          if (mitBelegdateien) {
            // Too large for one request (GBs): a background job builds the ZIP and pushes the result.
            const id = randomUUID();
            try {
              await deps.datenexportStarten({ c4: 'datenexport', id, von, bis, sub });
            } catch (e) {
              console.error('Datenexport konnte nicht gestartet werden', e);
              throw new HTTPException(503, {
                message:
                  'Der Export konnte nicht gestartet werden. Bitte versuche es später noch einmal.',
              });
            }
            const start: DatenexportStartDto = { id, laeuft: true };
            return c.json(start, 202);
          }
          const jetzt = new Date();
          const [daten, mitglied] = await Promise.all([
            deps.finanzen.datenexportDaten(von, bis),
            finanzenMitglieder(),
          ]);
          const ersteller = mitglied(sub);
          const zip = zipSync({
            ...Object.fromEntries(
              DATENEXPORT_TABELLEN.map((t) => [t.datei, strToU8(tabelleAlsCsv(t, daten))]),
            ),
            'index.xml': strToU8(indexXml(DATENEXPORT_TABELLEN, 'C4 Leipzig')),
            [GDPDU_DTD_NAME]: strToU8(GDPDU_DTD),
            'beschreibung.txt': strToU8(
              beschreibungTxt({
                von,
                bis,
                erstelltVon: ersteller ? anzeigeName(ersteller) : sub,
                erstelltAm: jetzt.toISOString(),
              }),
            ),
          });
          const sha256 = createHash('sha256').update(zip).digest('hex');
          const stempel = jetzt.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
          const schluessel = `datenexport/${stempel}-${von}-${bis}.zip`;
          let url: string;
          try {
            await deps.finanzarchiv.exportSchreiben(schluessel, zip);
            url = await deps.finanzarchiv.anzeigeUrl(schluessel);
          } catch {
            throw new HTTPException(503, {
              message:
                'Das Finanzarchiv ist nicht erreichbar. Bitte versuche es später noch einmal.',
            });
          }
          const id = await deps.finanzen.datenexportEintragen({
            von,
            bis,
            schluessel,
            sha256,
            erstelltVon: sub,
            erstelltAm: jetzt,
            mitBelegdateien: false,
          });
          const ergebnis: DatenexportErgebnisDto = { id, url };
          return c.json(ergebnis, 201);
        },
      )
      .get('/finanzen/datenexporte', auth, finanzenPruefenOderVerwalten, async (c) => {
        if (!deps.finanzarchiv.eingerichtet) return c.json([] as DatenexportDto[]);
        const [eintraege, mitglied] = await Promise.all([
          deps.finanzen.datenexporte(),
          finanzenMitglieder(),
        ]);
        const liste: DatenexportDto[] = await Promise.all(
          eintraege.map(async (e) => ({
            id: e.id,
            von: e.von,
            bis: e.bis,
            schluessel: e.schluessel,
            sha256: e.sha256,
            erstelltVon: mitglied(e.erstelltVon),
            erstelltAm: e.erstelltAm.toISOString(),
            mitBelegdateien: e.mitBelegdateien,
            url: await deps.finanzarchiv.anzeigeUrl(e.schluessel),
          })),
        );
        return c.json(liste);
      })
  );
  // ----- Umfragen;
};
