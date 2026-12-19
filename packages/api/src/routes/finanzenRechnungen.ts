import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { zValidator } from '@hono/zod-validator';
import {
  RECHNUNGEN_MAX,
  adresseZerlegen,
  rechnungDateiSchema,
  rechnungDateiSchluessel,
  rechnungDateiUploadSchema,
  rechnungXmlSchluessel,
  rechnungEinstellungenEingabeSchema,
  rechnungEntwurfSchema,
  rechnungStellenSchema,
  rechnungStornoSchema,
  rechnungVersandFuellen,
  rechnungVersandManuellSchema,
  rechnungVersandSchema,
  formatEuro,
  datumAnzeigen,
  rechnungZahlungSchema,
  rechnungenAbfrageSchema,
  rechnungsempfaengerAendernSchema,
  rechnungsempfaengerEingabeSchema,
  type RechnungDetailDto,
  type RechnungEinstellungenDto,
  type RechnungEmpfaengerAnzeigeDto,
  type RechnungEntwurfDaten,
  type RechnungEntwurfDto,
  type RechnungUploadDto,
  type RechnungVersandVorbelegungDto,
  type RechnungenSeiteDto,
  type RechnungsempfaengerDto,
} from '@c4/shared';
import { rechnungZugferdPruefen } from '../eRechnung/rechnungZugferd';
import { BuchungUngueltig, FestschreibungKonflikt, StornoKonflikt } from '../finanzen';
import {
  BelegWarnungenOffen,
  RechnungKonflikt,
  type RechnungEmpfaengerErgebnis,
} from '../finanzenRechnungen';
import { archivBytesLesen } from '../finanzarchivBytes';
import { versandZiel } from '../rechnungsversandZiel';
import { type AuthEnv } from '../auth';
import type { RoutenKontext } from './kontext';
import { finanzenMitgliederLaden } from './finanzenMitglieder';

export const finanzenRechnungenRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, finanzenLesen, finanzenBuchen, finanzenVerwalten, gefunden } = ctx;

  const rechnungFehler = (err: unknown): never => {
    if (err instanceof BuchungUngueltig) throw new HTTPException(400, { message: err.message });
    if (err instanceof RechnungKonflikt) throw new HTTPException(409, { message: err.message });
    if (err instanceof StornoKonflikt) throw new HTTPException(409, { message: err.message });
    if (err instanceof FestschreibungKonflikt)
      throw new HTTPException(409, { message: err.message });
    throw err;
  };

  const archivPruefen = () => {
    if (!deps.finanzarchiv.eingerichtet)
      throw new HTTPException(503, { message: 'Das Finanzarchiv ist nicht eingerichtet.' });
  };

  /** Name and address of a member as printed on a Rechnung, or why they cannot be used. */
  const mitgliedEmpfaenger = async (sub: string): Promise<RechnungEmpfaengerErgebnis> => {
    const [row, mitglied] = await Promise.all([
      deps.mitglieder.holen(sub),
      finanzenMitgliederLaden(deps),
    ]);
    if (!row) return { fehler: 'Das Mitglied gibt es nicht.' };
    const adresse = row.adresse?.trim();
    const name = `${row.vorname} ${row.nachname}`;
    if (!adresse)
      return {
        fehler: `Für ${mitglied(sub)?.username ?? name} ist im Profil keine Adresse hinterlegt.`,
      };
    const teile = adresseZerlegen(adresse);
    return {
      mitgliedSub: sub,
      empfaengerId: null,
      name,
      anschrift: adresse,
      strasse: teile.strasse,
      plz: teile.plz,
      ort: teile.ort,
      land: teile.land,
      ustId: null,
      kaeuferreferenz: null,
    };
  };

  /** `Rechnung-001-2027` / `Stornorechnung-001-2027`, as in the web (`rechnungDateiname`). */
  const rechnungDateiname = (r: { istStorno: boolean; nummer: string }) =>
    `${r.istStorno ? 'Stornorechnung' : 'Rechnung'}-${r.nummer}`;

  /** The e-mail of the recipient of an issued Rechnung (external recipient or member), if known. */
  const empfaengerEmail = async (r: {
    empfaengerId: string | null;
    mitgliedSub: string | null;
  }): Promise<string | null> => {
    if (r.mitgliedSub)
      return (await deps.userAdmin.konten()).get(r.mitgliedSub)?.email?.trim() || null;
    if (r.empfaengerId) {
      const extern = (await deps.finanzen.rechnungsempfaenger(true)).find(
        (x) => x.id === r.empfaengerId,
      );
      return extern?.email?.trim() || null;
    }
    return null;
  };

  /** An issued Rechnung with a registered PDF, ready to be sent; 404/409 otherwise. */
  const versandRechnung = async (id: string) => {
    const r = gefunden(await deps.finanzen.rechnung(id), 'Rechnung nicht gefunden');
    if (!r.datei) throw new HTTPException(409, { message: 'Die Rechnung hat noch kein PDF.' });
    return { ...r, datei: r.datei };
  };

  const empfaengerAnzeige = async (
    daten: RechnungEntwurfDaten,
  ): Promise<RechnungEmpfaengerAnzeigeDto | null> => {
    const e = daten.empfaenger;
    if (!e) return null;
    if (e.typ === 'mitglied') {
      const [row, mitglied] = await Promise.all([
        deps.mitglieder.holen(e.sub),
        finanzenMitgliederLaden(deps),
      ]);
      const adresse = row?.adresse?.trim() || null;
      return {
        typ: 'mitglied',
        name: row ? `${row.vorname} ${row.nachname}` : 'Unbekannt',
        anschrift: adresse,
        mitglied: mitglied(e.sub),
        adresseFehlt: adresse === null,
      };
    }
    const extern = (await deps.finanzen.rechnungsempfaenger(true)).find((x) => x.id === e.id);
    return {
      typ: 'extern',
      name: extern?.name ?? 'Unbekannt',
      anschrift: extern?.anschrift ?? null,
      mitglied: null,
      adresseFehlt: false,
    };
  };

  return (
    new Hono<AuthEnv>()
      // ----- Einstellungen (club data on the invoices)
      .get('/finanzen/rechnung-einstellungen', auth, finanzenLesen, async (c) => {
        const [e, mitglied, vorstand, zeilen, konten] = await Promise.all([
          deps.finanzen.rechnungEinstellungen(),
          finanzenMitgliederLaden(deps),
          deps.posten.vorstandAm(),
          deps.mitglieder.alle(),
          deps.userAdmin.konten(),
        ]);
        const dto: RechnungEinstellungenDto | null = e
          ? {
              ...e,
              erstelltVon: mitglied(e.erstelltVon),
              vorstand: vorstand.flatMap((v) => {
                const m = mitglied(v.sub);
                return m ? [{ postenId: v.postenId, postenName: v.postenName, mitglied: m }] : [];
              }),
              buchhaltung: vorstand.flatMap((v) => {
                const m = v.postenId === 'buchhaltung' ? mitglied(v.sub) : null;
                if (!m) return [];
                const telefon = zeilen.find((z) => z.sub === v.sub)?.telefon?.trim() || null;
                return [
                  {
                    postenName: v.postenName,
                    mitglied: m,
                    name: `${m.vorname} ${m.nachname}`.trim() || (m.username ?? ''),
                    telefon,
                    email: konten.get(v.sub)?.email ?? null,
                  },
                ];
              }),
            }
          : null;
        return c.json(dto);
      })
      .post(
        '/finanzen/rechnung-einstellungen',
        auth,
        finanzenVerwalten,
        zValidator('json', rechnungEinstellungenEingabeSchema),
        async (c) => {
          const eingabe = c.req.valid('json');
          if (eingabe.erloesKontoWaren) {
            const konto = (await deps.finanzen.kontenOhneSalden(false)).find(
              (k) => k.id === eingabe.erloesKontoWaren,
            );
            if (!konto || konto.art !== 'erloes')
              throw new HTTPException(400, {
                message: 'Die Erlös-Kategorie für Waren gibt es nicht.',
              });
          }
          const id = await deps.finanzen.rechnungEinstellungenSpeichern(eingabe, c.get('user').sub);
          return c.json({ id }, 201);
        },
      )
      // ----- External recipients
      .get('/finanzen/rechnungsempfaenger', auth, finanzenLesen, async (c) => {
        const dto: RechnungsempfaengerDto[] = await deps.finanzen.rechnungsempfaenger(
          c.req.query('archiviert') === '1',
        );
        return c.json(dto);
      })
      .post(
        '/finanzen/rechnungsempfaenger',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungsempfaengerEingabeSchema),
        async (c) => {
          const id = await deps.finanzen
            .rechnungsempfaengerAnlegen(c.req.valid('json'))
            .catch(rechnungFehler);
          return c.json({ id }, 201);
        },
      )
      .put(
        '/finanzen/rechnungsempfaenger/:id',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungsempfaengerAendernSchema),
        async (c) => {
          gefunden(
            await deps.finanzen
              .rechnungsempfaengerAendern(c.req.param('id'), c.req.valid('json'))
              .catch(rechnungFehler),
            'Empfänger nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      // ----- Drafts
      .post(
        '/finanzen/rechnung-entwuerfe',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungEntwurfSchema),
        async (c) => {
          const id = await deps.finanzen.rechnungEntwurfAnlegen(
            c.req.valid('json').daten,
            c.get('user').sub,
          );
          return c.json({ id }, 201);
        },
      )
      .get('/finanzen/rechnung-entwuerfe/:id', auth, finanzenLesen, async (c) => {
        const id = c.req.param('id');
        const [e, warnungen, mitglied] = await Promise.all([
          deps.finanzen.rechnungEntwurf(id),
          deps.finanzen.rechnungEntwurfWarnungen(id),
          finanzenMitgliederLaden(deps),
        ]);
        const entwurf = gefunden(e, 'Entwurf nicht gefunden');
        const dto: RechnungEntwurfDto = {
          id: entwurf.id,
          daten: entwurf.daten,
          empfaenger: await empfaengerAnzeige(entwurf.daten),
          warnungen: warnungen ?? [],
          erstelltVon: mitglied(entwurf.erstelltVon),
          erstelltAm: entwurf.erstelltAm,
          geaendertAm: entwurf.geaendertAm,
        };
        return c.json(dto);
      })
      .put(
        '/finanzen/rechnung-entwuerfe/:id',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungEntwurfSchema),
        async (c) => {
          gefunden(
            await deps.finanzen.rechnungEntwurfSpeichern(
              c.req.param('id'),
              c.req.valid('json').daten,
            ),
            'Entwurf nicht gefunden',
          );
          return c.json({ ok: true });
        },
      )
      .delete('/finanzen/rechnung-entwuerfe/:id', auth, finanzenBuchen, async (c) => {
        const id = c.req.param('id');
        gefunden(await deps.finanzen.rechnungEntwurfLoeschen(id), 'Entwurf nicht gefunden');
        // A Kontingent Vermerk of this draft no longer counts.
        await deps.kontingente.rechnungsentwurfVerworfen(id, c.get('user').sub);
        return c.json({ ok: true });
      })
      .post(
        '/finanzen/rechnung-entwuerfe/:id/stellen',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungStellenSchema),
        async (c) => {
          const id = c.req.param('id');
          const entwurf = await deps.finanzen.rechnungEntwurf(id);
          const empfaenger = entwurf?.daten.empfaenger;
          const mitglied =
            empfaenger?.typ === 'mitglied' ? await mitgliedEmpfaenger(empfaenger.sub) : null;
          try {
            const ergebnis = gefunden(
              await deps.finanzen.rechnungStellen(
                id,
                c.req.valid('json'),
                c.get('user').sub,
                mitglied,
              ),
              'Entwurf nicht gefunden',
            );
            return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
          } catch (err) {
            if (err instanceof BelegWarnungenOffen)
              return c.json({ error: err.message, warnungen: err.warnungen }, 409);
            return rechnungFehler(err);
          }
        },
      )
      // ----- Issued Rechnungen
      .get(
        '/finanzen/rechnungen',
        auth,
        finanzenLesen,
        zValidator('query', rechnungenAbfrageSchema),
        async (c) => {
          const [liste, mitglied] = await Promise.all([
            deps.finanzen.rechnungen({ ...c.req.valid('query'), limit: RECHNUNGEN_MAX }),
            finanzenMitgliederLaden(deps),
          ]);
          const dto: RechnungenSeiteDto = {
            rechnungen: liste.eintraege.map(({ mitgliedSub, ...rest }) => ({
              ...rest,
              mitglied: mitgliedSub ? mitglied(mitgliedSub) : null,
            })),
            gekappt: liste.gekappt,
            offeneSummeCent: liste.offeneSummeCent,
            ueberfaelligAnzahl: liste.ueberfaelligAnzahl,
          };
          return c.json(dto);
        },
      )
      .get('/finanzen/rechnungen/:id', auth, finanzenLesen, async (c) => {
        const [r, mitglied] = await Promise.all([
          deps.finanzen.rechnung(c.req.param('id')),
          finanzenMitgliederLaden(deps),
        ]);
        const { mitgliedSub, erstelltVon, datei, versand, ...rechnung } = gefunden(
          r,
          'Rechnung nicht gefunden',
        );
        // `Rechnung-001-2027` / `Stornorechnung-001-2027`, as in the web (`rechnungDateiname`).
        const dateiname = rechnungDateiname(rechnung);
        const dto: RechnungDetailDto = {
          ...rechnung,
          versand: versand.map((v) => ({ ...v, gesendetVon: mitglied(v.gesendetVon) })),
          mitglied: mitgliedSub ? mitglied(mitgliedSub) : null,
          erstelltVon: mitglied(erstelltVon),
          datei: datei && {
            sha256: datei.sha256,
            groesse: datei.groesse,
            url: await deps.finanzarchiv.anzeigeUrl(
              rechnungDateiSchluessel(datei.sha256),
              `${dateiname}.pdf`,
              'inline',
            ),
            downloadUrl: await deps.finanzarchiv.anzeigeUrl(
              rechnungDateiSchluessel(datei.sha256),
              `${dateiname}.pdf`,
            ),
            xml: datei.xmlSha256
              ? {
                  sha256: datei.xmlSha256,
                  url: await deps.finanzarchiv.anzeigeUrl(
                    rechnungXmlSchluessel(datei.xmlSha256),
                    `${dateiname}.xml`,
                  ),
                }
              : null,
          },
        };
        return c.json(dto);
      })
      .post(
        '/finanzen/rechnungen/:id/zahlung',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungZahlungSchema),
        async (c) => {
          try {
            const ergebnis = gefunden(
              await deps.finanzen.rechnungZahlen(
                c.req.param('id'),
                c.req.valid('json'),
                c.get('user').sub,
              ),
              'Rechnung nicht gefunden',
            );
            return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
          } catch (err) {
            if (err instanceof BelegWarnungenOffen)
              return c.json({ error: err.message, warnungen: err.warnungen }, 409);
            return rechnungFehler(err);
          }
        },
      )
      .post(
        '/finanzen/rechnungen/:id/storno',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungStornoSchema),
        async (c) => {
          const ergebnis = gefunden(
            await deps.finanzen
              .rechnungStornieren(c.req.param('id'), c.req.valid('json'), c.get('user').sub)
              .catch(rechnungFehler),
            'Rechnung nicht gefunden',
          );
          return c.json(ergebnis, ergebnis.wiederholt ? 200 : 201);
        },
      )
      .post('/finanzen/rechnungen/:id/kopieren', auth, finanzenBuchen, async (c) => {
        const id = gefunden(
          await deps.finanzen
            .rechnungKopieren(c.req.param('id'), c.get('user').sub)
            .catch(rechnungFehler),
          'Rechnung nicht gefunden',
        );
        return c.json({ id }, 201);
      })
      // ----- PDF in the archive: presigned upload, then register the file at the Rechnung
      .post(
        '/finanzen/rechnung-dateien/upload',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungDateiUploadSchema),
        async (c) => {
          const { rechnungId, sha256, groesse } = c.req.valid('json');
          archivPruefen();
          gefunden(await deps.finanzen.rechnung(rechnungId), 'Rechnung nicht gefunden');
          const upload = await deps.finanzarchiv.uploadVorbereiten({
            sha256,
            groesse,
            typ: 'application/pdf',
            schluessel: rechnungDateiSchluessel(sha256),
          });
          const dto: RechnungUploadDto = upload;
          return c.json(dto);
        },
      )
      .post(
        '/finanzen/rechnungen/:id/datei',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungDateiSchema),
        async (c) => {
          archivPruefen();
          const id = c.req.param('id');
          const { sha256, groesse } = c.req.valid('json');
          const rechnung = gefunden(await deps.finanzen.rechnung(id), 'Rechnung nicht gefunden');
          if (rechnung.datei)
            throw new HTTPException(409, { message: 'Die Rechnung hat schon ein PDF.' });
          const pruefung = await rechnungZugferdPruefen(deps.finanzarchiv, sha256, rechnung);
          if (!pruefung.ok) throw new HTTPException(pruefung.status, { message: pruefung.meldung });
          await deps.finanzarchiv.dateiSchreiben(
            rechnungXmlSchluessel(pruefung.xmlSha256),
            pruefung.xml,
            'text/xml; charset=utf-8',
          );
          const ergebnis = await deps.finanzen.rechnungDateiRegistrieren(id, {
            sha256,
            groesse,
            xmlSha256: pruefung.xmlSha256,
          });
          if (ergebnis === 'fehlt')
            throw new HTTPException(404, { message: 'Rechnung nicht gefunden' });
          if (ergebnis === 'vorhanden')
            throw new HTTPException(409, { message: 'Die Rechnung hat schon ein PDF.' });
          return c.json({ ok: true }, 201);
        },
      )
      // ----- Versand (mail dispatch log, see docs/finanzen.md)
      .get('/finanzen/rechnungen/:id/versand', auth, finanzenBuchen, async (c) => {
        const r = await versandRechnung(c.req.param('id'));
        const [adresse, einstellungen, email] = await Promise.all([
          deps.rechnungsmail.absenderAdresse(),
          deps.finanzen.rechnungEinstellungen(),
          empfaengerEmail(r),
        ]);
        const { betreff, text } = rechnungVersandFuellen(einstellungen ?? {}, {
          nummer: r.nummer,
          datum: datumAnzeigen(r.rechnungsdatum),
          faellig: datumAnzeigen(r.faelligAm),
          betrag: formatEuro(r.bruttoCent),
          empfaenger: r.empfaengerName,
          verein: r.verein.vereinsname,
        });
        const dto: RechnungVersandVorbelegungDto = {
          eingerichtet: adresse !== null,
          absender: adresse
            ? { adresse, name: einstellungen?.vereinsname ?? r.verein.vereinsname }
            : null,
          an: email ? [email] : [],
          emailFehlt: email === null,
          betreff,
          text,
          anhangName: `${rechnungDateiname(r)}.pdf`,
          umleitungAn:
            adresse && versandZiel(deps.umgebung, adresse, [], []).umgeleitetAn ? adresse : null,
        };
        return c.json(dto);
      })
      .post(
        '/finanzen/rechnungen/:id/versand',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungVersandSchema),
        async (c) => {
          archivPruefen();
          const eingabe = c.req.valid('json');
          const r = await versandRechnung(c.req.param('id'));
          const adresse = await deps.rechnungsmail.absenderAdresse();
          if (!adresse)
            throw new HTTPException(409, { message: 'Die Rechnungs-Mail ist nicht eingerichtet.' });
          const einstellungen = await deps.finanzen.rechnungEinstellungen();
          const vereinsname = einstellungen?.vereinsname ?? r.verein.vereinsname;
          const antwort = einstellungen?.rechnungEmail ?? r.verein.rechnungEmail;
          const ziel = versandZiel(deps.umgebung, adresse, eingabe.an, eingabe.cc);
          const anhangName = `${rechnungDateiname(r)}.pdf`;
          let pdf: Buffer;
          try {
            pdf = await archivBytesLesen(
              deps.finanzarchiv,
              rechnungDateiSchluessel(r.datei.sha256),
            );
          } catch (err) {
            console.error('Rechnungsversand: PDF konnte nicht gelesen werden', err);
            throw new HTTPException(502, {
              message: 'Das PDF der Rechnung konnte nicht gelesen werden.',
            });
          }
          const protokoll = {
            rechnungId: r.id,
            art: 'mail' as const,
            an: eingabe.an,
            cc: eingabe.cc,
            betreff: eingabe.betreff,
            text: eingabe.text,
            umgeleitetAn: ziel.umgeleitetAn,
            anhangName,
            anhangSha256: r.datei.sha256,
            gesendetVon: c.get('user').sub,
          };
          try {
            const { messageId } = await deps.rechnungsmail.senden({
              rechnungId: r.id,
              an: ziel.an,
              cc: ziel.cc,
              betreff: eingabe.betreff,
              text: eingabe.text,
              anhang: { name: anhangName, inhalt: pdf },
              absenderNameStandard: vereinsname,
              ...(antwort &&
                antwort.toLowerCase() !== adresse.toLowerCase() && { replyTo: antwort }),
              ...(ziel.umgeleitetAn && { umgeleitetAn: ziel.umgeleitetAn }),
            });
            const id = await deps.finanzen.versandProtokollieren({
              ...protokoll,
              messageId,
              fehler: null,
            });
            return c.json({ id, messageId, umgeleitet: ziel.umgeleitetAn !== null }, 201);
          } catch (err) {
            const meldung =
              err instanceof Error ? err.message : 'Die Mail konnte nicht gesendet werden.';
            console.error('Rechnungsversand fehlgeschlagen', err);
            await deps.finanzen
              .versandProtokollieren({
                ...protokoll,
                messageId: null,
                fehler: meldung.slice(0, 500),
              })
              .catch((e: unknown) =>
                console.error('Rechnungsversand: Protokoll fehlgeschlagen', e),
              );
            throw new HTTPException(502, { message: meldung });
          }
        },
      )
      .post(
        '/finanzen/rechnungen/:id/versand/manuell',
        auth,
        finanzenBuchen,
        zValidator('json', rechnungVersandManuellSchema),
        async (c) => {
          const r = await versandRechnung(c.req.param('id'));
          const id = await deps.finanzen.versandProtokollieren({
            rechnungId: r.id,
            art: 'manuell',
            an: [],
            cc: [],
            betreff: '',
            text: c.req.valid('json').notiz ?? '',
            umgeleitetAn: null,
            anhangName: null,
            anhangSha256: null,
            messageId: null,
            fehler: null,
            gesendetVon: c.get('user').sub,
          });
          return c.json({ id }, 201);
        },
      )
  );
};
