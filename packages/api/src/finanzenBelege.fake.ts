import { randomUUID } from 'node:crypto';
import {
  positionsSchluessel,
  type PositionsZuordnung,
  artikelListeBilden,
  artikelNameNorm,
  artikelVorschlaegeBilden,
  belegBerechnen,
  belegBuchungstext,
  belegBuchungVerschoben,
  einreichungStatus,
  belegEntwurfDatenSchema,
  belegNummer,
  gebindeBezeichnung,
  pfandGesamtCent,
  letzterPreisJeGebinde,
  warenGebindeKey,
  warengruppeKategorie,
  PFAND_KONTO_ID,
  offeneAuslagen,
  saldoWarnungen,
  type AuslageBelegEintrag,
  type BelegDetailEintrag,
  type BelegEntwurfDaten,
  type BelegDatei,
  type BelegEntwurfEintrag,
  type BelegKorrektur,
  type BelegListeEintrag,
  type BelegPostenDto,
  type BelegPrivat,
  type ERechnung,
  type ERechnungPruefung,
  type BelegMail,
  type EntwurfStatus,
  type PosteingangEntscheidung,
  type PosteingangStatus,
  RECHNUNGSMAIL_SYSTEM_SUB,
  type Gebinde,
  type BelegStatus,
  type BestandKonto,
  type KettenBuchung,
  type KontoDto,
  type Zahlweg,
  postenBetrag,
  datumAnzeigen,
  einzelpreisAusGesamt,
  steuersatzArtVon,
  steuersatzZeitraumAm,
  zeitraumEnde,
  STEUERSATZ_ZEITRAEUME_SEED,
  type SteuersatzArt,
  type SteuersatzZeitraum,
} from '@c4/shared';
import {
  BelegWarnungenOffen,
  ENTWURF_LOESCHBAR,
  ENTWURF_SPEICHERBAR,
  entwurfAenderung,
  belegTeilung,
  belegWarnungenBilden,
  datumBerlin,
  einreichungWarePosten,
  planeBeleg,
  planeErstattung,
  type BelegeStore,
  type PositionsZuordnungEintrag,
  type PosteingangAktion,
  type PosteingangEintrag,
  type EinreichungEintrag,
  type BelegKonto,
} from './finanzenBelege';
import { rechnungsnummerNormalisieren, verkaeuferGleich } from './eRechnung/rechnungssteller';
import { BuchungUngueltig, RechnungsstellerArchiviert, type BuchungsEntwurf } from './finanzen';
import type { AuswertungenStore } from './finanzenAuswertungen';
import { auswertungZeilenVon } from './finanzenAuswertungen.fake';

/** Minimal Waren/Lager state for the Belege fake (Ware items); tests seed it directly. */
export interface FakeLager {
  warengruppen: Map<
    string,
    {
      id: string;
      name: string;
      parentId: string | null;
      archiviert: boolean;
      kategorieId: string | null;
    }
  >;
  waren: Map<
    string,
    {
      id: string;
      name: string;
      warengruppeId: string;
      archiviert: boolean;
      gebindeIds: string[];
      aliase?: string[];
      standardGebindeId?: string | null;
    }
  >;
  gebinde: Map<string, Gebinde & { archiviert: boolean }>;
}

export const createFakeLager = (): FakeLager => ({
  warengruppen: new Map(),
  waren: new Map(),
  gebinde: new Map(),
});

/** What the Belege fake needs from the journal fake. */
export interface BelegeFakeKern {
  konten: Map<string, Omit<KontoDto, 'saldoCent' | 'saldoGesamtCent'>>;
  buchungen: KettenBuchung[];
  pruefKonten(): BelegKonto[];
  alleBestand(): BestandKonto[];
  anhaengen(entwurf: BuchungsEntwurf): Promise<{ id: string; seq: number }>;
  lager: FakeLager;
}

interface FakeBeleg {
  id: string;
  nummer: string;
  rechnungsstellerId: string;
  belegdatum: string;
  modus: 'brutto' | 'netto';
  zahlweg: Zahlweg;
  bezahldatum: string | null;
  mitgliedId: string | null;
  eigenbelegBegruendung: string | null;
  datei: BelegEntwurfDaten['datei'];
  posten: BelegPostenDto[];
  korrekturen: BelegKorrektur[];
  summeCent: number;
  fremdNummer: string | null;
  eRechnung: ERechnung | null;
  eRechnungPruefung: ERechnungPruefung | null;
  privat: BelegPrivat | null;
  buchungId: string;
  buchungSeq: number;
  schluessel: string;
  eingereichtVon: string | null;
  eingereichtAm: string | null;
  eingereichtBetragCent: number | null;
  erstelltVon: string;
  erstelltAm: string;
}

interface FakeErstattung {
  id: string;
  mitgliedId: string;
  datum: string;
  zahlweg: 'bar' | 'bank';
  buchungId: string;
  buchungSeq: number;
  summeCent: number;
  schluessel: string;
  belegIds: string[];
}

/** Map-backed Belege store for tests; mirrors `createBelegeStore`. */
export function createFakeBelegeStore(k: BelegeFakeKern): BelegeStore &
  Pick<AuswertungenStore, 'auswertungAuslagen' | 'auswertungAuslagenVerschiebung'> & {
    /** Seq of the active Erstattung covering the Auslage Beleg booked as `buchungId`, if any. */
    aktiveErstattungSeq(buchungId: string): number | null;
    erstattungBelege(buchungId: string): { id: string; nummer: string }[];
  } {
  const steller = new Map<
    string,
    {
      id: string;
      name: string;
      archiviert: boolean;
      ustId: string | null;
      steuernummer: string | null;
    }
  >();
  const entwuerfe = new Map<string, BelegEntwurfEintrag>();
  /** Idempotency keys of member submissions (draft id -> key). */
  const einreichungsSchluessel = new Map<string, string>();
  /** Mail head and archive key of the drafts that came from a mail. */
  const mailInfo = new Map<
    string,
    { mail: BelegMail; mailSchluessel: string; verworfenAm: string | null }
  >();
  const entscheidungen: {
    id: string;
    entwurfId: string;
    entscheidung: PosteingangEntscheidung;
    grund: string | null;
    von: string;
    am: string;
    dateiSha256: string | null;
    dateiSchluessel: string | null;
    mailSchluessel: string | null;
    absender: string | null;
    betreff: string | null;
    eingang: string | null;
    belegId: string | null;
  }[] = [];
  const belege: FakeBeleg[] = [];
  /** Stored position mappings, key `rechnungsstellerId|art|schluessel`. */
  const zuordnungsListe = new Map<
    string,
    PositionsZuordnungEintrag & { rechnungsstellerId: string }
  >();
  const artikelListe = new Map<
    string,
    { id: string; name: string; steuersatzArt: SteuersatzArt | null }
  >();
  let zeitraeume: SteuersatzZeitraum[] = STEUERSATZ_ZEITRAEUME_SEED.map((z) => ({ ...z }));
  const erstattungen: FakeErstattung[] = [];
  const zaehler = new Map<number, number>();

  /** A Beleg dates into the period (the oldest one also covers earlier dates). */
  const zeitraumHatBelege = (id: string): boolean => {
    const sortiert = [...zeitraeume].sort((a, b) => a.ab.localeCompare(b.ab));
    const z = sortiert.find((x) => x.id === id);
    if (!z) return false;
    const von = sortiert[0]!.id === id ? '' : z.ab;
    const bis = zeitraumEnde(sortiert, z.ab);
    return belege.some((b) => b.belegdatum >= von && (bis === null || b.belegdatum < bis));
  };

  const buchungsdatumVon = (buchungId: string): string | null =>
    k.buchungen.find((x) => x.id === buchungId)?.datum ?? null;
  const verschoben = (b: FakeBeleg): boolean => {
    const buchungsdatum = buchungsdatumVon(b.buchungId);
    return (
      buchungsdatum !== null &&
      belegBuchungVerschoben({
        zahlweg: b.zahlweg,
        belegdatum: b.belegdatum,
        bezahldatum: b.bezahldatum,
        buchungsdatum,
      })
    );
  };
  const storniert = () => new Set(k.buchungen.flatMap((b) => (b.stornoVon ? [b.stornoVon] : [])));
  const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const kontext = (daten: BelegEntwurfDaten, eRechnung: ERechnung | null) => ({
    eRechnung,
    zeitraeume,
    heute: datumBerlin(new Date()),
    konten: k.pruefKonten(),
    bestand: k.alleBestand(),
    rechnungssteller: daten.rechnungsstellerId ? steller.get(daten.rechnungsstellerId) : undefined,
    waren: daten.posten.flatMap((p) => {
      const w = p.art === 'ware' && p.wareId ? k.lager.waren.get(p.wareId) : undefined;
      return w
        ? [
            {
              id: w.id,
              name: w.name,
              archiviert: w.archiviert,
              gebinde: w.gebindeIds.map((id) => ({
                id,
                archiviert: k.lager.gebinde.get(id)?.archiviert ?? false,
              })),
            },
          ]
        : [];
    }),
  });
  const warnungen = (daten: BelegEntwurfDaten, eRechnung: ERechnung | null) => {
    const teilung = belegTeilung(daten, eRechnung);
    const vereinsSumme = daten.posten.length > 0 ? belegBerechnen(teilung.vereins).summe : null;
    const summe = vereinsSumme === null ? null : vereinsSumme + teilung.privatCent;
    const gegenSumme =
      vereinsSumme === null
        ? null
        : vereinsSumme + (daten.zahlweg === 'auslage' ? 0 : teilung.privatCent);
    const plan = planeBeleg(daten, kontext(daten, eRechnung));
    const salden = new Map<string, number>();
    for (const b of k.buchungen)
      for (const z of b.zeilen) salden.set(z.kontoId, (salden.get(z.kontoId) ?? 0) + z.betragCent);
    const storno = storniert();
    const aktiv = belege.filter((b) => !storno.has(b.buchungId));
    return belegWarnungenBilden({
      daten,
      summeCent: summe,
      heute: datumBerlin(new Date()),
      dateiDoppelt: !!daten.datei && aktiv.some((b) => b.datei?.sha256 === daten.datei!.sha256),
      belegDoppelt:
        !!daten.rechnungsstellerId &&
        aktiv.some(
          (b) =>
            b.rechnungsstellerId === daten.rechnungsstellerId &&
            b.belegdatum === daten.belegdatum &&
            b.summeCent === gegenSumme,
        ),
      nummerDoppelt:
        !!daten.rechnungsstellerId &&
        !!daten.fremdNummer &&
        aktiv.some(
          (b) =>
            b.rechnungsstellerId === daten.rechnungsstellerId &&
            b.fremdNummer === daten.fremdNummer,
        ),
      eRechnung,
      saldo: plan.buchung
        ? saldoWarnungen(
            plan.buchung.zeilen,
            [...new Set(plan.buchung.zeilen.map((z) => z.kontoId))].flatMap((id) => {
              const c = k.konten.get(id);
              return c ? [{ id, name: c.name, art: c.art, saldoCent: salden.get(id) ?? 0 }] : [];
            }),
          )
        : [],
    });
  };
  const offen = (mitgliedId?: string) => {
    const eintraege: AuslageBelegEintrag[] = belege
      .filter((b) => b.zahlweg === 'auslage' && (!mitgliedId || b.mitgliedId === mitgliedId))
      .map((b) => ({
        id: b.id,
        mitgliedId: b.mitgliedId,
        zahlweg: b.zahlweg,
        summeCent: b.summeCent,
        buchungId: b.buchungId,
        nummer: b.nummer,
        rechnungssteller: steller.get(b.rechnungsstellerId)?.name ?? '',
        belegdatum: b.belegdatum,
      }));
    return offeneAuslagen(eintraege, erstattungen, storniert());
  };

  const posteingangEintrag = (e: BelegEntwurfEintrag): PosteingangEintrag => {
    const schluessel = mailInfo.get(e.id)?.mailSchluessel ?? null;
    const ids = schluessel ? mailIds(schluessel) : [];
    const modell = e.eRechnung;
    const nummer = modell ? rechnungsnummerNormalisieren(modell.nummer) : '';
    let doppelteNummer: PosteingangEintrag['doppelteNummer'] = null;
    if (modell && nummer) {
      const storno = storniert();
      const beleg = belege.find((b) => {
        if (storno.has(b.buchungId) || rechnungsnummerNormalisieren(b.fremdNummer) !== nummer)
          return false;
        const rs = steller.get(b.rechnungsstellerId);
        return (
          !!rs &&
          verkaeuferGleich(modell.verkaeufer, {
            name: rs.name,
            ustIdNr: rs.ustId,
            steuernummer: rs.steuernummer,
          })
        );
      });
      if (beleg) doppelteNummer = { art: 'beleg', belegId: beleg.id, nummer: beleg.nummer };
      else {
        const anderer = [...entwuerfe.values()].find(
          (o) =>
            o.id !== e.id &&
            mailInfo.has(o.id) &&
            (o.status === 'eingegangen' || o.status === 'entwurf') &&
            !!o.eRechnung &&
            rechnungsnummerNormalisieren(o.eRechnung.nummer) === nummer &&
            verkaeuferGleich(modell.verkaeufer, o.eRechnung.verkaeufer),
        );
        if (anderer) doppelteNummer = { art: 'eingang', id: anderer.id };
      }
    }
    return {
      id: e.id,
      status: e.status,
      daten: structuredClone(e.daten),
      mail: structuredClone(mailInfo.get(e.id)?.mail ?? null),
      mailSchluessel: schluessel,
      eRechnung: e.eRechnung && structuredClone(e.eRechnung),
      eRechnungPruefung: e.eRechnungPruefung && structuredClone(e.eRechnungPruefung),
      erstelltAm: e.erstelltAm,
      verworfenGrund: e.verworfenGrund,
      verworfenAm: mailInfo.get(e.id)?.verworfenAm ?? null,
      anhangNr: ids.indexOf(e.id) + 1 || null,
      anhaengeGesamt: schluessel ? ids.length : null,
      doppelteNummer,
      gebucht: null,
    };
  };

  /** Ids of the entries of one mail (drafts and booked ones), sorted. */
  const mailIds = (mailSchluessel: string): string[] =>
    [
      ...[...mailInfo].filter(([, m]) => m.mailSchluessel === mailSchluessel).map(([id]) => id),
      ...entscheidungen
        .filter((x) => x.entscheidung === 'gebucht' && x.mailSchluessel === mailSchluessel)
        .map((x) => x.entwurfId),
    ].sort();

  const gebuchterEintrag = (
    x: (typeof entscheidungen)[number],
    b: FakeBeleg,
  ): PosteingangEintrag => ({
    id: x.entwurfId,
    status: 'gebucht',
    daten: belegEntwurfDatenSchema.parse({}),
    mail: null,
    mailSchluessel: x.mailSchluessel,
    eRechnung: null,
    eRechnungPruefung: null,
    erstelltAm: x.eingang ?? x.am,
    verworfenGrund: null,
    verworfenAm: null,
    anhangNr: null,
    anhaengeGesamt: null,
    doppelteNummer: null,
    gebucht: {
      belegId: b.id,
      belegNummer: b.nummer,
      am: x.am,
      von: x.von,
      absender: x.absender,
      betreff: x.betreff,
      eingang: x.eingang,
      dateiName: b.datei?.name ?? null,
      lieferant: steller.get(b.rechnungsstellerId)?.name ?? null,
      betragCent: b.summeCent,
      rechnungsdatum: b.belegdatum,
      pruefstufe: b.eRechnungPruefung?.stufe ?? null,
    },
  });

  const wechsel = (
    id: string,
    sub: string,
    jetzt: Date,
    von: EntwurfStatus[],
    nach: EntwurfStatus,
    entscheidung: PosteingangEntscheidung,
    grund: string | null,
  ): PosteingangAktion => {
    const e = entwuerfe.get(id);
    const info = mailInfo.get(id);
    if (!e || !info) return 'fehlt';
    if (!von.includes(e.status)) return 'falscher_status';
    if (entscheidung === 'uebernommen' && !e.daten.datei) return 'ohne_datei';
    const verwerfen = nach === 'verworfen';
    entwuerfe.set(id, {
      ...e,
      status: nach,
      verworfenGrund: verwerfen ? grund : null,
      geaendertAm: jetzt.toISOString(),
    });
    info.verworfenAm = verwerfen ? jetzt.toISOString() : null;
    const { mail } = info;
    entscheidungen.push({
      id: randomUUID(),
      entwurfId: id,
      entscheidung,
      grund,
      von: sub,
      am: jetzt.toISOString(),
      dateiSha256: e.daten.datei?.sha256 ?? null,
      dateiSchluessel: e.daten.datei?.schluessel ?? null,
      mailSchluessel: info.mailSchluessel,
      absender:
        mail.vonName && mail.von ? `${mail.vonName} <${mail.von}>` : (mail.vonName ?? mail.von),
      betreff: mail.betreff,
      eingang: mail.eingang,
      belegId: null,
    });
    return 'ok';
  };

  const store: BelegeStore &
    Pick<AuswertungenStore, 'auswertungAuslagen' | 'auswertungAuslagenVerschiebung'> & {
      aktiveErstattungSeq(buchungId: string): number | null;
      erstattungBelege(buchungId: string): { id: string; nummer: string }[];
    } = {
    aktiveErstattungSeq(buchungId) {
      const b = belege.find((x) => x.buchungId === buchungId);
      if (b?.zahlweg !== 'auslage' || !b.mitgliedId) return null;
      const storno = storniert();
      const e = erstattungen.find((x) => x.belegIds.includes(b.id) && !storno.has(x.buchungId));
      return e ? e.buchungSeq : null;
    },
    async auswertungAuslagen({ von, bis, mitgliedId }) {
      const storno = storniert();
      return belege
        .filter(
          (b) =>
            b.zahlweg === 'auslage' &&
            b.mitgliedId !== null &&
            b.summeCent !== 0 &&
            !storno.has(b.buchungId) &&
            (!mitgliedId || b.mitgliedId === mitgliedId) &&
            (!von || b.belegdatum >= von) &&
            (!bis || b.belegdatum <= bis),
        )
        .map((b) => {
          const e = erstattungen.find((x) => x.belegIds.includes(b.id) && !storno.has(x.buchungId));
          return {
            belegId: b.id,
            nummer: b.nummer,
            mitgliedId: b.mitgliedId!,
            belegdatum: b.belegdatum,
            eingereichtAm: b.eingereichtAm,
            summeCent: b.summeCent,
            erstattung: e ? { id: e.id, datum: e.datum, zahlweg: e.zahlweg } : null,
          };
        });
    },
    async auswertungAuslagenVerschiebung(von, bis) {
      const auslagen = new Map(
        belege
          .filter((b) => b.zahlweg === 'auslage' && b.summeCent !== 0)
          .map((b) => [b.id, b.buchungId]),
      );
      const imJahr = (datum: string) => datum >= von && datum <= bis;
      const ereignisse = erstattungen.flatMap((e) => {
        const belegBuchungIds = e.belegIds.flatMap((id) => auslagen.get(id) ?? []);
        return k.buchungen
          .filter((b) => (b.id === e.buchungId || b.stornoVon === e.buchungId) && imJahr(b.datum))
          .map((b) => ({
            datum: b.datum,
            vorzeichen: b.id === e.buchungId ? (1 as const) : (-1 as const),
            belegBuchungIds,
          }));
      });
      const noetig = new Set(ereignisse.flatMap((e) => e.belegBuchungIds));
      return {
        belegBuchungIds: [...auslagen.values()],
        erstattungen: ereignisse,
        belegZeilen: auswertungZeilenVon(k.buchungen.filter((b) => noetig.has(b.id))),
      };
    },
    /** Belege settled by the Erstattung that created this booking. */
    erstattungBelege(buchungId: string) {
      const ids = erstattungen.find((e) => e.buchungId === buchungId)?.belegIds ?? [];
      return belege
        .filter((b) => ids.includes(b.id))
        .map((b) => ({ id: b.id, nummer: b.nummer }))
        .sort((a, b) => a.nummer.localeCompare(b.nummer));
    },
    async datenexportBelege(von, bis) {
      const belegEingaenge = entscheidungen
        .filter((e) => datumBerlin(new Date(e.am)) >= von && datumBerlin(new Date(e.am)) <= bis)
        .map(({ ...e }) => ({
          ...e,
          belegNummer: belege.find((b) => b.id === e.belegId)?.nummer ?? null,
        }));
      const buchungIds = new Set(
        k.buchungen.filter((b) => b.datum >= von && b.datum <= bis).map((b) => b.id),
      );
      const imZeitraum = belege
        .filter((b) => buchungIds.has(b.buchungId))
        .sort((a, b) => a.nummer.localeCompare(b.nummer));
      return {
        belege: imZeitraum.map((b) => ({
          id: b.id,
          nummer: b.nummer,
          rechnungsstellerId: b.rechnungsstellerId,
          belegdatum: b.belegdatum,
          modus: b.modus,
          zahlweg: b.zahlweg,
          bezahldatum: b.bezahldatum,
          mitgliedId: b.mitgliedId,
          eigenbelegBegruendung: b.eigenbelegBegruendung,
          dateiSha256: b.datei?.sha256 ?? null,
          dateiSchluessel: b.datei?.schluessel ?? null,
          dateiTyp: b.datei?.typ ?? null,
          dateiName: b.datei?.name ?? null,
          summeCent: b.summeCent,
          buchungId: b.buchungId,
          erstelltVon: b.erstelltVon,
          erstelltAm: b.erstelltAm,
          fremdNummer: b.fremdNummer,
          privatCent: b.privat?.privatCent ?? null,
          eRechnungPruefung: b.eRechnungPruefung?.stufe ?? null,
        })),
        belegEingaenge,
        belegposten: imZeitraum.flatMap((b) =>
          b.posten.map((p) => ({
            belegId: b.id,
            pos: p.pos,
            kategorieId: p.kategorieId,
            art: p.art,
            text: p.text,
            anzahlMilli: p.anzahlMilli,
            einzelpreisCent: p.einzelpreisCent,
            steuersatz: p.steuersatz,
            betragCent: p.betragCent,
            gesamtCent: p.gesamtCent,
            pfandCent: p.pfandCent,
            pfandBetragCent: p.pfandBetragCent,
          })),
        ),
        rechnungssteller: [...steller.values()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((r) => ({
            id: r.id,
            name: r.name,
            archiviert: r.archiviert,
            ustId: r.ustId,
            steuernummer: r.steuernummer,
          })),
      };
    },
    async rechnungssteller(mitArchiv) {
      return [...steller.values()]
        .filter((r) => mitArchiv || !r.archiviert)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((r) => ({
          ...r,
          zuordnungAnzahl: [...zuordnungsListe.values()].filter(
            (z) => z.rechnungsstellerId === r.id,
          ).length,
          zuletztAm:
            belege
              .filter((b) => b.rechnungsstellerId === r.id)
              .map((b) => b.erstelltAm)
              .sort()
              .at(-1) ?? null,
        }));
    },
    async rechnungsstellerAnlegen({ name, ustId, steuernummer }) {
      const gleiche = [...steller.values()].filter((r) => gleich(r.name, name));
      if (gleiche.some((r) => !r.archiviert))
        throw new BuchungUngueltig(['Diesen Rechnungssteller gibt es schon.']);
      const archiviert = gleiche[0];
      if (archiviert) throw new RechnungsstellerArchiviert(archiviert.id, archiviert.name);
      const id = randomUUID();
      steller.set(id, { id, name: name.trim(), archiviert: false, ustId, steuernummer });
      return id;
    },
    async zuordnungen(rechnungsstellerId) {
      return [...zuordnungsListe.values()]
        .filter((z) => z.rechnungsstellerId === rechnungsstellerId)
        .map((z) => ({
          id: z.id,
          schluesselArt: z.schluesselArt,
          schluessel: z.schluessel,
          text: z.text,
          ziel: z.ziel,
          gemerktAm: z.gemerktAm,
          gemerktVon: z.gemerktVon,
          belegId: z.belegId,
          belegNummer: z.belegNummer,
        }))
        .sort((a, b) => a.text.localeCompare(b.text, 'de'));
    },
    async zuordnungenFuerVorbelegung(rechnungsstellerId) {
      const ergebnis: PositionsZuordnung[] = [];
      for (const z of zuordnungsListe.values()) {
        if (z.rechnungsstellerId !== rechnungsstellerId) continue;
        const basis = { schluesselArt: z.schluesselArt, schluessel: z.schluessel };
        if (z.ziel.art === 'ware') {
          const ware = k.lager.waren.get(z.ziel.wareId);
          const g = k.lager.gebinde.get(z.ziel.gebindeId);
          if (!ware || ware.archiviert || !g || g.archiviert) continue;
          if (!ware.gebindeIds.includes(g.id)) continue;
          ergebnis.push({
            ...basis,
            ziel: 'ware',
            wareId: ware.id,
            gebindeId: g.id,
            kategorieId: k.lager.warengruppen.get(ware.warengruppeId)?.kategorieId ?? null,
          });
        } else {
          const konto = k.konten.get(z.ziel.kategorieId);
          if (!konto || konto.archiviert || konto.art !== 'aufwand') continue;
          ergebnis.push({
            ...basis,
            ziel: 'kategorie',
            artikel: z.ziel.artikel,
            kategorieId: z.ziel.kategorieId,
          });
        }
      }
      return ergebnis;
    },
    async zuordnungLoeschen(rechnungsstellerId, zuordnungId) {
      const eintrag = [...zuordnungsListe].find(
        ([, z]) => z.id === zuordnungId && z.rechnungsstellerId === rechnungsstellerId,
      );
      if (!eintrag) return false;
      zuordnungsListe.delete(eintrag[0]);
      return true;
    },
    async rechnungsstellerHistorie(id, fremdNummer) {
      const storno = storniert();
      const aktiv = belege
        .filter((b) => b.rechnungsstellerId === id && !storno.has(b.buchungId))
        .sort(
          (a, b) => b.erstelltAm.localeCompare(a.erstelltAm) || b.nummer.localeCompare(a.nummer),
        );
      const dublette = fremdNummer ? aktiv.find((b) => b.fremdNummer === fremdNummer) : undefined;
      return {
        kategorieId: aktiv[0]?.posten.find((p) => p.art === 'kategorie')?.kategorieId ?? null,
        dublette: dublette ? { belegId: dublette.id, nummer: dublette.nummer } : null,
      };
    },
    async rechnungsstellerAendern(id, daten) {
      const r = steller.get(id);
      if (!r) return false;
      if (
        daten.name !== undefined &&
        [...steller.values()].some((x) => x.id !== id && gleich(x.name, daten.name!))
      )
        throw new BuchungUngueltig(['Diesen Rechnungssteller gibt es schon.']);
      if (daten.name !== undefined) r.name = daten.name.trim();
      if (daten.archiviert !== undefined) r.archiviert = daten.archiviert;
      if (daten.ustId !== undefined) r.ustId = daten.ustId;
      if (daten.steuernummer !== undefined) r.steuernummer = daten.steuernummer;
      return true;
    },
    async belege(abfrage) {
      const passt = (
        s: Pick<BelegListeEintrag, 'rechnungsstellerId' | 'belegdatum' | 'zahlweg' | 'mitgliedId'>,
      ) =>
        (!abfrage.rechnungsstellerId || s.rechnungsstellerId === abfrage.rechnungsstellerId) &&
        (!abfrage.zahlweg || s.zahlweg === abfrage.zahlweg) &&
        (!abfrage.mitgliedId || s.mitgliedId === abfrage.mitgliedId) &&
        (!abfrage.von || (s.belegdatum !== null && s.belegdatum >= abfrage.von)) &&
        (!abfrage.bis || (s.belegdatum !== null && s.belegdatum <= abfrage.bis));
      const liste: BelegListeEintrag[] = [];
      if (!abfrage.status || abfrage.status === 'entwurf') {
        for (const e of [...entwuerfe.values()].sort((a, b) =>
          b.geaendertAm.localeCompare(a.geaendertAm),
        )) {
          if (e.status === 'verworfen' || e.status === 'eingegangen') continue;
          const d = e.daten;
          const eintrag: BelegListeEintrag = {
            id: e.id,
            status: 'entwurf',
            nummer: null,
            rechnungsstellerId: d.rechnungsstellerId,
            rechnungssteller: d.rechnungsstellerId
              ? (steller.get(d.rechnungsstellerId)?.name ?? null)
              : null,
            rechnungsstellerName: d.rechnungsstellerName ?? null,
            belegdatum: d.belegdatum,
            summeCent: d.posten.length > 0 ? belegBerechnen(d).summe : null,
            zahlweg: d.zahlweg,
            mitgliedId: d.mitgliedId,
            hatDatei: d.datei !== null,
            erstelltAm: e.erstelltAm,
            entwurfStatus: e.status === 'eingereicht' ? 'eingereicht' : 'entwurf',
            eingereichtVon: e.eingereichtVon,
            eingereichtAm: e.eingereichtAm,
            eingereichtBetragCent: d.eingereichtBetragCent,
            buchungsdatum: null,
            buchungVerschoben: false,
          };
          if (passt(eintrag)) liste.push(eintrag);
        }
      }
      if (abfrage.status !== 'entwurf') {
        const storno = storniert();
        const gebucht = [...belege]
          .sort(
            (a, b) => b.belegdatum.localeCompare(a.belegdatum) || b.nummer.localeCompare(a.nummer),
          )
          .flatMap((b): BelegListeEintrag[] => {
            const status: BelegStatus = storno.has(b.buchungId) ? 'storniert' : 'gebucht';
            const eintrag: BelegListeEintrag = {
              id: b.id,
              status,
              nummer: b.nummer,
              rechnungsstellerId: b.rechnungsstellerId,
              rechnungssteller: steller.get(b.rechnungsstellerId)?.name ?? null,
              rechnungsstellerName: null,
              belegdatum: b.belegdatum,
              summeCent: b.summeCent,
              zahlweg: b.zahlweg,
              mitgliedId: b.mitgliedId,
              hatDatei: b.datei !== null,
              erstelltAm: b.erstelltAm,
              entwurfStatus: null,
              eingereichtVon: b.eingereichtVon,
              eingereichtAm: b.eingereichtAm,
              eingereichtBetragCent: b.eingereichtBetragCent,
              buchungsdatum: buchungsdatumVon(b.buchungId),
              buchungVerschoben: verschoben(b),
            };
            return passt(eintrag) && (!abfrage.status || abfrage.status === status)
              ? [eintrag]
              : [];
          });
        liste.push(...gebucht.slice(0, abfrage.limit));
      }
      return liste;
    },
    async beleg(id) {
      const b = belege.find((x) => x.id === id);
      if (!b) return undefined;
      const storno = storniert();
      const e = erstattungen.find((x) => x.belegIds.includes(id) && !storno.has(x.buchungId));
      const rechnung = belegBerechnen({
        modus: b.modus,
        posten: b.posten,
        korrekturen: b.korrekturen,
        eigenbeleg: !b.datei && !!b.eigenbelegBegruendung,
      });
      return {
        id: b.id,
        nummer: b.nummer,
        rechnungsstellerId: b.rechnungsstellerId,
        rechnungssteller: steller.get(b.rechnungsstellerId)?.name ?? '',
        belegdatum: b.belegdatum,
        modus: b.modus,
        zahlweg: b.zahlweg,
        bezahldatum: b.zahlweg === 'auslage' ? (e?.datum ?? null) : b.bezahldatum,
        mitgliedId: b.mitgliedId,
        eigenbelegBegruendung: b.eigenbelegBegruendung,
        datei: b.datei,
        fremdNummer: b.fremdNummer,
        eRechnung: b.eRechnung,
        eRechnungPruefung: b.eRechnungPruefung,
        privat: b.privat,
        posten: b.posten,
        korrekturen: b.korrekturen,
        jeSteuersatz: rechnung.jeSteuersatz,
        summeCent: b.summeCent,
        buchung: { id: b.buchungId, seq: b.buchungSeq },
        buchungsdatum: buchungsdatumVon(b.buchungId) ?? b.belegdatum,
        buchungVerschoben: verschoben(b),
        storniert: storno.has(b.buchungId),
        erstattung: e
          ? { id: e.id, datum: e.datum, buchung: { id: e.buchungId, seq: e.buchungSeq } }
          : null,
        eingereichtVon: b.eingereichtVon,
        eingereichtAm: b.eingereichtAm,
        eingereichtBetragCent: b.eingereichtBetragCent,
        erstelltVon: b.erstelltVon,
        erstelltAm: b.erstelltAm,
      } satisfies BelegDetailEintrag;
    },
    async entwurfAnlegen(daten, sub, eRechnung) {
      const id = randomUUID();
      const jetzt = new Date().toISOString();
      entwuerfe.set(id, {
        id,
        daten,
        eRechnung: eRechnung?.modell ?? null,
        eRechnungPruefung: eRechnung?.pruefung ?? null,
        status: 'entwurf',
        eingereichtVon: null,
        eingereichtAm: null,
        verworfenGrund: null,
        erstelltVon: sub,
        erstelltAm: jetzt,
        geaendertAm: jetzt,
        posteingang: false,
      });
      return id;
    },
    async entwurf(id) {
      const e = entwuerfe.get(id);
      return e && structuredClone(e);
    },
    async entwurfSpeichern(id, daten, eRechnung) {
      const e = entwuerfe.get(id);
      if (!e) return 'fehlt';
      const art = entwurfAenderung(e.status, ENTWURF_SPEICHERBAR);
      if (art !== 'ok') return art;
      entwuerfe.set(id, {
        ...e,
        daten,
        ...(eRechnung && { eRechnung: eRechnung.modell, eRechnungPruefung: eRechnung.pruefung }),
        geaendertAm: new Date().toISOString(),
      });
      return 'ok';
    },
    async entwurfLoeschen(id) {
      const e = entwuerfe.get(id);
      if (!e || mailInfo.has(id)) return 'fehlt';
      const art = entwurfAenderung(e.status, ENTWURF_LOESCHBAR);
      if (art !== 'ok') return art;
      entwuerfe.delete(id);
      return 'ok';
    },
    async eingangAnlegen(eingabe) {
      const id = randomUUID();
      const jetzt = new Date().toISOString();
      entwuerfe.set(id, {
        id,
        daten: eingabe.daten,
        eRechnung: eingabe.eRechnung?.modell ?? null,
        eRechnungPruefung: eingabe.eRechnung?.pruefung ?? null,
        status: 'eingegangen',
        eingereichtVon: null,
        eingereichtAm: null,
        verworfenGrund: null,
        erstelltVon: RECHNUNGSMAIL_SYSTEM_SUB,
        erstelltAm: jetzt,
        geaendertAm: jetzt,
        posteingang: true,
      });
      mailInfo.set(id, {
        mail: structuredClone(eingabe.mail),
        mailSchluessel: eingabe.mailSchluessel,
        verworfenAm: null,
      });
      return id;
    },
    async posteingang(ansicht) {
      if (ansicht === 'gebucht')
        return entscheidungen
          .filter((x) => x.entscheidung === 'gebucht' && x.belegId)
          .sort((a, b) => b.am.localeCompare(a.am))
          .flatMap((x) => {
            const b = belege.find((y) => y.id === x.belegId);
            return b ? [gebuchterEintrag(x, b)] : [];
          });
      const status =
        ansicht === 'offen' ? 'eingegangen' : ansicht === 'uebernommen' ? 'entwurf' : 'verworfen';
      return [...entwuerfe.values()]
        .filter((e) => mailInfo.has(e.id) && e.status === status)
        .sort((a, b) => b.erstelltAm.localeCompare(a.erstelltAm))
        .map(posteingangEintrag);
    },
    async posteingangEintrag(id) {
      const e = entwuerfe.get(id);
      const info = mailInfo.get(id);
      if (!e || !info) return undefined;
      return {
        ...posteingangEintrag(e),
        entscheidungen: entscheidungen
          .filter((x) => x.entwurfId === id)
          .map((x) => ({
            id: x.id,
            entscheidung: x.entscheidung,
            grund: x.grund,
            von: x.von,
            am: x.am,
          })),
        geschwister: mailIds(info.mailSchluessel)
          .filter((x) => x !== id)
          .map((x) => {
            const g = entwuerfe.get(x);
            if (g)
              return {
                id: x,
                dateiName: g.daten.datei?.name ?? null,
                status: g.status as PosteingangStatus,
                belegId: null,
              };
            const ent = entscheidungen.find(
              (y) => y.entwurfId === x && y.entscheidung === 'gebucht',
            );
            const b = belege.find((y) => y.id === ent?.belegId);
            return {
              id: x,
              dateiName: b?.datei?.name ?? null,
              status: 'gebucht' as PosteingangStatus,
              belegId: b?.id ?? null,
            };
          }),
      };
    },
    async posteingangOffen() {
      return [...entwuerfe.values()].filter((e) => e.status === 'eingegangen').length;
    },
    async posteingangUebernehmen(id, sub, jetzt) {
      return wechsel(id, sub, jetzt, ['eingegangen'], 'entwurf', 'uebernommen', null);
    },
    async posteingangVerwerfen(id, grund, sub, jetzt) {
      return wechsel(id, sub, jetzt, ['eingegangen', 'entwurf'], 'verworfen', 'verworfen', grund);
    },
    async posteingangWiederOeffnen(id, grund, sub, jetzt) {
      return wechsel(id, sub, jetzt, ['verworfen'], 'eingegangen', 'wieder_geoeffnet', grund);
    },
    async dateiAlsEntwurfVorhanden(sha256) {
      const e = [...entwuerfe.values()].find((x) => x.daten.datei?.sha256 === sha256);
      return e ? { id: e.id } : null;
    },
    async mailVerarbeitet(mailSchluessel) {
      return (
        [...mailInfo.values()].some((m) => m.mailSchluessel === mailSchluessel) ||
        entscheidungen.some((x) => x.mailSchluessel === mailSchluessel)
      );
    },
    async einreichungZuSchluessel(sub, schluessel) {
      return [...einreichungsSchluessel].find(
        ([id, s]) => s === schluessel && entwuerfe.get(id)?.eingereichtVon === sub,
      )?.[0];
    },
    async einreichungAnlegen(eingabe, sub, schluessel, eRechnung) {
      const schon = await store.einreichungZuSchluessel(sub, schluessel);
      if (schon) return { id: schon, wiederholt: true };
      const l = k.lager;
      const { daten, fehler } = einreichungWarePosten(eingabe, (wid) => {
        const w = l.waren.get(wid);
        return w
          ? {
              archiviert: w.archiviert,
              gebindeIds: w.gebindeIds.filter((g) => !l.gebinde.get(g)?.archiviert),
              kategorieId: warengruppeKategorie([...l.warengruppen.values()], w.warengruppeId),
            }
          : undefined;
      });
      if (fehler.length > 0) throw new BuchungUngueltig(fehler);
      const id = await store.entwurfAnlegen(daten, sub, eRechnung);
      const e = entwuerfe.get(id)!;
      entwuerfe.set(id, {
        ...e,
        status: 'eingereicht',
        eingereichtVon: sub,
        eingereichtAm: e.erstelltAm,
      });
      einreichungsSchluessel.set(id, schluessel);
      return { id };
    },
    async entwurfVerwerfen(id, grund) {
      const e = entwuerfe.get(id);
      if (!e) return 'fehlt';
      if (e.status !== 'eingereicht') return 'nicht_eingereicht';
      entwuerfe.set(id, { ...e, status: 'verworfen', verworfenGrund: grund });
      return 'ok';
    },
    async einreichungZurueckziehen(id, sub) {
      const e = entwuerfe.get(id);
      if (!e || e.eingereichtVon !== sub) return 'fehlt';
      if (e.status !== 'eingereicht') return 'nicht_eingereicht';
      entwuerfe.delete(id);
      return 'ok';
    },
    async einreichungen(sub) {
      const storno = storniert();
      const eigene: EinreichungEintrag[] = [...entwuerfe.values()]
        .filter((e) => e.eingereichtVon === sub)
        .map((e) => ({
          id: e.id,
          status: einreichungStatus({ entwurfStatus: e.status, beleg: null }),
          belegdatum: e.daten.belegdatum,
          betragCent: e.daten.eingereichtBetragCent,
          rechnungssteller: e.daten.rechnungsstellerId
            ? (steller.get(e.daten.rechnungsstellerId)?.name ?? null)
            : (e.daten.rechnungsstellerName ?? null),
          notiz: e.daten.notiz,
          verworfenGrund: e.verworfenGrund,
          belegNummer: null,
          eingereichtAm: e.eingereichtAm,
          gebuchtCent: null,
          gebuchtVon: null,
          datei: e.daten.datei ?? null,
          eRechnung: e.eRechnung,
          eRechnungPruefung: e.eRechnungPruefung,
          posten: e.daten.posten.map((p) => ({
            kategorieId: 'kategorieId' in p ? (p.kategorieId ?? null) : null,
            text: 'text' in p ? p.text : '',
            betragCent: postenBetrag(p),
            steuersatz: p.steuersatz,
            wareId: p.art === 'ware' ? (p.wareId ?? null) : null,
            gebindeId: p.art === 'ware' ? (p.gebindeId ?? null) : null,
            anzahlMilli: p.art === 'ware' ? p.anzahlMilli : null,
          })),
        }));
      for (const b of belege.filter((x) => x.eingereichtVon === sub))
        eigene.push({
          id: b.id,
          status: einreichungStatus({
            entwurfStatus: null,
            beleg: {
              storniert: storno.has(b.buchungId),
              erstattet: erstattungen.some(
                (x) => x.belegIds.includes(b.id) && !storno.has(x.buchungId),
              ),
            },
          }),
          belegdatum: b.belegdatum,
          betragCent: b.eingereichtBetragCent ?? b.summeCent,
          rechnungssteller: steller.get(b.rechnungsstellerId)?.name ?? null,
          notiz: null,
          verworfenGrund: null,
          belegNummer: b.nummer,
          eingereichtAm: b.eingereichtAm,
          gebuchtCent: b.summeCent,
          gebuchtVon: b.erstelltVon,
          datei: (b.datei as BelegDatei | null) ?? null,
          eRechnung: b.eRechnung,
          eRechnungPruefung: b.eRechnungPruefung,
          posten: b.posten.map((p) => ({
            kategorieId: p.kategorieId,
            text: p.text,
            betragCent: p.betragCent,
            steuersatz: p.steuersatz,
            wareId: p.wareId ?? null,
            gebindeId: p.gebindeId ?? null,
            anzahlMilli: p.art === 'ware' ? p.anzahlMilli : null,
          })),
        });
      return eigene.sort((a, b) => (b.eingereichtAm ?? '').localeCompare(a.eingereichtAm ?? ''));
    },
    async einreichung(id, sub) {
      return (await store.einreichungen(sub)).find((e) => e.id === id);
    },
    async eingereichteBelege(belegIds) {
      return belege
        .filter((b) => belegIds.includes(b.id) && b.eingereichtVon)
        .map((b) => ({
          eingereichtVon: b.eingereichtVon!,
          summeCent: b.eingereichtBetragCent ?? b.summeCent,
        }));
    },
    async belegWarnungen(id) {
      const e = entwuerfe.get(id);
      return e && warnungen(e.daten, e.eRechnung);
    },
    async entwurfBuchen(id, eingabe, sub) {
      const schon = belege.find((b) => b.schluessel === eingabe.idempotenzSchluessel);
      if (schon)
        return {
          id: schon.id,
          nummer: schon.nummer,
          buchungId: schon.buchungId,
          buchungSeq: schon.buchungSeq,
          wiederholt: true,
        };
      const e = entwuerfe.get(id);
      if (!e) return undefined;
      if (e.status === 'verworfen')
        throw new BuchungUngueltig(['Die Einreichung wurde verworfen.']);
      if (e.status === 'eingegangen')
        throw new BuchungUngueltig(['Der Eingang ist noch nicht aus dem Posteingang übernommen.']);
      const eingabeDaten = belegEntwurfDatenSchema.parse(e.daten);
      const plan = planeBeleg(eingabeDaten, kontext(eingabeDaten, e.eRechnung));
      if (!plan.buchung) throw new BuchungUngueltig(plan.fehler);
      // The club part: the private items of a Teilübernahme are not booked.
      const daten = plan.buchung.daten;
      const offeneWarnungen = warnungen(eingabeDaten, e.eRechnung).filter(
        (w) => !eingabe.bestaetigt.includes(w.code),
      );
      if (offeneWarnungen.length > 0) throw new BelegWarnungenOffen(offeneWarnungen);
      const jetzt = new Date();
      const jahr = Number(datumBerlin(jetzt).slice(0, 4));
      const n = (zaehler.get(jahr) ?? 0) + 1;
      const nummer = belegNummer(jahr, n);
      zaehler.set(jahr, n);
      const belegId = randomUUID();
      const gebucht = await k.anhaengen({
        datum: plan.buchung.datum,
        text: belegBuchungstext(nummer, plan.buchung.rechnungssteller),
        quelleTyp: 'beleg',
        datumVerschiebbar: true,
        quelleId: belegId,
        eventId: null,
        stornoVon: null,
        erstelltVon: sub,
        zeilen: plan.buchung.zeilen,
        belege: daten.datei ? [{ sha256: daten.datei.sha256 }] : [],
      });
      const rechnung = belegBerechnen(daten);
      belege.push({
        id: belegId,
        nummer,
        rechnungsstellerId: daten.rechnungsstellerId!,
        belegdatum: daten.belegdatum!,
        modus: daten.modus,
        zahlweg: daten.zahlweg!,
        bezahldatum: daten.zahlweg === 'auslage' ? null : daten.bezahldatum,
        mitgliedId: daten.zahlweg === 'auslage' ? daten.mitgliedId : null,
        eigenbelegBegruendung: daten.datei ? null : daten.eigenbelegBegruendung,
        datei: daten.datei,
        posten: daten.posten.map((p, i) => {
          const kategorieId = p.art === 'leergut' ? PFAND_KONTO_ID : p.kategorieId!;
          return {
            pos: i + 1,
            art: p.art,
            kategorieId,
            kategorieName: k.konten.get(kategorieId)?.name ?? '',
            wareId: p.art === 'ware' ? p.wareId : null,
            wareName:
              p.art === 'ware' && p.wareId ? (k.lager.waren.get(p.wareId)?.name ?? null) : null,
            gebindeId: p.art === 'ware' ? p.gebindeId : null,
            pfandCent: p.art === 'ware' ? p.pfandCent : null,
            pfandBetragCent:
              p.art === 'ware' && p.pfandCent !== null ? rechnung.pfandBetraege[i]! : null,
            text: plan.buchung!.postenTexte[i]!,
            anzahlMilli: p.anzahlMilli,
            einzelpreisCent:
              p.art !== 'leergut' && p.gesamtCent != null
                ? einzelpreisAusGesamt(p.gesamtCent, p.anzahlMilli)
                : p.einzelpreisCent,
            gesamtCent: p.art !== 'leergut' ? (p.gesamtCent ?? null) : null,
            steuersatz: p.steuersatz,
            betragCent: rechnung.postenBetraege[i]!,
          };
        }),
        korrekturen: daten.korrekturen.filter((c) => c.nettoCent !== 0 || c.steuerCent !== 0),
        summeCent: plan.buchung.summeCent,
        fremdNummer: daten.fremdNummer?.trim() || null,
        eRechnung: daten.datei ? e.eRechnung : null,
        eRechnungPruefung: daten.datei ? e.eRechnungPruefung : null,
        privat: plan.buchung.privat,
        buchungId: gebucht.id,
        buchungSeq: gebucht.seq,
        schluessel: eingabe.idempotenzSchluessel,
        eingereichtVon: e.eingereichtVon,
        eingereichtAm: e.eingereichtAm,
        eingereichtBetragCent: daten.eingereichtBetragCent,
        erstelltVon: sub,
        erstelltAm: new Date().toISOString(),
      });
      const zeitraum = steuersatzZeitraumAm(zeitraeume, daten.belegdatum!);
      daten.posten.forEach((p, i) => {
        const name = plan.buchung!.postenTexte[i]!.trim();
        const schluessel = artikelNameNorm(name);
        if (p.art === 'kategorie' && name !== '' && !artikelListe.has(schluessel))
          artikelListe.set(schluessel, {
            id: randomUUID(),
            name,
            steuersatzArt: zeitraum ? steuersatzArtVon(p.steuersatz, zeitraum) : null,
          });
      });
      const eRechnungQuelle = daten.datei ? e.eRechnung : null;
      if (eRechnungQuelle && daten.rechnungsstellerId)
        daten.posten.forEach((p, i) => {
          if (p.art === 'leergut' || !p.zuordnungMerken || p.eRechnungPosition === undefined)
            return;
          const position = eRechnungQuelle.positionen[p.eRechnungPosition];
          const sl = position && positionsSchluessel(position);
          if (!position || !sl) return;
          const key = `${daten.rechnungsstellerId}|${sl.schluesselArt}|${sl.schluessel}`;
          const basis = {
            id: randomUUID(),
            rechnungsstellerId: daten.rechnungsstellerId!,
            schluesselArt: sl.schluesselArt,
            schluessel: sl.schluessel,
            text: position.text.trim().slice(0, 200) || plan.buchung!.postenTexte[i]!,
            gemerktAm: new Date().toISOString(),
            gemerktVon: sub,
            belegId,
            belegNummer: nummer,
          };
          if (p.art === 'ware') {
            if (!p.wareId || !p.gebindeId) return;
            zuordnungsListe.set(key, {
              ...basis,
              ziel: {
                art: 'ware',
                wareId: p.wareId,
                wareName: k.lager.waren.get(p.wareId)?.name ?? '',
                gebindeId: p.gebindeId,
                gebindeBezeichnung: (() => {
                  const g = k.lager.gebinde.get(p.gebindeId!);
                  return g ? gebindeBezeichnung(g, [...k.lager.gebinde.values()]) : '';
                })(),
              },
            });
          } else {
            const name = plan.buchung!.postenTexte[i]!.trim();
            if (!name || !p.kategorieId) return;
            zuordnungsListe.set(key, {
              ...basis,
              ziel: {
                art: 'kategorie',
                artikel: artikelListe.get(artikelNameNorm(name))?.name ?? name,
                kategorieId: p.kategorieId,
                kategorieName: k.konten.get(p.kategorieId)?.name ?? '',
              },
            });
          }
        });
      const mailKopf = mailInfo.get(id);
      if (mailKopf) {
        const { mail } = mailKopf;
        entscheidungen.push({
          id: randomUUID(),
          entwurfId: id,
          entscheidung: 'gebucht',
          grund: null,
          von: sub,
          am: new Date().toISOString(),
          dateiSha256: daten.datei?.sha256 ?? null,
          dateiSchluessel: daten.datei?.schluessel ?? null,
          mailSchluessel: mailKopf.mailSchluessel,
          absender:
            mail.vonName && mail.von ? `${mail.vonName} <${mail.von}>` : (mail.vonName ?? mail.von),
          betreff: mail.betreff,
          eingang: mail.eingang,
          belegId,
        });
        mailInfo.delete(id);
      }
      entwuerfe.delete(id);
      return { id: belegId, nummer, buchungId: gebucht.id, buchungSeq: gebucht.seq };
    },
    async entwurfKopieren(belegId, sub) {
      const d = await store.beleg(belegId);
      if (!d) return undefined;
      return store.entwurfAnlegen(
        belegEntwurfDatenSchema.parse({
          rechnungsstellerId: d.rechnungsstellerId,
          belegdatum: d.belegdatum,
          modus: d.modus,
          posten: d.posten,
          korrekturen: d.korrekturen,
          zahlweg: d.zahlweg,
          bezahldatum: d.zahlweg === 'auslage' ? null : d.bezahldatum,
          mitgliedId: d.mitgliedId,
          eigenbelegBegruendung: d.eigenbelegBegruendung,
          datei: d.datei,
        }),
        sub,
      );
    },
    async warengruppenKategorien() {
      const gruppen = [...k.lager.warengruppen.values()];
      return gruppen
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((g) => ({ ...g, wirksamKategorieId: warengruppeKategorie(gruppen, g.id) }));
    },
    async warengruppeKategorieSetzen(id, kategorieId) {
      const g = k.lager.warengruppen.get(id);
      if (!g) return false;
      if (kategorieId) {
        const konto = k.konten.get(kategorieId);
        if (!konto) throw new BuchungUngueltig(['Die Kategorie gibt es nicht.']);
        if (konto.art !== 'aufwand')
          throw new BuchungUngueltig([`„${konto.name}“ ist keine Aufwandskategorie.`]);
        if (konto.archiviert)
          throw new BuchungUngueltig([`Die Kategorie „${konto.name}“ ist archiviert.`]);
      }
      g.kategorieId = kategorieId;
      return true;
    },
    async artikelVorschlaege() {
      const storno = storniert();
      const zaehler = new Map<string, { artikel: string; kategorieId: string; anzahl: number }>();
      for (const b of belege) {
        if (storno.has(b.buchungId)) continue;
        for (const p of b.posten) {
          if (p.art !== 'kategorie' || !p.text.trim()) continue;
          const schluessel = `${p.text.trim().toLowerCase()}\u0000${p.kategorieId}`;
          const z = zaehler.get(schluessel) ?? {
            artikel: p.text.trim(),
            kategorieId: p.kategorieId,
            anzahl: 0,
          };
          z.anzahl += 1;
          zaehler.set(schluessel, z);
        }
      }
      return artikelVorschlaegeBilden(
        [...zaehler.values()],
        new Map([...artikelListe].map(([schluessel, a]) => [schluessel, a.steuersatzArt])),
      );
    },
    async artikel() {
      const storno = storniert();
      const zeilen = new Map<
        string,
        { artikel: string; kategorieId: string; anzahl: number; zuletztAm: string | null }
      >();
      for (const b of belege) {
        if (storno.has(b.buchungId)) continue;
        for (const p of b.posten) {
          if (p.art !== 'kategorie' || !p.text.trim()) continue;
          const schluessel = `${artikelNameNorm(p.text)}\u0000${p.kategorieId}`;
          const z = zeilen.get(schluessel) ?? {
            artikel: p.text.trim(),
            kategorieId: p.kategorieId,
            anzahl: 0,
            zuletztAm: null,
          };
          z.anzahl += 1;
          if (!z.zuletztAm || b.erstelltAm > z.zuletztAm) z.zuletztAm = b.erstelltAm;
          zeilen.set(schluessel, z);
        }
      }
      return artikelListeBilden([...artikelListe.values()], [...zeilen.values()]);
    },
    async artikelSteuersatzArtSetzen(id, steuersatzArt) {
      const a = [...artikelListe.values()].find((x) => x.id === id);
      if (!a) return false;
      a.steuersatzArt = steuersatzArt;
      return true;
    },
    async steuersatzZeitraeume() {
      const sortiert = [...zeitraeume].sort((a, b) => a.ab.localeCompare(b.ab));
      return sortiert.map((z) => ({
        ...z,
        loeschbar: sortiert.length > 1 && !zeitraumHatBelege(z.id),
      }));
    },
    async steuersatzZeitraumAnlegen(eingabe) {
      if (zeitraeume.some((z) => z.ab === eingabe.ab))
        throw new BuchungUngueltig([
          `Es gibt schon einen Zeitraum ab ${datumAnzeigen(eingabe.ab)}.`,
        ]);
      const id = randomUUID();
      zeitraeume = [
        ...zeitraeume,
        { id, ab: eingabe.ab, regel: eingabe.regel, ermaessigt: eingabe.ermaessigt },
      ];
      return id;
    },
    async steuersatzZeitraumLoeschen(id) {
      if (!zeitraeume.some((z) => z.id === id)) return false;
      if (zeitraeume.length === 1)
        throw new BuchungUngueltig(['Der letzte Zeitraum kann nicht gelöscht werden.']);
      if (zeitraumHatBelege(id))
        throw new BuchungUngueltig([
          'In diesem Zeitraum sind schon Belege oder Kassenabrechnungen gebucht.',
        ]);
      zeitraeume = zeitraeume.filter((z) => z.id !== id);
      return true;
    },
    async belegWaren() {
      const gruppen = [...k.lager.warengruppen.values()];
      const alle = [...k.lager.gebinde.values()];
      const storno = storniert();
      const letzte = letzterPreisJeGebinde(
        [...belege]
          .filter((b) => !storno.has(b.buchungId))
          .sort(
            (a, b) =>
              b.belegdatum.localeCompare(a.belegdatum) || b.erstelltAm.localeCompare(a.erstelltAm),
          )
          .flatMap((b) =>
            b.posten
              .filter((p) => p.art === 'ware')
              .reverse()
              .map((p) => ({ ...p, modus: b.modus })),
          ),
      );
      return [...k.lager.waren.values()]
        .filter((w) => !w.archiviert)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((w) => ({
          id: w.id,
          name: w.name,
          warengruppeId: w.warengruppeId,
          kategorieId: warengruppeKategorie(gruppen, w.warengruppeId),
          aliase: [...(w.aliase ?? [])],
          standardGebindeId: w.standardGebindeId ?? w.gebindeIds[0]!,
          gebinde: w.gebindeIds.flatMap((gid) => {
            const g = k.lager.gebinde.get(gid);
            return g && !g.archiviert
              ? [
                  {
                    id: g.id,
                    bezeichnung: gebindeBezeichnung(g, alle),
                    pfandGesamtCent: pfandGesamtCent(g, alle),
                    letzterPreisCent: letzte.get(warenGebindeKey(w.id, g.id)) ?? null,
                  },
                ]
              : [];
          }),
        }));
    },
    async dateiGebucht(sha256) {
      const storno = storniert();
      const b = belege.find((x) => x.datei?.sha256 === sha256 && !storno.has(x.buchungId));
      return b ? { id: b.id, nummer: b.nummer } : null;
    },
    async auslagen() {
      return offen();
    },
    async erstatten(eingabe, sub, mitgliedName) {
      const schon = erstattungen.find((e) => e.schluessel === eingabe.idempotenzSchluessel);
      if (schon)
        return {
          id: schon.id,
          buchungId: schon.buchungId,
          buchungSeq: schon.buchungSeq,
          summeCent: schon.summeCent,
          wiederholt: true,
        };
      const plan = planeErstattung(eingabe, {
        konten: k.pruefKonten(),
        bestand: k.alleBestand(),
        offen: offen(eingabe.mitgliedId).flatMap((m) => m.belege),
        mitgliedName,
      });
      if (plan.fehler.length > 0) throw new BuchungUngueltig(plan.fehler);
      const id = randomUUID();
      const gebucht = await k.anhaengen({
        datum: eingabe.datum,
        text: plan.text,
        quelleTyp: 'erstattung',
        datumVerschiebbar: true,
        quelleId: id,
        eventId: null,
        stornoVon: null,
        erstelltVon: sub,
        zeilen: plan.zeilen,
      });
      erstattungen.push({
        id,
        mitgliedId: eingabe.mitgliedId,
        datum: eingabe.datum,
        zahlweg: eingabe.zahlweg,
        buchungId: gebucht.id,
        buchungSeq: gebucht.seq,
        summeCent: plan.summeCent,
        schluessel: eingabe.idempotenzSchluessel,
        belegIds: [...new Set(eingabe.belegIds)],
      });
      return { id, buchungId: gebucht.id, buchungSeq: gebucht.seq, summeCent: plan.summeCent };
    },
  };
  return store;
}
