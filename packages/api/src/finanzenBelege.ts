import { randomUUID } from 'node:crypto';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  lte,
  or,
  sql,
  isNull,
  type SQL,
} from 'drizzle-orm';
import {
  type DatenexportDaten,
  AUSLAGEN_KONTO_ID,
  FORDERUNGEN_MITGLIEDER_KONTO_ID,
  PFAND_KONTO_ID,
  E_RECHNUNG_TYP_GUTSCHRIFT,
  eRechnungSchema,
  privatanteilBerechnen,
  ustAbweichungen,
  belegVereinsPosten,
  positionsSchluessel,
  type PositionsZuordnung,
  type PositionsZuordnungDto,
  type ERechnung,
  type ERechnungPruefung,
  type BelegDubletteDto,
  type BelegPrivat,
  BELEG_BETRAG_WARNUNG_CENT,
  belegBerechnen,
  belegBuchungstext,
  belegBuchungszeilen,
  belegEntwurfDatenSchema,
  belegNummer,
  belegPruefen,
  gebindeBezeichnung,
  pfandGesamtCent,
  letzterPreisJeGebinde,
  warenGebindeKey,
  warengruppeKategorie,
  erstattungBuchungstext,
  erstattungBuchungszeilen,
  formatEuro,
  offeneAuslagen,
  pruefeBestand,
  pruefeBuchung,
  saldoWarnungen,
  type AuslageBelegEintrag,
  type AuslageMitgliedEintrag,
  type BelegBuchen,
  type BelegDatei,
  type BelegDateiInfo,
  type EinreichungDto,
  einreichungStatus,
  type BelegDetailEintrag,
  type BelegEntwurfDaten,
  type BelegEntwurfEintrag,
  type BelegMail,
  type EntwurfStatus,
  type PosteingangEntscheidung,
  type PosteingangAnsicht,
  type PosteingangDoppelteNummerDto,
  type PosteingangStatus,
  RECHNUNGSMAIL_SYSTEM_SUB,
  type BelegeAbfrage,
  type BelegGebuchtDto,
  type BelegWareDto,
  type WarengruppeKategorieDto,
  type Gebinde,
  type BelegListeEintrag,
  type BelegStatus,
  type BelegWarnungDto,
  type BelegZeile,
  type BestandKonto,
  type ErstattungEingabe,
  type ErstattungErgebnisDto,
  type KontoArt,
  type PruefKonto,
  type RechnungsstellerDto,
  type RechnungsstellerEingabe,
  type RechnungsstellerAenderung,
  istEigenbeleg,
  postenBetrag,
  postenZeilenLabel,
  type BelegPostenArt,
  belegBuchungVerschoben,
  belegdatumAlt,
  datumAnzeigen,
  einzelpreisAusGesamt,
  heuteBerlin,
  steuersatzArtVon,
  steuersatzFuerArt,
  steuersatzZeitraumAm,
  zeitraumEnde,
  type SteuersatzArt,
  type SteuersatzZeitraumDto,
  type SteuersatzZeitraumEingabe,
  artikelListeBilden,
  artikelNameNorm,
  artikelVorschlaegeBilden,
  type ArtikelDto,
  type ArtikelKategorieVorschlaege,
} from '@c4/shared';
import { rechnungsnummerNormalisieren, verkaeuferGleich } from './eRechnung/rechnungssteller';
import type { Db } from './db/client';
import {
  finBelege,
  finBelegEntwuerfe,
  finBelegEingangEntscheidungen,
  finBelegKorrekturen,
  finArtikel,
  finBelegposten,
  finKassenabrechnungen,
  finSteuersatzZeitraeume,
  wareAliase,
  finBuchungen,
  finErstattungBelege,
  finErstattungen,
  finKonten,
  finPositionsZuordnungen,
  finRechnungssteller,
  gebinde,
  wareGebinde,
  waren,
  warengruppen,
  finZaehler,
  type FinBelegRow,
  type FinKontoRow,
} from './db/schema';
import { sperreBeruehren } from './db/sperren';
import {
  BuchungUngueltig,
  RechnungsstellerArchiviert,
  zaehlungKontoFehler,
  type BuchungsEntwurf,
  type GebuchtErgebnis,
} from './finanzen';
import type { Tx } from './waren';

// Finanzen Belege (see docs/finanzen.md): drafts, booking a Beleg and the Sammelerstattung of
// Auslagen. The planning (validation, journal lines, warnings) is pure and shared with the fake.

/** Booking was refused because warnings have not been confirmed; `warnungen` are the open ones. */
/** Outcome of saving or deleting a draft: its status decides whether that is allowed. */
export type EntwurfAenderung = 'ok' | 'fehlt' | 'eingereicht' | 'eingegangen' | 'verworfen';

/** Stati in which a draft may be saved (legacy rows without a status count as `entwurf`). */
export const ENTWURF_SPEICHERBAR: readonly EntwurfStatus[] = ['entwurf', 'eingereicht'];
/** Stati in which a draft may be deleted: a submission is discarded with a reason instead. */
export const ENTWURF_LOESCHBAR: readonly EntwurfStatus[] = ['entwurf'];

/** The refusal for a draft whose status does not allow the change; `ok` when it is allowed. */
export function entwurfAenderung(
  status: EntwurfStatus | null,
  erlaubt: readonly EntwurfStatus[],
): EntwurfAenderung {
  const s = status ?? 'entwurf';
  return erlaubt.includes(s) ? 'ok' : (s as Exclude<EntwurfStatus, 'entwurf'>);
}

/** Refusal text when an Auslage Beleg is reversed while an active Erstattung still covers it. */
export const erstattungStornoMeldung = (seq: number): string =>
  `Der Beleg ist schon erstattet. Storniere zuerst die Erstattung Nr. ${seq}, dann den Beleg.`;

export class BelegWarnungenOffen extends Error {
  constructor(readonly warnungen: BelegWarnungDto[]) {
    super('Bitte bestätige die Warnungen.');
  }
}

/** Date (`YYYY-MM-DD`) of an instant in Berlin. */
export const datumBerlin = (jetzt: Date): string => heuteBerlin(jetzt);

/** What `einreichungWarePosten` needs to know about a Ware. */
export interface EinreichungWare {
  archiviert: boolean;
  /** Ids of the non-archived Gebinde of the Ware. */
  gebindeIds: string[];
  /** Kategorie suggested by the Warengruppe (inherited); null without an assignment. */
  kategorieId: string | null;
}

/**
 * Checks the Ware items a member submits (Ware exists and is not archived, Gebinde belongs to it)
 * and fills their Kategorie from the Warengruppe; without an assignment it stays empty and
 * `belegPruefen` flags it when booking.
 */
export function einreichungWarePosten(
  daten: BelegEntwurfDaten,
  ware: (id: string) => EinreichungWare | undefined,
): { daten: BelegEntwurfDaten; fehler: string[] } {
  const fehler: string[] = [];
  let wareZeile = 0;
  const posten = daten.posten.map((p) => {
    if (p.art !== 'ware') return p;
    const n = postenZeilenLabel('ware', ++wareZeile);
    const w = p.wareId ? ware(p.wareId) : undefined;
    if (!w) fehler.push(`${n}: Die Ware gibt es nicht.`);
    else if (w.archiviert) fehler.push(`${n}: Die Ware ist archiviert.`);
    else if (!p.gebindeId || !w.gebindeIds.includes(p.gebindeId))
      fehler.push(`${n}: Dieses Gebinde gehört nicht zur Ware.`);
    return { ...p, kategorieId: p.kategorieId ?? w?.kategorieId ?? null };
  });
  return { daten: { ...daten, posten }, fehler };
}

type Q = Pick<Db, 'select'>;

export interface BelegKonto extends PruefKonto {
  art: KontoArt;
}

/** A Ware as the planning of Ware items sees it. */
export interface BelegWare {
  id: string;
  name: string;
  archiviert: boolean;
  /** Gebinde of the Ware; `archiviert` ones cannot be booked on. */
  gebinde: readonly { id: string; archiviert: boolean }[];
}

export interface RechnungsstellerKurz {
  id: string;
  name: string;
  archiviert: boolean;
}

/** What the planning of a Beleg needs to know about the world. */
export interface BelegPlanKontext {
  konten: readonly BelegKonto[];
  bestand: readonly BestandKonto[];
  rechnungssteller: RechnungsstellerKurz | undefined;
  /** The Waren of the Ware items of the draft. */
  waren: readonly BelegWare[];
  /** Tax rate periods and today (Berlin): the Belegdatum must not lie ahead, rates must be valid on it. */
  zeitraeume: readonly { ab: string; regel: number; ermaessigt: number }[];
  heute: string;
  /** The e-invoice stored with the draft (for the Teilübernahme); null without one. */
  eRechnung: ERechnung | null;
}

/** The e-invoice of a draft as the API stores it (JSON text); null when absent or unreadable. */
export const eRechnungAusJson = (json: string | null): ERechnung | null => {
  if (!json) return null;
  try {
    const r = eRechnungSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
};

/** The Teilübernahme stored with a Beleg (JSON text); null when absent or unreadable. */
export const privatAusJson = (json: string | null): BelegPrivat | null => {
  if (!json) return null;
  try {
    return JSON.parse(json) as BelegPrivat;
  } catch {
    return null;
  }
};

/** JSON text of a stored check result; null when absent or unreadable. */
export const pruefungAusJson = (json: string | null): ERechnungPruefung | null => {
  if (!json) return null;
  try {
    return JSON.parse(json) as ERechnungPruefung;
  } catch {
    return null;
  }
};

/** What the API read from the file of a draft; `undefined` in the store calls means "leave as is". */
export interface ERechnungAnhang {
  modell: ERechnung | null;
  pruefung: ERechnungPruefung | null;
}

const anhangSpalten = (a: ERechnungAnhang) => ({
  eRechnung: a.modell ? JSON.stringify(a.modell) : null,
  eRechnungPruefung: a.pruefung ? JSON.stringify(a.pruefung) : null,
});

/**
 * Splits a draft into the club part and the private part (Teilübernahme of an e-invoice). `vereins` is the
 * draft without the private items, `privatCent` the gross amount of the private positions (negative for a
 * Gutschrift, like the items), `privat` what is stored with the Beleg. Without `privat` positions nothing is split.
 */
export function belegTeilung(
  daten: BelegEntwurfDaten,
  eRechnung: ERechnung | null,
): {
  fehler: string[];
  vereins: BelegEntwurfDaten;
  privatCent: number;
  privat: BelegPrivat | null;
} {
  const positionen = [...new Set(daten.privat?.positionen ?? [])].sort((a, b) => a - b);
  if (!daten.privat || positionen.length === 0)
    return { fehler: [], vereins: daten, privatCent: 0, privat: null };
  if (!eRechnung)
    return {
      fehler: ['Teilübernahme geht nur mit E-Rechnung.'],
      vereins: daten,
      privatCent: 0,
      privat: null,
    };
  if (positionen.some((i) => i >= eRechnung.positionen.length))
    return {
      fehler: ['Eine als privat markierte Position gibt es in der E-Rechnung nicht.'],
      vereins: daten,
      privatCent: 0,
      privat: null,
    };
  const vorzeichen = eRechnung.typ === E_RECHNUNG_TYP_GUTSCHRIFT ? -1 : 1;
  const privatCent = vorzeichen * privatanteilBerechnen(eRechnung, positionen).bruttoCent;
  return {
    fehler: [],
    vereins: belegVereinsPosten({ ...daten, privat: { ...daten.privat, positionen } }),
    privatCent,
    privat: { positionen, mitgliedId: daten.privat.mitgliedId, privatCent },
  };
}

export interface BelegPlan {
  fehler: string[];
  /** Set when `fehler` is empty. */
  buchung?: {
    zeilen: BelegZeile[];
    /** What the Gegenkonto is booked with: the invoice amount, with Zahlweg Auslage only the club part. */
    summeCent: number;
    datum: string;
    rechnungssteller: string;
    /** The draft without the private items of a Teilübernahme: its items are the booked Posten. */
    daten: BelegEntwurfDaten;
    /** Teilübernahme as stored with the Beleg. */
    privat: BelegPrivat | null;
    /** Text per item of `daten`: the typed text, for Ware items the name of the Ware by default. */
    postenTexte: string[];
  };
}

/** Accounts the planning needs: the Kategorien of the items, the Fach and the Gegenkonto. */
export const belegKontoIds = (daten: BelegEntwurfDaten): string[] => [
  ...new Set([
    ...daten.posten.flatMap((p) => (p.art !== 'leergut' && p.kategorieId ? [p.kategorieId] : [])),
    ...(daten.posten.some((p) => p.art === 'leergut' || (p.art === 'ware' && p.pfandCent))
      ? [PFAND_KONTO_ID]
      : []),
    ...(daten.fachId ? [daten.fachId] : []),
    ...(daten.privat?.positionen.length ? [FORDERUNGEN_MITGLIEDER_KONTO_ID] : []),
    'bank',
    AUSLAGEN_KONTO_ID,
  ]),
];

/** Validates a draft against the accounts and builds the journal lines of the Beleg. */
export function planeBeleg(eingabe: BelegEntwurfDaten, kontext: BelegPlanKontext): BelegPlan {
  const teilung = belegTeilung(eingabe, kontext.eRechnung);
  const privatCent = teilung.privatCent;
  const fehler = [
    ...teilung.fehler,
    ...belegPruefen(eingabe, {
      heute: kontext.heute,
      zeitraeume: kontext.zeitraeume,
      privatCent,
    }).map((f) => f.meldung),
  ];
  // From here on only the club part: the private items are not booked.
  const daten = teilung.vereins;
  const steller = kontext.rechnungssteller;
  if (daten.rechnungsstellerId && !steller) fehler.push('Den Rechnungssteller gibt es nicht.');
  else if (steller?.archiviert)
    fehler.push(`Der Rechnungssteller „${steller.name}“ ist archiviert.`);
  const konten = new Map(kontext.konten.map((k) => [k.id, k]));
  for (const id of new Set(
    daten.posten.flatMap((p) => (p.art !== 'leergut' && p.kategorieId ? [p.kategorieId] : [])),
  )) {
    const k = konten.get(id);
    if (!k) fehler.push('Eine Kategorie gibt es nicht.');
    else if (k.art !== 'aufwand') fehler.push(`„${k.name}“ ist keine Aufwandskategorie.`);
  }
  const waren = new Map(kontext.waren.map((w) => [w.id, w]));
  let wareZeile = 0;
  daten.posten.forEach((p) => {
    if (p.art !== 'ware') return;
    const n = postenZeilenLabel('ware', ++wareZeile);
    if (!p.wareId || !p.gebindeId) return;
    const w = waren.get(p.wareId);
    const g = w?.gebinde.find((x) => x.id === p.gebindeId);
    if (!w) fehler.push(`${n}: Die Ware gibt es nicht.`);
    else if (w.archiviert) fehler.push(`${n}: Die Ware „${w.name}“ ist archiviert.`);
    else if (!g) fehler.push(`${n}: Dieses Gebinde gehört nicht zur Ware „${w.name}“.`);
    else if (g.archiviert) fehler.push(`${n}: Das Gebinde ist archiviert.`);
  });
  if (daten.zahlweg === 'bar' && daten.fachId)
    fehler.push(...zaehlungKontoFehler(konten.get(daten.fachId)));
  if (fehler.length > 0 || !daten.zahlweg || !daten.belegdatum) return { fehler };
  const gegenKontoId =
    daten.zahlweg === 'bar' ? daten.fachId! : daten.zahlweg === 'bank' ? 'bank' : AUSLAGEN_KONTO_ID;
  const rechnung = belegBerechnen(daten);
  const zeilen = belegBuchungszeilen(
    {
      modus: daten.modus,
      posten: daten.posten,
      korrekturen: daten.korrekturen,
      eigenbeleg: istEigenbeleg(daten),
    },
    {
      kontoId: gegenKontoId,
      ...(daten.zahlweg === 'bar' && { stueckelung: daten.stueckelung }),
    },
    privatCent,
  );
  const geprueft = [
    ...pruefeBuchung({ zeilen: zeilen.map((z) => ({ ...z })) }, kontext.konten),
    ...pruefeBestand(zeilen, kontext.bestand),
  ];
  if (geprueft.length > 0) return { fehler: geprueft };
  return {
    fehler: [],
    buchung: {
      zeilen,
      summeCent: rechnung.summe + (daten.zahlweg === 'auslage' ? 0 : privatCent),
      datum: daten.zahlweg === 'auslage' ? daten.belegdatum : daten.bezahldatum!,
      rechnungssteller: steller!.name,
      daten,
      privat: teilung.privat,
      postenTexte: daten.posten.map((p) =>
        p.art === 'ware' ? (waren.get(p.wareId!)?.name ?? '') : p.text,
      ),
    },
  };
}

/** The non-blocking warnings before booking; every one must be confirmed by its `code`. */
export function belegWarnungenBilden(p: {
  daten: BelegEntwurfDaten;
  summeCent: number | null;
  heute: string;
  dateiDoppelt: boolean;
  belegDoppelt: boolean;
  /** A booked Beleg of the same Rechnungssteller has the same invoice number. */
  nummerDoppelt?: boolean;
  saldo: readonly string[];
  /** The e-invoice of the draft: its tax per rate is compared with the draft. */
  eRechnung?: ERechnung | null;
}): BelegWarnungDto[] {
  const w: BelegWarnungDto[] = [];
  const { belegdatum, bezahldatum } = p.daten;
  // A Belegdatum in the future is an error (`belegPruefen`); only the Bezahldatum is warned about.
  if (bezahldatum && bezahldatum > p.heute)
    w.push({ code: 'zukunft', text: 'Das Bezahldatum liegt in der Zukunft.' });
  if (belegdatum && belegdatum <= p.heute && belegdatumAlt(belegdatum, p.heute))
    w.push({
      code: 'belegdatum_alt',
      text: `Das Belegdatum (${datumAnzeigen(belegdatum)}) liegt mehr als 2 Monate zurück.`,
    });
  if (p.dateiDoppelt)
    w.push({
      code: 'datei_doppelt',
      text: 'Dieselbe Datei gehört schon zu einem gebuchten Beleg.',
    });
  if (p.belegDoppelt)
    w.push({
      code: 'beleg_doppelt',
      text: 'Es gibt schon einen gebuchten Beleg desselben Rechnungsstellers mit gleichem Datum und gleicher Summe.',
    });
  if (p.nummerDoppelt)
    w.push({
      code: 'nummer_doppelt',
      text: `Es gibt schon einen gebuchten Beleg dieses Rechnungsstellers mit der Rechnungsnummer „${p.daten.fremdNummer}“.`,
    });
  if (p.summeCent !== null && Math.abs(p.summeCent) > BELEG_BETRAG_WARNUNG_CENT)
    w.push({
      code: 'hoher_betrag',
      text: `Der Betrag ist hoch (${formatEuro(p.summeCent)}). Bitte prüfe ihn.`,
    });
  const eingereicht = p.daten.eingereichtBetragCent;
  if (eingereicht !== null && p.summeCent !== null && eingereicht !== p.summeCent)
    w.push({
      code: 'betrag_abweichung',
      text: `Der eingereichte Betrag (${formatEuro(eingereicht)}) weicht von der Summe der Posten (${formatEuro(p.summeCent)}) ab.`,
    });
  const ust = p.eRechnung ? ustAbweichungen(p.eRechnung, p.daten) : [];
  if (ust.length > 0)
    w.push({
      code: 'ust_abweichung',
      text: `Die USt weicht von der E-Rechnung ab: ${ust
        .map(
          (x) =>
            `${(x.satz / 100).toLocaleString('de-DE')} %: Posten ${formatEuro(x.belegCent)}, E-Rechnung ${formatEuro(x.eRechnungCent)}`,
        )
        .join('; ')}.`,
    });
  const nummer: Record<BelegPostenArt, number> = { ware: 0, kategorie: 0, leergut: 0 };
  const nullPreise: string[] = [];
  for (const posten of p.daten.posten) {
    const n = ++nummer[posten.art];
    const gesamt = posten.art === 'leergut' ? null : (posten.gesamtCent ?? null);
    if (posten.einzelpreisCent === 0 && (gesamt ?? 0) === 0) {
      const label = postenZeilenLabel(posten.art, n);
      const [tabelle, zeile] = label.split(', Zeile ');
      const name = posten.art === 'ware' ? '' : posten.text.trim();
      nullPreise.push(`${tabelle} ${zeile ?? n}${name ? ` (${name})` : ''}`);
    }
  }
  if (nullPreise.length > 0)
    w.push({ code: 'preis_null', text: `Posten mit Preis 0: ${nullPreise.join(', ')}.` });
  p.saldo.forEach((text, i) => w.push({ code: `saldo:${i}`, text }));
  return w;
}

export interface ErstattungPlanKontext {
  konten: readonly BelegKonto[];
  bestand: readonly BestandKonto[];
  /** The open Auslagen of the member. */
  offen: readonly AuslageBelegEintrag[];
  mitgliedName: string;
}

/** Validates an Erstattung and builds its journal lines; `fehler` empty = fine. */
export function planeErstattung(
  eingabe: ErstattungEingabe,
  kontext: ErstattungPlanKontext,
): { fehler: string[]; zeilen: BelegZeile[]; summeCent: number; text: string } {
  const offen = new Map(kontext.offen.map((b) => [b.id, b]));
  const ids = [...new Set(eingabe.belegIds)];
  const fehler: string[] = [];
  if (ids.some((id) => !offen.has(id)))
    fehler.push('Ein Beleg ist nicht (mehr) als Auslage dieses Mitglieds offen.');
  const summeCent = ids.reduce((s, id) => s + (offen.get(id)?.summeCent ?? 0), 0);
  const zielId = eingabe.zahlweg === 'bar' ? eingabe.fachId! : 'bank';
  const zeilen = erstattungBuchungszeilen(summeCent, {
    kontoId: zielId,
    ...(eingabe.zahlweg === 'bar' && { stueckelung: eingabe.stueckelung }),
  });
  if (fehler.length === 0) {
    // A negative sum is allowed: the member pays money in (Fach: positive Stückelung; Bank: incoming).
    if (summeCent === 0) fehler.push('Die Summe der Erstattung darf nicht 0 sein.');
    if (eingabe.zahlweg === 'bar') {
      const fach = kontext.konten.find((k) => k.id === zielId);
      fehler.push(...zaehlungKontoFehler(fach));
    }
    fehler.push(
      ...pruefeBuchung({ zeilen: zeilen.map((z) => ({ ...z })) }, kontext.konten),
      ...pruefeBestand(zeilen, kontext.bestand),
    );
  }
  return {
    fehler,
    zeilen,
    summeCent,
    text: erstattungBuchungstext(kontext.mitgliedName, ids.length, summeCent),
  };
}

// ----- Store

export type EinreichungAktion = 'ok' | 'fehlt' | 'nicht_eingereicht';

/** An own submission: the DTO plus the file reference (the route adds the presigned URL). */
export interface EinreichungEintrag extends Omit<EinreichungDto, 'gebuchtVonAnrede'> {
  /** Sub of the Finanzer:in who booked it. */
  gebuchtVon: string | null;
  datei: BelegDatei | null;
  /** What the API read from the file (XML / ZUGFeRD); null for other files. */
  eRechnung: ERechnung | null;
  eRechnungPruefung: ERechnungPruefung | null;
  posten: {
    kategorieId: string | null;
    text: string;
    betragCent: number;
    steuersatz: number;
    /** Ware items only. */
    wareId: string | null;
    gebindeId: string | null;
    anzahlMilli: number | null;
  }[];
}

export type PosteingangAktion = 'ok' | 'fehlt' | 'falscher_status' | 'ohne_datei';

/** An entry of the Posteingang: a draft that came from a mail. */
export interface PosteingangEintrag {
  id: string;
  status: PosteingangStatus;
  daten: BelegEntwurfDaten;
  mail: BelegMail | null;
  mailSchluessel: string | null;
  eRechnung: ERechnung | null;
  eRechnungPruefung: ERechnungPruefung | null;
  erstelltAm: string;
  verworfenGrund: string | null;
  verworfenAm: string | null;
  /** Position and number of the entries of the same mail (null for a booked one). */
  anhangNr: number | null;
  anhaengeGesamt: number | null;
  doppelteNummer: PosteingangDoppelteNummerDto | null;
  /** Set for a booked entry (`status` `gebucht`): what the decision protocol and the Beleg say. */
  gebucht: PosteingangGebucht | null;
}

/** A booked entry of the Posteingang: the draft is gone, the `gebucht` decision and the Beleg remain. */
export interface PosteingangGebucht {
  belegId: string;
  belegNummer: string;
  /** When and by whom (Cognito sub) it was booked. */
  am: string;
  von: string;
  absender: string | null;
  betreff: string | null;
  eingang: string | null;
  dateiName: string | null;
  lieferant: string | null;
  betragCent: number;
  rechnungsdatum: string;
  pruefstufe: ERechnungPruefung['stufe'] | null;
}

/** Another entry of the same mail. */
export interface PosteingangGeschwister {
  id: string;
  dateiName: string | null;
  status: PosteingangStatus;
  belegId: string | null;
}

/** One decision as stored; `von` is a Cognito sub. */
export interface PosteingangEntscheidungEintrag {
  id: string;
  entscheidung: PosteingangEntscheidung;
  grund: string | null;
  von: string;
  am: string;
}

/** What the mail job hands over for one file (or a mail without file). */
export interface EingangNeu {
  daten: BelegEntwurfDaten;
  mail: BelegMail;
  mailSchluessel: string;
  eRechnung: ERechnungAnhang | null;
}

/** A stored position mapping as the list shows it; `gemerktVon` is a Cognito sub. */
export type PositionsZuordnungEintrag = Omit<PositionsZuordnungDto, 'gemerktVon'> & {
  gemerktVon: string;
};

/** Belege part of `FinanzenStore`. Subs are Cognito subs; the routes turn them into member DTOs. */
export interface BelegeStore {
  /** Belege (with items) of the bookings dated in [von, bis] and all Rechnungssteller, for the Datenexport. */
  datenexportBelege(
    von: string,
    bis: string,
    tx?: Tx,
  ): Promise<
    Pick<DatenexportDaten, 'belege' | 'belegposten' | 'rechnungssteller' | 'belegEingaenge'>
  >;
  /** By name; archived ones only on request. */
  rechnungssteller(mitArchiv: boolean): Promise<RechnungsstellerDto[]>;
  /** Throws BuchungUngueltig when the name exists already (case-insensitive), RechnungsstellerArchiviert when only an archived one has it. Returns the id. */
  rechnungsstellerAnlegen(daten: RechnungsstellerEingabe): Promise<string>;
  /** False when it does not exist; throws BuchungUngueltig for a name that exists already. */
  rechnungsstellerAendern(id: string, daten: RechnungsstellerAenderung): Promise<boolean>;
  /**
   * What the Rechnungssteller offers for an incoming e-invoice: the Kategorie of the first Kategorie item of
   * its last booked (not reversed) Beleg and a booked Beleg with the same invoice number.
   */
  rechnungsstellerHistorie(
    id: string,
    fremdNummer: string | null,
  ): Promise<{ kategorieId: string | null; dublette: BelegDubletteDto | null }>;
  /** Stored position mappings of a Rechnungssteller for the list; `gemerktVon` is a Cognito sub. */
  zuordnungen(rechnungsstellerId: string): Promise<PositionsZuordnungEintrag[]>;
  /**
   * The mappings the prefill may use: Ware and Gebinde not archived and the Gebinde belongs to the Ware (the
   * Ware target carries the suggested Kategorie of its Warengruppe), Kategorie active.
   */
  zuordnungenFuerVorbelegung(rechnungsstellerId: string): Promise<PositionsZuordnung[]>;
  /** False when the mapping does not exist for this Rechnungssteller. Deletes for real (a setting). */
  zuordnungLoeschen(rechnungsstellerId: string, zuordnungId: string): Promise<boolean>;
  /** Drafts first, then booked Belege newest first, at most `limit` booked ones. */
  belege(abfrage: BelegeAbfrage & { limit: number }): Promise<BelegListeEintrag[]>;
  beleg(id: string): Promise<BelegDetailEintrag | undefined>;
  /** `eRechnung`: what the API read from the file of the draft (the client's data is never trusted). */
  entwurfAnlegen(
    daten: BelegEntwurfDaten,
    sub: string,
    eRechnung?: ERechnungAnhang,
  ): Promise<string>;
  entwurf(id: string): Promise<BelegEntwurfEintrag | undefined>;
  /**
   * `fehlt` when the draft does not exist (e.g. already booked), otherwise a status refusal
   * (only `entwurf` and `eingereicht` can be saved). `eRechnung` undefined: keep the stored one.
   */
  entwurfSpeichern(
    id: string,
    daten: BelegEntwurfDaten,
    eRechnung?: ERechnungAnhang,
  ): Promise<EntwurfAenderung>;
  /** Only an `entwurf` is deleted; a mail entry never (`fehlt`). */
  entwurfLoeschen(id: string): Promise<EntwurfAenderung>;
  /** New draft submitted by a member (status `eingereicht`). */
  einreichungAnlegen(
    daten: BelegEntwurfDaten,
    sub: string,
    idempotenzSchluessel: string,
    eRechnung?: ERechnungAnhang,
  ): Promise<{ id: string; wiederholt?: true }>;
  /** Id of the own submission already made with this key (retry); undefined when there is none. */
  einreichungZuSchluessel(sub: string, idempotenzSchluessel: string): Promise<string | undefined>;
  /** Rejects a submitted draft with a reason; 'nicht_eingereicht' when it is in another state. */
  entwurfVerwerfen(id: string, grund: string, sub: string): Promise<EinreichungAktion>;
  /** Withdraws an own submission while it is `eingereicht`; 'fehlt' for foreign or missing ones. */
  einreichungZurueckziehen(id: string, sub: string): Promise<EinreichungAktion>;
  /** Own submissions (open drafts, rejected, booked), newest first. */
  einreichungen(sub: string): Promise<EinreichungEintrag[]>;
  /** One own submission by draft id or Beleg id; undefined when missing or foreign. */
  einreichung(id: string, sub: string): Promise<EinreichungEintrag | undefined>;
  /** Submitter and amount of the submitted ones among these Belege (for the Erstattung push). */
  eingereichteBelege(belegIds: string[]): Promise<{ eingereichtVon: string; summeCent: number }[]>;
  /** The warnings before booking; undefined when the draft does not exist. */
  belegWarnungen(id: string): Promise<BelegWarnungDto[] | undefined>;
  /**
   * Books a draft in one transaction (number, Beleg, booking; the draft is deleted). Undefined when
   * the draft does not exist and the key is new. Throws BuchungUngueltig and BelegWarnungenOffen.
   */
  entwurfBuchen(
    id: string,
    eingabe: BelegBuchen,
    sub: string,
  ): Promise<BelegGebuchtDto | undefined>;
  /** New draft with the data and the file of a booked Beleg; undefined when it does not exist. */
  entwurfKopieren(belegId: string, sub: string): Promise<string | undefined>;
  /** Creates a draft with status `eingegangen` from a mail (created by `system:rechnungsmail`); returns its id. */
  eingangAnlegen(eingabe: EingangNeu): Promise<string>;
  /**
   * Drafts from mails: `offen` = `eingegangen`, `uebernommen` = taken over (`entwurf`), `verworfen` = discarded;
   * `gebucht` = the `gebucht` decisions (the draft is gone). Newest first.
   */
  posteingang(ansicht: PosteingangAnsicht): Promise<PosteingangEintrag[]>;
  /** One entry (any status) with its decisions, oldest first; undefined when the draft is no mail entry. */
  posteingangEintrag(id: string): Promise<
    | (PosteingangEintrag & {
        entscheidungen: PosteingangEntscheidungEintrag[];
        geschwister: PosteingangGeschwister[];
      })
    | undefined
  >;
  /** Number of entries with status `eingegangen`. */
  posteingangOffen(): Promise<number>;
  /** `eingegangen` -> `entwurf`; 'ohne_datei' for a mail without file (it can only be discarded). */
  posteingangUebernehmen(id: string, sub: string, jetzt: Date): Promise<PosteingangAktion>;
  /** `eingegangen` or an already taken over `entwurf` -> `verworfen` with a reason (a mail entry is never deleted). */
  posteingangVerwerfen(
    id: string,
    grund: string,
    sub: string,
    jetzt: Date,
  ): Promise<PosteingangAktion>;
  /** `verworfen` (mail entry) -> `eingegangen` with a reason. */
  posteingangWiederOeffnen(
    id: string,
    grund: string,
    sub: string,
    jetzt: Date,
  ): Promise<PosteingangAktion>;
  /** A draft of any status with this file (SHA-256), for the duplicate check of the mail job. */
  dateiAlsEntwurfVorhanden(sha256: string): Promise<{ id: string } | null>;
  /** Whether a draft or a decision exists for this raw mail (archive key). */
  mailVerarbeitet(mailSchluessel: string): Promise<boolean>;
  /** A booked, not reversed Beleg with this file. */
  dateiGebucht(sha256: string): Promise<{ id: string; nummer: string } | null>;
  /** The open Auslagen per member. */
  auslagen(): Promise<AuslageMitgliedEintrag[]>;
  /** All Warengruppen with their assigned and effective Kategorie. */
  warengruppenKategorien(): Promise<WarengruppeKategorieDto[]>;
  /**
   * Assigns (or removes, `null`) the Kategorie of a Warengruppe. False when the group does not exist;
   * throws BuchungUngueltig when the Konto is no active Aufwand Konto.
   */
  warengruppeKategorieSetzen(id: string, kategorieId: string | null): Promise<boolean>;
  /** Non-archived Waren with their Gebinde, deposit and suggested Kategorie, for the Beleg form. */
  belegWaren(): Promise<BelegWareDto[]>;
  /** Artikel names of booked, not reversed Kategorie items with the Kategorien used for them. */
  artikelVorschlaege(): Promise<ArtikelKategorieVorschlaege>;
  /** All Artikel with their Kategorien, number of booked Posten and latest booking. */
  artikel(): Promise<ArtikelDto[]>;
  /** Sets the default tax rate (Art) of an Artikel; false when it does not exist. */
  artikelSteuersatzArtSetzen(id: string, steuersatzArt: SteuersatzArt): Promise<boolean>;
  /** Creates an Artikel (Übernahme). A known name (`name_norm`) returns the existing id with `neu: false`, unchanged. */
  artikelAnlegen(
    daten: { name: string; steuersatzArt: SteuersatzArt },
    sub: string,
  ): Promise<{ id: string; neu: boolean }>;
  /** The tax rate periods, oldest first, with whether each may be deleted. */
  steuersatzZeitraeume(): Promise<SteuersatzZeitraumDto[]>;
  /** Adds a period; throws BuchungUngueltig when one with the same `ab` exists. Returns the id. */
  steuersatzZeitraumAnlegen(eingabe: SteuersatzZeitraumEingabe, sub: string): Promise<string>;
  /**
   * Deletes a period; false when it does not exist; throws BuchungUngueltig when a Beleg or a
   * Kassenabrechnung dates into it, or when it is the only one.
   */
  steuersatzZeitraumLoeschen(id: string): Promise<boolean>;
  /** Books the Sammelerstattung; throws BuchungUngueltig, e.g. for a Beleg that is not open. */
  erstatten(
    eingabe: ErstattungEingabe,
    sub: string,
    mitgliedName: string,
  ): Promise<ErstattungErgebnisDto>;
}

/** The parts of the journal store the Belege code builds on. */
export interface BelegeKern {
  einfuegen(tx: Tx, entwurf: BuchungsEntwurf): Promise<GebuchtErgebnis>;
  kontenMitBestand(
    q: Q,
    ids: string[],
  ): Promise<{ pruef: PruefKonto[]; bestand: BestandKonto[]; rows: FinKontoRow[] }>;
  bestandLaden(q: Q, rows: FinKontoRow[]): Promise<BestandKonto[]>;
  /** Retry on concurrency conflicts, see `finanzen.ts`. */
  wiederholen<T>(fn: () => Promise<T>): Promise<T>;
}

const gleicherName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const datenAusRow = (json: string): BelegEntwurfDaten =>
  belegEntwurfDatenSchema.parse(JSON.parse(json));

const mailAusJson = (json: string | null): BelegMail | null => {
  if (!json) return null;
  try {
    return JSON.parse(json) as BelegMail;
  } catch {
    return null;
  }
};

/** The sender as shown in the protocol: `Name <adresse>`, else the address. */
const absenderText = (m: BelegMail | null): string | null =>
  m ? (m.vonName && m.von ? `${m.vonName} <${m.von}>` : (m.vonName ?? m.von)) : null;

/** Whether this draft came from a mail (Rechnungs-Mail inbox). */
const istMailEintrag = (r: { mailSchluessel: string | null }) => r.mailSchluessel !== null;

export function createBelegeStore(db: Db, kern: BelegeKern): BelegeStore {
  const istDoppelt = (err: unknown): boolean => {
    const e = err as { code?: unknown; cause?: unknown } | null;
    return e?.code === '23505' || (e?.cause as { code?: unknown } | null)?.code === '23505';
  };

  /** WHERE part: the draft has one of the stati (rows without a status count as `entwurf`). */
  const statusIn = (erlaubt: readonly EntwurfStatus[]) =>
    erlaubt.includes('entwurf')
      ? or(isNull(finBelegEntwuerfe.status), inArray(finBelegEntwuerfe.status, [...erlaubt]))
      : inArray(finBelegEntwuerfe.status, [...erlaubt]);

  /** Why a conditional update of a draft changed nothing: it is gone, or its status forbids it. */
  const statusRefusal = async (
    id: string,
    erlaubt: readonly EntwurfStatus[],
  ): Promise<EntwurfAenderung> => {
    const [row] = await db
      .select({ status: finBelegEntwuerfe.status })
      .from(finBelegEntwuerfe)
      .where(eq(finBelegEntwuerfe.id, id));
    if (!row) return 'fehlt';
    const r = entwurfAenderung(row.status, erlaubt);
    return r === 'ok' ? 'fehlt' : r;
  };

  const stornierte = async (q: Q, buchungIds: string[]): Promise<Set<string>> => {
    if (buchungIds.length === 0) return new Set();
    const rows = await q
      .select({ stornoVon: finBuchungen.stornoVon })
      .from(finBuchungen)
      .where(inArray(finBuchungen.stornoVon, buchungIds));
    return new Set(rows.flatMap((r) => (r.stornoVon ? [r.stornoVon] : [])));
  };

  const buchungsdaten = async (q: Q, buchungIds: string[]): Promise<Map<string, string>> => {
    if (buchungIds.length === 0) return new Map();
    const rows = await q
      .select({ id: finBuchungen.id, datum: finBuchungen.datum })
      .from(finBuchungen)
      .where(inArray(finBuchungen.id, buchungIds));
    return new Map(rows.map((r) => [r.id, r.datum] as [string, string]));
  };

  const stellerNamen = async (q: Q): Promise<Map<string, string>> =>
    new Map(
      (await q.select().from(finRechnungssteller)).map((r) => [r.id, r.name] as [string, string]),
    );

  const zeitraeumeLaden = async (q: Q) =>
    (await q.select().from(finSteuersatzZeitraeume).orderBy(asc(finSteuersatzZeitraeume.ab))).map(
      (z) => ({ id: z.id, ab: z.ab, regel: z.regel, ermaessigt: z.ermaessigt }),
    );

  /**
   * Number of Belege and Kassenabrechnungen dated in a period, i.e. from its `ab` (open for the
   * oldest, which also covers earlier dates) until the next period's `ab`. A draft is not booked yet
   * and does not count.
   */
  const zeitraumBelegt = async (
    q: Q,
    zeitraeume: readonly { id: string; ab: string }[],
    id: string,
  ): Promise<number> => {
    const z = zeitraeume.find((x) => x.id === id);
    if (!z) return 0;
    const von =
      [...zeitraeume].sort((a, b) => a.ab.localeCompare(b.ab))[0]!.id === id ? null : z.ab;
    const bis = zeitraumEnde(zeitraeume, z.ab);
    const [belege, abrechnungen] = await Promise.all([
      q
        .select({ n: sql<number>`count(*)::int` })
        .from(finBelege)
        .where(
          and(
            von ? gte(finBelege.belegdatum, von) : undefined,
            bis ? lt(finBelege.belegdatum, bis) : undefined,
          ),
        ),
      q
        .select({ n: sql<number>`count(*)::int` })
        .from(finKassenabrechnungen)
        .where(
          and(
            von ? gte(finKassenabrechnungen.datum, von) : undefined,
            bis ? lt(finKassenabrechnungen.datum, bis) : undefined,
          ),
        ),
    ]);
    return (belege[0]?.n ?? 0) + (abrechnungen[0]?.n ?? 0);
  };

  const planKontext = async (
    q: Q,
    eingabe: BelegEntwurfDaten,
    eRechnung: ERechnung | null,
  ): Promise<BelegPlanKontext> => {
    const daten = belegVereinsPosten(eingabe);
    const { pruef, bestand, rows } = await kern.kontenMitBestand(q, belegKontoIds(eingabe));
    const art = new Map(rows.map((k) => [k.id, k.art]));
    const [steller] = daten.rechnungsstellerId
      ? await q
          .select()
          .from(finRechnungssteller)
          .where(eq(finRechnungssteller.id, daten.rechnungsstellerId))
      : [];
    const wareIds = [
      ...new Set(daten.posten.flatMap((p) => (p.art === 'ware' && p.wareId ? [p.wareId] : []))),
    ];
    const wareRows = wareIds.length
      ? await q.select().from(waren).where(inArray(waren.id, wareIds))
      : [];
    const verknuepft = wareIds.length
      ? await q
          .select({
            wareId: wareGebinde.wareId,
            gebindeId: wareGebinde.gebindeId,
            archiviert: gebinde.archiviert,
          })
          .from(wareGebinde)
          .innerJoin(gebinde, eq(gebinde.id, wareGebinde.gebindeId))
          .where(inArray(wareGebinde.wareId, wareIds))
      : [];
    return {
      eRechnung,
      zeitraeume: await zeitraeumeLaden(q),
      heute: datumBerlin(new Date()),
      konten: pruef.map((k) => ({ ...k, art: art.get(k.id)! })),
      bestand,
      rechnungssteller: steller,
      waren: wareRows.map((w) => ({
        id: w.id,
        name: w.name,
        archiviert: w.archiviert,
        gebinde: verknuepft
          .filter((v) => v.wareId === w.id)
          .map((v) => ({ id: v.gebindeId, archiviert: v.archiviert })),
      })),
    };
  };

  /** Warnings of a draft; `plan` gives the lines for the balance warnings when it is valid. */
  const warnungenFuer = async (
    q: Q,
    daten: BelegEntwurfDaten,
    eRechnung: ERechnung | null,
  ): Promise<BelegWarnungDto[]> => {
    const teilung = belegTeilung(daten, eRechnung);
    const vereinsSumme = daten.posten.length > 0 ? belegBerechnen(teilung.vereins).summe : null;
    // The invoice amount (club and private part) for the amount warnings; `gegenSumme` is what a Beleg stores.
    const summe = vereinsSumme === null ? null : vereinsSumme + teilung.privatCent;
    const gegenSumme =
      vereinsSumme === null
        ? null
        : vereinsSumme + (daten.zahlweg === 'auslage' ? 0 : teilung.privatCent);
    const kontext = await planKontext(q, daten, eRechnung);
    const plan = planeBeleg(daten, kontext);
    let saldo: string[] = [];
    if (plan.buchung) {
      const ids = [...new Set(plan.buchung.zeilen.map((z) => z.kontoId))];
      const rows = await q.select().from(finKonten).where(inArray(finKonten.id, ids));
      saldo = saldoWarnungen(plan.buchung.zeilen, await kern.bestandLaden(q, rows));
    }
    const gebucht = async (bedingung: SQL) => {
      const rows = await q
        .select({ buchungId: finBelege.buchungId })
        .from(finBelege)
        .where(bedingung);
      const storno = await stornierte(
        q,
        rows.map((r) => r.buchungId),
      );
      return rows.some((r) => !storno.has(r.buchungId));
    };
    const dateiDoppelt = daten.datei
      ? await gebucht(eq(finBelege.dateiSha256, daten.datei.sha256))
      : false;
    const belegDoppelt =
      daten.rechnungsstellerId && daten.belegdatum && gegenSumme !== null
        ? await gebucht(
            and(
              eq(finBelege.rechnungsstellerId, daten.rechnungsstellerId),
              eq(finBelege.belegdatum, daten.belegdatum),
              eq(finBelege.summeCent, gegenSumme),
            )!,
          )
        : false;
    const nummerDoppelt =
      daten.rechnungsstellerId && daten.fremdNummer
        ? await gebucht(
            and(
              eq(finBelege.rechnungsstellerId, daten.rechnungsstellerId),
              eq(finBelege.fremdNummer, daten.fremdNummer),
            )!,
          )
        : false;
    return belegWarnungenBilden({
      daten,
      summeCent: summe,
      heute: datumBerlin(new Date()),
      dateiDoppelt,
      belegDoppelt,
      nummerDoppelt,
      saldo,
      eRechnung,
    });
  };

  const gebuchtErgebnis = async (q: Q, row: FinBelegRow, wiederholt?: boolean) => {
    const [b] = await q
      .select({ seq: finBuchungen.seq })
      .from(finBuchungen)
      .where(eq(finBuchungen.id, row.buchungId));
    return {
      id: row.id,
      nummer: row.nummer,
      buchungId: row.buchungId,
      buchungSeq: b?.seq ?? 0,
      ...(wiederholt && { wiederholt }),
    } satisfies BelegGebuchtDto;
  };

  const belegVorhanden = async (q: Q, schluessel: string) => {
    const [row] = await q
      .select()
      .from(finBelege)
      .where(eq(finBelege.idempotenzSchluessel, schluessel));
    return row ? gebuchtErgebnis(q, row, true) : undefined;
  };

  /** Next number `B-YYYY-NNNN` of the year in `jetzt` (gapless: the counter row is written in the booking transaction). */
  const naechsteNummer = async (tx: Tx, jahr: number): Promise<string> => {
    const name = `beleg:${jahr}`;
    await sperreBeruehren(tx, `beleg-zaehler:${jahr}`);
    const [zeile] = await tx.select().from(finZaehler).where(eq(finZaehler.name, name));
    if (zeile) {
      await tx
        .update(finZaehler)
        .set({ wert: sql`${finZaehler.wert} + 1` })
        .where(eq(finZaehler.name, name));
      return belegNummer(jahr, zeile.wert + 1);
    }
    await tx.insert(finZaehler).values({ name, wert: 1, letzterHash: '' });
    return belegNummer(jahr, 1);
  };

  /**
   * Stores the position mappings of the booked items that ask for it (`zuordnungMerken`): the key always comes
   * from the e-invoice stored with the draft, never from the client. A Ware item stores Ware, Gebinde and the
   * factor (Gebinde per invoice unit, from the booked count and the invoiced quantity), a Kategorie item its
   * Artikel (by `name_norm` of the item text, created just before) and Kategorie. A new mapping replaces the
   * old one of the same key. Leergut items are never stored.
   */
  const zuordnungenMerken = async (
    tx: Tx,
    p: {
      belegId: string;
      sub: string;
      jetzt: Date;
      daten: BelegEntwurfDaten;
      postenTexte: readonly string[];
      eRechnung: ERechnung | null;
    },
  ) => {
    const { daten, eRechnung } = p;
    if (!eRechnung || !daten.rechnungsstellerId) return;
    type Neu = typeof finPositionsZuordnungen.$inferInsert;
    const jeSchluessel = new Map<string, Neu>();
    const artikelNamen = new Map<string, string>();
    daten.posten.forEach((posten, i) => {
      if (posten.art === 'leergut' || !posten.zuordnungMerken) return;
      if (posten.eRechnungPosition === undefined) return;
      const position = eRechnung.positionen[posten.eRechnungPosition];
      const schluessel = position && positionsSchluessel(position);
      if (!position || !schluessel) return;
      const basis = {
        id: randomUUID(),
        rechnungsstellerId: daten.rechnungsstellerId!,
        ...schluessel,
        text: position.text.trim().slice(0, 200) || p.postenTexte[i]!,
        belegId: p.belegId,
        gemerktVon: p.sub,
        gemerktAm: p.jetzt,
      };
      const key = `${schluessel.schluesselArt}\u0000${schluessel.schluessel}`;
      if (posten.art === 'ware') {
        if (!posten.wareId || !posten.gebindeId) return;
        jeSchluessel.set(key, {
          ...basis,
          ziel: 'ware',
          wareId: posten.wareId,
          gebindeId: posten.gebindeId,
          artikelId: null,
          kategorieId: posten.kategorieId ?? null,
        });
      } else {
        const name = p.postenTexte[i]!.trim();
        if (!name || !posten.kategorieId) return;
        const norm = artikelNameNorm(name);
        artikelNamen.set(key, norm);
        jeSchluessel.set(key, {
          ...basis,
          ziel: 'kategorie',
          wareId: null,
          gebindeId: null,
          artikelId: null,
          kategorieId: posten.kategorieId,
        });
      }
    });
    if (jeSchluessel.size === 0) return;
    const normen = [...new Set(artikelNamen.values())];
    const artikel = new Map(
      normen.length
        ? (
            await tx
              .select({ id: finArtikel.id, nameNorm: finArtikel.nameNorm })
              .from(finArtikel)
              .where(inArray(finArtikel.nameNorm, normen))
          ).map((a) => [a.nameNorm, a.id])
        : [],
    );
    for (const [key, werte] of jeSchluessel) {
      const norm = artikelNamen.get(key);
      if (norm !== undefined) {
        const artikelId = artikel.get(norm);
        if (!artikelId) continue;
        werte.artikelId = artikelId;
      }
      const aenderung = { ...werte, id: undefined };
      await tx
        .insert(finPositionsZuordnungen)
        .values(werte)
        .onConflictDoUpdate({
          target: [
            finPositionsZuordnungen.rechnungsstellerId,
            finPositionsZuordnungen.schluesselArt,
            finPositionsZuordnungen.schluessel,
          ],
          set: aenderung,
        });
    }
  };

  const entwurfBuchenTx = (id: string, eingabe: BelegBuchen, sub: string) =>
    kern.wiederholen(() =>
      db.transaction(async (tx) => {
        const schon = await belegVorhanden(tx, eingabe.idempotenzSchluessel);
        if (schon) return schon;
        const [entwurf] = await tx
          .select()
          .from(finBelegEntwuerfe)
          .where(eq(finBelegEntwuerfe.id, id));
        if (!entwurf) return undefined;
        if (entwurf.status === 'verworfen')
          throw new BuchungUngueltig(['Die Einreichung wurde verworfen.']);
        if (entwurf.status === 'eingegangen')
          throw new BuchungUngueltig([
            'Der Eingang ist noch nicht aus dem Posteingang übernommen.',
          ]);
        const eingabeDaten = datenAusRow(entwurf.daten);
        const eRechnung = eRechnungAusJson(entwurf.eRechnung);
        const plan = planeBeleg(eingabeDaten, await planKontext(tx, eingabeDaten, eRechnung));
        if (!plan.buchung) throw new BuchungUngueltig(plan.fehler);
        // From here on the club part: the private items of a Teilübernahme are not booked.
        const daten = plan.buchung.daten;
        const offen = (await warnungenFuer(tx, eingabeDaten, eRechnung)).filter(
          (w) => !eingabe.bestaetigt.includes(w.code),
        );
        if (offen.length > 0) throw new BelegWarnungenOffen(offen);
        const jetzt = new Date();
        const nummer = await naechsteNummer(tx, Number(datumBerlin(jetzt).slice(0, 4)));
        const belegId = randomUUID();
        const gebucht = await kern.einfuegen(tx, {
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
        await tx.insert(finBelege).values({
          id: belegId,
          nummer,
          rechnungsstellerId: daten.rechnungsstellerId!,
          belegdatum: daten.belegdatum!,
          modus: daten.modus,
          zahlweg: daten.zahlweg!,
          bezahldatum: daten.zahlweg === 'auslage' ? null : daten.bezahldatum,
          mitgliedId: daten.zahlweg === 'auslage' ? daten.mitgliedId : null,
          eigenbelegBegruendung: daten.datei ? null : daten.eigenbelegBegruendung,
          dateiSha256: daten.datei?.sha256 ?? null,
          dateiSchluessel: daten.datei?.schluessel ?? null,
          dateiTyp: daten.datei?.typ ?? null,
          dateiName: daten.datei?.name ?? null,
          summeCent: plan.buchung.summeCent,
          buchungId: gebucht.id,
          idempotenzSchluessel: eingabe.idempotenzSchluessel,
          erstelltVon: sub,
          erstelltAm: jetzt,
          // A submitted draft: keep who submitted it, when and which amount they stated.
          eingereichtVon: entwurf.eingereichtVon,
          eingereichtAm: entwurf.eingereichtAm,
          eingereichtBetragCent: daten.eingereichtBetragCent,
          fremdNummer: daten.fremdNummer?.trim() || null,
          eRechnung: daten.datei ? entwurf.eRechnung : null,
          eRechnungPruefung: daten.datei ? entwurf.eRechnungPruefung : null,
          privat: plan.buchung.privat ? JSON.stringify(plan.buchung.privat) : null,
        });
        const rechnung = belegBerechnen(daten);
        await tx.insert(finBelegposten).values(
          daten.posten.map((p, i) => ({
            belegId,
            pos: i + 1,
            art: p.art,
            kategorieId: p.art === 'leergut' ? PFAND_KONTO_ID : p.kategorieId!,
            wareId: p.art === 'ware' ? p.wareId : null,
            gebindeId: p.art === 'ware' ? p.gebindeId : null,
            pfandCent: p.art === 'ware' ? p.pfandCent : null,
            pfandBetragCent:
              p.art === 'ware' && p.pfandCent !== null ? rechnung.pfandBetraege[i]! : null,
            text: plan.buchung!.postenTexte[i]!,
            anzahlMilli: p.anzahlMilli,
            // A Gesamtpreis line stores the rounded unit price; the amount is the Gesamtpreis itself.
            einzelpreisCent:
              p.art !== 'leergut' && p.gesamtCent != null
                ? einzelpreisAusGesamt(p.gesamtCent, p.anzahlMilli)
                : p.einzelpreisCent,
            gesamtCent: p.art !== 'leergut' ? (p.gesamtCent ?? null) : null,
            steuersatz: p.steuersatz,
            betragCent: rechnung.postenBetraege[i]!,
          })),
        );
        const korrekturen = daten.korrekturen.filter(
          (k) => k.nettoCent !== 0 || k.steuerCent !== 0,
        );
        if (korrekturen.length > 0)
          await tx.insert(finBelegKorrekturen).values(korrekturen.map((k) => ({ belegId, ...k })));
        // Artikel names booked for the first time become Artikel with the tax rate of their item.
        const neueArtikel = new Map<
          string,
          { name: string; steuersatz: number; art: SteuersatzArt | null }
        >();
        const zeitraum = steuersatzZeitraumAm(await zeitraeumeLaden(tx), daten.belegdatum!);
        daten.posten.forEach((p, i) => {
          const name = plan.buchung!.postenTexte[i]!.trim();
          const schluessel = artikelNameNorm(name);
          if (p.art === 'kategorie' && name !== '' && !neueArtikel.has(schluessel))
            neueArtikel.set(schluessel, {
              name,
              steuersatz: p.steuersatz,
              art: zeitraum ? steuersatzArtVon(p.steuersatz, zeitraum) : null,
            });
        });
        if (neueArtikel.size > 0) {
          const bekannt = new Set(
            (
              await tx
                .select({ nameNorm: finArtikel.nameNorm })
                .from(finArtikel)
                .where(inArray(finArtikel.nameNorm, [...neueArtikel.keys()]))
            ).map((a) => a.nameNorm),
          );
          const fehlend = [...neueArtikel].filter(([schluessel]) => !bekannt.has(schluessel));
          if (fehlend.length > 0)
            await tx
              .insert(finArtikel)
              .values(
                fehlend.map(([nameNorm, a]) => ({
                  id: randomUUID(),
                  name: a.name,
                  nameNorm,
                  // Legacy NOT NULL column, never read; the default is the Art.
                  steuersatz: a.steuersatz,
                  steuersatzArt: a.art,
                  erstelltAm: jetzt,
                  erstelltVon: sub,
                })),
              )
              .onConflictDoNothing();
        }
        await zuordnungenMerken(tx, {
          belegId,
          sub,
          jetzt,
          daten,
          postenTexte: plan.buchung.postenTexte,
          eRechnung: daten.datei ? eRechnung : null,
        });
        await tx.delete(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
        // A draft from the Rechnungs-Mail inbox leaves its trace: the protocol says which Beleg it became.
        if (istMailEintrag(entwurf)) {
          const mail = mailAusJson(entwurf.mail);
          await tx.insert(finBelegEingangEntscheidungen).values({
            id: randomUUID(),
            entwurfId: id,
            entscheidung: 'gebucht',
            grund: null,
            von: sub,
            am: jetzt,
            dateiSha256: entwurf.dateiSha256,
            dateiSchluessel: entwurf.dateiSchluessel,
            mailSchluessel: entwurf.mailSchluessel,
            absender: absenderText(mail),
            betreff: mail?.betreff ?? null,
            eingang: mail ? new Date(mail.eingang) : null,
            belegId,
          });
        }
        // The route sends the push `belege.status` (gebucht) to `eingereichtVon` after this returns.
        return { id: belegId, nummer, buchungId: gebucht.id, buchungSeq: gebucht.seq };
      }),
    );

  const entwurfEintrag = (r: typeof finBelegEntwuerfe.$inferSelect): BelegEntwurfEintrag => ({
    id: r.id,
    daten: datenAusRow(r.daten),
    status: r.status ?? 'entwurf',
    eingereichtVon: r.eingereichtVon,
    eingereichtAm: r.eingereichtAm?.toISOString() ?? null,
    verworfenGrund: r.verworfenGrund,
    erstelltVon: r.erstelltVon,
    erstelltAm: r.erstelltAm.toISOString(),
    geaendertAm: r.geaendertAm.toISOString(),
    eRechnung: eRechnungAusJson(r.eRechnung),
    eRechnungPruefung: pruefungAusJson(r.eRechnungPruefung),
    posteingang: r.mailSchluessel !== null,
  });

  const dateiSpalten = (daten: BelegEntwurfDaten) => ({
    dateiSha256: daten.datei?.sha256 ?? null,
    dateiSchluessel: daten.datei?.schluessel ?? null,
    dateiTyp: daten.datei?.typ ?? null,
    dateiName: daten.datei?.name ?? null,
  });

  /** All booked Belege of Zahlweg Auslage plus the Erstattungen, for the open Auslagen. */
  const auslageDaten = async (q: Q, mitgliedId?: string) => {
    const belege = await q
      .select({ beleg: finBelege, steller: finRechnungssteller.name })
      .from(finBelege)
      .innerJoin(finRechnungssteller, eq(finRechnungssteller.id, finBelege.rechnungsstellerId))
      .where(
        mitgliedId
          ? and(eq(finBelege.zahlweg, 'auslage'), eq(finBelege.mitgliedId, mitgliedId))
          : eq(finBelege.zahlweg, 'auslage'),
      )
      .orderBy(asc(finBelege.belegdatum), asc(finBelege.nummer));
    const belegIds = belege.map((b) => b.beleg.id);
    const links =
      belegIds.length === 0
        ? []
        : await q
            .select({
              erstattungId: finErstattungBelege.erstattungId,
              belegId: finErstattungBelege.belegId,
              buchungId: finErstattungen.buchungId,
            })
            .from(finErstattungBelege)
            .innerJoin(finErstattungen, eq(finErstattungen.id, finErstattungBelege.erstattungId))
            .where(inArray(finErstattungBelege.belegId, belegIds));
    const storno = await stornierte(q, [
      ...belege.map((b) => b.beleg.buchungId),
      ...links.map((l) => l.buchungId),
    ]);
    const jeErstattung = new Map<string, { buchungId: string; belegIds: string[] }>();
    for (const l of links) {
      const e = jeErstattung.get(l.erstattungId) ?? { buchungId: l.buchungId, belegIds: [] };
      e.belegIds.push(l.belegId);
      jeErstattung.set(l.erstattungId, e);
    }
    const eintraege: AuslageBelegEintrag[] = belege.map(({ beleg, steller }) => ({
      id: beleg.id,
      mitgliedId: beleg.mitgliedId,
      zahlweg: beleg.zahlweg,
      summeCent: beleg.summeCent,
      buchungId: beleg.buchungId,
      nummer: beleg.nummer,
      rechnungssteller: steller,
      belegdatum: beleg.belegdatum,
    }));
    return offeneAuslagen(eintraege, [...jeErstattung.values()], storno);
  };

  const erstattenTx = (eingabe: ErstattungEingabe, sub: string, mitgliedName: string) =>
    kern.wiederholen(() =>
      db.transaction(async (tx) => {
        const vorher = async () => {
          const [row] = await tx
            .select({
              id: finErstattungen.id,
              buchungId: finErstattungen.buchungId,
              summeCent: finErstattungen.summeCent,
              seq: finBuchungen.seq,
            })
            .from(finErstattungen)
            .innerJoin(finBuchungen, eq(finBuchungen.id, finErstattungen.buchungId))
            .where(eq(finErstattungen.idempotenzSchluessel, eingabe.idempotenzSchluessel));
          return row
            ? ({
                id: row.id,
                buchungId: row.buchungId,
                buchungSeq: row.seq,
                summeCent: row.summeCent,
                wiederholt: true,
              } satisfies ErstattungErgebnisDto)
            : undefined;
        };
        const schon = await vorher();
        if (schon) return schon;
        // Two Erstattungen of the same member must not cover the same Beleg.
        await sperreBeruehren(tx, `erstattung:${eingabe.mitgliedId}`);
        const offen = (await auslageDaten(tx, eingabe.mitgliedId)).flatMap((m) => m.belege);
        const ids = [AUSLAGEN_KONTO_ID, eingabe.zahlweg === 'bar' ? eingabe.fachId! : 'bank'];
        const { pruef, bestand, rows } = await kern.kontenMitBestand(tx, ids);
        const art = new Map(rows.map((k) => [k.id, k.art]));
        const plan = planeErstattung(eingabe, {
          konten: pruef.map((k) => ({ ...k, art: art.get(k.id)! })),
          bestand,
          offen,
          mitgliedName,
        });
        if (plan.fehler.length > 0) throw new BuchungUngueltig(plan.fehler);
        const erstattungId = randomUUID();
        const gebucht = await kern.einfuegen(tx, {
          datum: eingabe.datum,
          text: plan.text,
          quelleTyp: 'erstattung',
          datumVerschiebbar: true,
          quelleId: erstattungId,
          eventId: null,
          stornoVon: null,
          erstelltVon: sub,
          zeilen: plan.zeilen,
        });
        await tx.insert(finErstattungen).values({
          id: erstattungId,
          mitgliedId: eingabe.mitgliedId,
          datum: eingabe.datum,
          zahlweg: eingabe.zahlweg,
          summeCent: plan.summeCent,
          buchungId: gebucht.id,
          idempotenzSchluessel: eingabe.idempotenzSchluessel,
          erstelltVon: sub,
          erstelltAm: new Date(),
        });
        await tx
          .insert(finErstattungBelege)
          .values([...new Set(eingabe.belegIds)].map((belegId) => ({ erstattungId, belegId })));
        return {
          id: erstattungId,
          buchungId: gebucht.id,
          buchungSeq: gebucht.seq,
          summeCent: plan.summeCent,
        } satisfies ErstattungErgebnisDto;
      }),
    );

  const dateiAus = (r: {
    dateiSha256: string | null;
    dateiSchluessel: string | null;
    dateiTyp: string | null;
    dateiName: string | null;
  }): BelegDatei | null =>
    r.dateiSha256 && r.dateiSchluessel && r.dateiTyp && r.dateiName
      ? ({
          sha256: r.dateiSha256,
          schluessel: r.dateiSchluessel,
          typ: r.dateiTyp,
          name: r.dateiName,
        } as BelegDatei)
      : null;

  /** The own submissions: drafts still in the review plus the booked Belege that came from members. */
  const einreichungenAus = async (sub: string, id?: string): Promise<EinreichungEintrag[]> => {
    const namen = await stellerNamen(db);
    const entwuerfe = await db
      .select()
      .from(finBelegEntwuerfe)
      .where(
        and(
          eq(finBelegEntwuerfe.eingereichtVon, sub),
          id ? eq(finBelegEntwuerfe.id, id) : undefined,
        ),
      );
    const eintraege: EinreichungEintrag[] = entwuerfe.map((e) => {
      const d = datenAusRow(e.daten);
      return {
        id: e.id,
        status: einreichungStatus({ entwurfStatus: e.status ?? 'entwurf', beleg: null }),
        belegdatum: d.belegdatum,
        betragCent: d.eingereichtBetragCent,
        rechnungssteller: d.rechnungsstellerId
          ? (namen.get(d.rechnungsstellerId) ?? null)
          : (d.rechnungsstellerName ?? null),
        notiz: d.notiz,
        verworfenGrund: e.verworfenGrund,
        belegNummer: null,
        eingereichtAm: e.eingereichtAm?.toISOString() ?? null,
        gebuchtCent: null,
        gebuchtVon: null,
        datei: d.datei,
        eRechnung: eRechnungAusJson(e.eRechnung),
        eRechnungPruefung: pruefungAusJson(e.eRechnungPruefung),
        posten: d.posten.map((p) => ({
          kategorieId: 'kategorieId' in p ? (p.kategorieId ?? null) : null,
          text: 'text' in p ? p.text : '',
          betragCent: postenBetrag(p),
          steuersatz: p.steuersatz,
          wareId: p.art === 'ware' ? (p.wareId ?? null) : null,
          gebindeId: p.art === 'ware' ? (p.gebindeId ?? null) : null,
          anzahlMilli: p.art === 'ware' ? p.anzahlMilli : null,
        })),
      };
    });
    const belege = await db
      .select()
      .from(finBelege)
      .where(and(eq(finBelege.eingereichtVon, sub), id ? eq(finBelege.id, id) : undefined));
    if (belege.length > 0) {
      const postenRows = await db
        .select()
        .from(finBelegposten)
        .where(
          inArray(
            finBelegposten.belegId,
            belege.map((b) => b.id),
          ),
        )
        .orderBy(asc(finBelegposten.pos));
      const links = await db
        .select({
          belegId: finErstattungBelege.belegId,
          buchungId: finErstattungen.buchungId,
        })
        .from(finErstattungBelege)
        .innerJoin(finErstattungen, eq(finErstattungen.id, finErstattungBelege.erstattungId))
        .where(
          inArray(
            finErstattungBelege.belegId,
            belege.map((b) => b.id),
          ),
        );
      const storno = await stornierte(db, [
        ...belege.map((b) => b.buchungId),
        ...links.map((l) => l.buchungId),
      ]);
      for (const b of belege)
        eintraege.push({
          id: b.id,
          status: einreichungStatus({
            entwurfStatus: null,
            beleg: {
              storniert: storno.has(b.buchungId),
              erstattet: links.some((l) => l.belegId === b.id && !storno.has(l.buchungId)),
            },
          }),
          belegdatum: b.belegdatum,
          betragCent: b.eingereichtBetragCent ?? b.summeCent,
          rechnungssteller: namen.get(b.rechnungsstellerId) ?? null,
          notiz: null,
          verworfenGrund: null,
          belegNummer: b.nummer,
          eingereichtAm: b.eingereichtAm?.toISOString() ?? null,
          gebuchtCent: b.summeCent,
          gebuchtVon: b.erstelltVon,
          datei: dateiAus(b),
          eRechnung: eRechnungAusJson(b.eRechnung),
          eRechnungPruefung: pruefungAusJson(b.eRechnungPruefung),
          posten: postenRows
            .filter((p) => p.belegId === b.id)
            .map((p) => ({
              kategorieId: p.kategorieId,
              text: p.text,
              betragCent: p.betragCent,
              steuersatz: p.steuersatz,
              wareId: p.art === 'ware' ? p.wareId : null,
              gebindeId: p.art === 'ware' ? p.gebindeId : null,
              anzahlMilli: p.art === 'ware' ? p.anzahlMilli : null,
            })),
        });
    }
    return eintraege.sort((a, b) => (b.eingereichtAm ?? '').localeCompare(a.eingereichtAm ?? ''));
  };

  const posteingangEintrag = (
    r: typeof finBelegEntwuerfe.$inferSelect,
    zusatz: Pick<PosteingangEintrag, 'anhangNr' | 'anhaengeGesamt' | 'doppelteNummer'>,
  ): PosteingangEintrag => ({
    id: r.id,
    status: r.status ?? 'entwurf',
    daten: datenAusRow(r.daten),
    mail: mailAusJson(r.mail),
    mailSchluessel: r.mailSchluessel,
    eRechnung: eRechnungAusJson(r.eRechnung),
    eRechnungPruefung: pruefungAusJson(r.eRechnungPruefung),
    erstelltAm: r.erstelltAm.toISOString(),
    verworfenGrund: r.verworfenGrund,
    verworfenAm: r.verworfenAm?.toISOString() ?? null,
    gebucht: null,
    ...zusatz,
  });

  /** All drafts from mails and the `gebucht` decisions: the base of the Posteingang views. */
  const posteingangBasis = async () => {
    const [entwuerfe, gebucht] = await Promise.all([
      db.select().from(finBelegEntwuerfe).where(isNotNull(finBelegEntwuerfe.mailSchluessel)),
      db
        .select()
        .from(finBelegEingangEntscheidungen)
        .where(eq(finBelegEingangEntscheidungen.entscheidung, 'gebucht')),
    ]);
    return { entwuerfe, gebucht };
  };
  type PosteingangBasis = Awaited<ReturnType<typeof posteingangBasis>>;

  /** Position and number of the entries of one mail, sorted by id (booked ones count, they are siblings too). */
  const anhangZaehlung = (basis: PosteingangBasis, mailSchluessel: string | null, id: string) => {
    if (!mailSchluessel) return { anhangNr: null, anhaengeGesamt: null };
    const ids = [
      ...basis.entwuerfe.filter((e) => e.mailSchluessel === mailSchluessel).map((e) => e.id),
      ...basis.gebucht.filter((e) => e.mailSchluessel === mailSchluessel).map((e) => e.entwurfId),
    ].sort();
    const i = ids.indexOf(id);
    return { anhangNr: i < 0 ? null : i + 1, anhaengeGesamt: ids.length };
  };

  /**
   * Known invoice numbers of the entries with an e-invoice: a booked, not reversed Beleg of the same seller with
   * that `fremd_nummer`, else another open entry (`eingegangen`/`entwurf`) with the same seller and number.
   */
  const doppelteNummern = async (
    basis: PosteingangBasis,
    ziele: (typeof finBelegEntwuerfe.$inferSelect)[],
  ): Promise<Map<string, PosteingangDoppelteNummerDto>> => {
    const treffer = new Map<string, PosteingangDoppelteNummerDto>();
    const mitNummer = ziele.flatMap((z) => {
      const m = eRechnungAusJson(z.eRechnung);
      return m && rechnungsnummerNormalisieren(m.nummer) ? [{ z, m }] : [];
    });
    if (mitNummer.length === 0) return treffer;
    const [steller, belegRows] = await Promise.all([
      db.select().from(finRechnungssteller),
      db
        .select({
          id: finBelege.id,
          nummer: finBelege.nummer,
          fremdNummer: finBelege.fremdNummer,
          rechnungsstellerId: finBelege.rechnungsstellerId,
          buchungId: finBelege.buchungId,
        })
        .from(finBelege)
        .where(isNotNull(finBelege.fremdNummer)),
    ]);
    const storno = await stornierte(
      db,
      belegRows.map((b) => b.buchungId),
    );
    const belege = belegRows.filter((b) => !storno.has(b.buchungId));
    const offen = basis.entwuerfe.flatMap((e) => {
      const m = eRechnungAusJson(e.eRechnung);
      return m && ['eingegangen', 'entwurf', null].includes(e.status) ? [{ e, m }] : [];
    });
    for (const { z, m } of mitNummer) {
      const nummer = rechnungsnummerNormalisieren(m.nummer);
      const beleg = belege.find((b) => {
        if (rechnungsnummerNormalisieren(b.fremdNummer) !== nummer) return false;
        const rs = steller.find((x) => x.id === b.rechnungsstellerId);
        return (
          !!rs &&
          verkaeuferGleich(m.verkaeufer, {
            name: rs.name,
            ustIdNr: rs.ustId,
            steuernummer: rs.steuernummer,
          })
        );
      });
      if (beleg) {
        treffer.set(z.id, { art: 'beleg', belegId: beleg.id, nummer: beleg.nummer });
        continue;
      }
      const anderer = offen.find(
        (o) =>
          o.e.id !== z.id &&
          rechnungsnummerNormalisieren(o.m.nummer) === nummer &&
          verkaeuferGleich(m.verkaeufer, o.m.verkaeufer),
      );
      if (anderer) treffer.set(z.id, { art: 'eingang', id: anderer.e.id });
    }
    return treffer;
  };

  /** A booked entry of the Posteingang from its `gebucht` decision and the Beleg. */
  const gebuchterEintrag = (
    e: typeof finBelegEingangEntscheidungen.$inferSelect,
    b: FinBelegRow,
    lieferant: string,
  ): PosteingangEintrag => ({
    id: e.entwurfId,
    status: 'gebucht',
    daten: belegEntwurfDatenSchema.parse({}),
    mail: null,
    mailSchluessel: e.mailSchluessel,
    eRechnung: null,
    eRechnungPruefung: null,
    erstelltAm: (e.eingang ?? e.am).toISOString(),
    verworfenGrund: null,
    verworfenAm: null,
    anhangNr: null,
    anhaengeGesamt: null,
    doppelteNummer: null,
    gebucht: {
      belegId: b.id,
      belegNummer: b.nummer,
      am: e.am.toISOString(),
      von: e.von,
      absender: e.absender,
      betreff: e.betreff,
      eingang: e.eingang?.toISOString() ?? null,
      dateiName: b.dateiName,
      lieferant,
      betragCent: b.summeCent,
      rechnungsdatum: b.belegdatum,
      pruefstufe: pruefungAusJson(b.eRechnungPruefung)?.stufe ?? null,
    },
  });

  /**
   * Status change of a mail entry plus its protocol line in one transaction. The update is conditional on the
   * previous status, so two people deciding at the same time cannot both win.
   */
  const posteingangWechsel = (
    id: string,
    sub: string,
    jetzt: Date,
    von: EntwurfStatus[],
    nach: EntwurfStatus,
    entscheidung: PosteingangEntscheidung,
    grund: string | null,
  ): Promise<PosteingangAktion> =>
    kern.wiederholen(() =>
      db.transaction(async (tx) => {
        const [row] = await tx.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
        if (!row || !istMailEintrag(row)) return 'fehlt';
        if (!von.includes(row.status ?? 'entwurf')) return 'falscher_status';
        if (entscheidung === 'uebernommen' && !row.dateiSchluessel) return 'ohne_datei';
        const verwerfen = nach === 'verworfen';
        const rows = await tx
          .update(finBelegEntwuerfe)
          .set({
            status: nach,
            geaendertAm: jetzt,
            // A reopened entry shows no stale reason; the protocol keeps all of them.
            verworfenGrund: verwerfen ? grund : null,
            verworfenVon: verwerfen ? sub : null,
            verworfenAm: verwerfen ? jetzt : null,
          })
          .where(and(eq(finBelegEntwuerfe.id, id), inArray(finBelegEntwuerfe.status, von)))
          .returning({ id: finBelegEntwuerfe.id });
        if (rows.length === 0) return 'falscher_status';
        const mail = mailAusJson(row.mail);
        await tx.insert(finBelegEingangEntscheidungen).values({
          id: randomUUID(),
          entwurfId: id,
          entscheidung,
          grund,
          von: sub,
          am: jetzt,
          dateiSha256: row.dateiSha256,
          dateiSchluessel: row.dateiSchluessel,
          mailSchluessel: row.mailSchluessel,
          absender: absenderText(mail),
          betreff: mail?.betreff ?? null,
          eingang: mail ? new Date(mail.eingang) : null,
        });
        return 'ok';
      }),
    );

  const store: BelegeStore = {
    async datenexportBelege(von, bis, tx) {
      const q: Q = tx ?? db;
      const imZeitraum = and(gte(finBuchungen.datum, von), lte(finBuchungen.datum, bis));
      const [belege, posten, steller, eingaenge] = await Promise.all([
        q
          .select({ b: finBelege })
          .from(finBelege)
          .innerJoin(finBuchungen, eq(finBuchungen.id, finBelege.buchungId))
          .where(imZeitraum)
          .orderBy(asc(finBelege.nummer)),
        q
          .select({ p: finBelegposten })
          .from(finBelegposten)
          .innerJoin(finBelege, eq(finBelege.id, finBelegposten.belegId))
          .innerJoin(finBuchungen, eq(finBuchungen.id, finBelege.buchungId))
          .where(imZeitraum)
          .orderBy(asc(finBelege.nummer), asc(finBelegposten.pos)),
        q.select().from(finRechnungssteller).orderBy(asc(finRechnungssteller.name)),
        q
          .select()
          .from(finBelegEingangEntscheidungen)
          .orderBy(asc(finBelegEingangEntscheidungen.am)),
      ]);
      const belegIds = [...new Set(eingaenge.flatMap((e) => (e.belegId ? [e.belegId] : [])))];
      const nummern = new Map(
        belegIds.length === 0
          ? []
          : (
              await q
                .select({ id: finBelege.id, nummer: finBelege.nummer })
                .from(finBelege)
                .where(inArray(finBelege.id, belegIds))
            ).map((b) => [b.id, b.nummer] as const),
      );
      return {
        belegEingaenge: eingaenge
          .filter((e) => datumBerlin(e.am) >= von && datumBerlin(e.am) <= bis)
          .map((e) => ({
            id: e.id,
            entwurfId: e.entwurfId,
            entscheidung: e.entscheidung,
            grund: e.grund,
            von: e.von,
            am: e.am.toISOString(),
            dateiSha256: e.dateiSha256,
            dateiSchluessel: e.dateiSchluessel,
            mailSchluessel: e.mailSchluessel,
            absender: e.absender,
            betreff: e.betreff,
            eingang: e.eingang?.toISOString() ?? null,
            belegId: e.belegId,
            belegNummer: e.belegId ? (nummern.get(e.belegId) ?? null) : null,
          })),
        belege: belege.map(({ b }) => ({
          id: b.id,
          nummer: b.nummer,
          rechnungsstellerId: b.rechnungsstellerId,
          belegdatum: b.belegdatum,
          modus: b.modus,
          zahlweg: b.zahlweg,
          bezahldatum: b.bezahldatum,
          mitgliedId: b.mitgliedId,
          eigenbelegBegruendung: b.eigenbelegBegruendung,
          dateiSha256: b.dateiSha256,
          dateiSchluessel: b.dateiSchluessel,
          dateiTyp: b.dateiTyp,
          dateiName: b.dateiName,
          summeCent: b.summeCent,
          buchungId: b.buchungId,
          erstelltVon: b.erstelltVon,
          erstelltAm: b.erstelltAm.toISOString(),
          fremdNummer: b.fremdNummer,
          privatCent: privatAusJson(b.privat)?.privatCent ?? null,
          eRechnungPruefung: pruefungAusJson(b.eRechnungPruefung)?.stufe ?? null,
        })),
        belegposten: posten.map(({ p }) => ({
          belegId: p.belegId,
          pos: p.pos,
          kategorieId: p.kategorieId,
          art: p.art ?? 'kategorie',
          text: p.text,
          anzahlMilli: p.anzahlMilli,
          einzelpreisCent: p.einzelpreisCent,
          steuersatz: p.steuersatz,
          betragCent: p.betragCent,
          gesamtCent: p.gesamtCent,
          pfandCent: p.pfandCent,
          pfandBetragCent: p.pfandBetragCent,
        })),
        rechnungssteller: steller.map((r) => ({
          id: r.id,
          name: r.name,
          archiviert: r.archiviert,
          ustId: r.ustId,
          steuernummer: r.steuernummer,
        })),
      };
    },

    async rechnungssteller(mitArchiv) {
      const [rows, zuletzt, anzahl] = await Promise.all([
        db.select().from(finRechnungssteller).orderBy(asc(finRechnungssteller.name)),
        db
          .select({
            id: finBelege.rechnungsstellerId,
            zuletzt: sql<string | null>`max(${finBelege.erstelltAm})`,
          })
          .from(finBelege)
          .groupBy(finBelege.rechnungsstellerId),
        db
          .select({
            id: finPositionsZuordnungen.rechnungsstellerId,
            n: sql<number>`count(*)::int`,
          })
          .from(finPositionsZuordnungen)
          .groupBy(finPositionsZuordnungen.rechnungsstellerId),
      ]);
      const anzahlJe = new Map(anzahl.map((a) => [a.id, a.n]));
      const am = new Map(
        zuletzt.map((z) => [z.id, z.zuletzt ? new Date(z.zuletzt).toISOString() : null]),
      );
      return rows
        .filter((r) => mitArchiv || !r.archiviert)
        .map((r) => ({
          ...r,
          zuletztAm: am.get(r.id) ?? null,
          zuordnungAnzahl: anzahlJe.get(r.id) ?? 0,
        }));
    },

    async zuordnungen(rechnungsstellerId) {
      const rows = await db
        .select({
          z: finPositionsZuordnungen,
          wareName: waren.name,
          artikelName: finArtikel.name,
          kategorieName: finKonten.name,
          belegNummer: finBelege.nummer,
        })
        .from(finPositionsZuordnungen)
        .leftJoin(waren, eq(waren.id, finPositionsZuordnungen.wareId))
        .leftJoin(finArtikel, eq(finArtikel.id, finPositionsZuordnungen.artikelId))
        .leftJoin(finKonten, eq(finKonten.id, finPositionsZuordnungen.kategorieId))
        .leftJoin(finBelege, eq(finBelege.id, finPositionsZuordnungen.belegId))
        .where(eq(finPositionsZuordnungen.rechnungsstellerId, rechnungsstellerId))
        .orderBy(asc(finPositionsZuordnungen.text));
      const alle = (await db.select().from(gebinde)) as Gebinde[];
      return rows.map(({ z, wareName, artikelName, kategorieName, belegNummer }) => ({
        id: z.id,
        schluesselArt: z.schluesselArt,
        schluessel: z.schluessel,
        text: z.text,
        ziel:
          z.ziel === 'ware'
            ? {
                art: 'ware' as const,
                wareId: z.wareId!,
                wareName: wareName ?? '',
                gebindeId: z.gebindeId!,
                gebindeBezeichnung: (() => {
                  const g = alle.find((x) => x.id === z.gebindeId);
                  return g ? gebindeBezeichnung(g, alle) : '';
                })(),
              }
            : {
                art: 'kategorie' as const,
                artikel: artikelName ?? '',
                kategorieId: z.kategorieId!,
                kategorieName: kategorieName ?? '',
              },
        gemerktAm: z.gemerktAm.toISOString(),
        gemerktVon: z.gemerktVon,
        belegId: z.belegId,
        belegNummer: belegNummer ?? null,
      }));
    },

    async zuordnungenFuerVorbelegung(rechnungsstellerId) {
      const [rows, gruppen, verknuepft, aktiveGebinde, konten, artikel] = await Promise.all([
        db
          .select()
          .from(finPositionsZuordnungen)
          .where(eq(finPositionsZuordnungen.rechnungsstellerId, rechnungsstellerId)),
        db.select().from(warengruppen),
        db.select().from(wareGebinde),
        db.select().from(gebinde).where(eq(gebinde.archiviert, false)),
        db.select().from(finKonten).where(eq(finKonten.archiviert, false)),
        db.select().from(finArtikel),
      ]);
      const gebindeOk = new Set(aktiveGebinde.map((g) => g.id));
      const kontoOk = new Set(konten.filter((k) => k.art === 'aufwand').map((k) => k.id));
      const artikelName = new Map(artikel.map((a) => [a.id, a.name]));
      const wareRows = new Map(
        (await db.select().from(waren).where(eq(waren.archiviert, false))).map((w) => [w.id, w]),
      );
      const ergebnis: PositionsZuordnung[] = [];
      for (const z of rows) {
        const basis = { schluesselArt: z.schluesselArt, schluessel: z.schluessel };
        if (z.ziel === 'ware') {
          const ware = z.wareId ? wareRows.get(z.wareId) : undefined;
          if (!ware || !z.gebindeId || !gebindeOk.has(z.gebindeId)) continue;
          if (!verknuepft.some((v) => v.wareId === ware.id && v.gebindeId === z.gebindeId))
            continue;
          ergebnis.push({
            ...basis,
            ziel: 'ware',
            wareId: ware.id,
            gebindeId: z.gebindeId,
            kategorieId: warengruppeKategorie(gruppen, ware.warengruppeId),
          });
        } else {
          const name = z.artikelId ? artikelName.get(z.artikelId) : undefined;
          if (!name || !z.kategorieId || !kontoOk.has(z.kategorieId)) continue;
          ergebnis.push({ ...basis, ziel: 'kategorie', artikel: name, kategorieId: z.kategorieId });
        }
      }
      return ergebnis;
    },

    async zuordnungLoeschen(rechnungsstellerId, zuordnungId) {
      const geloescht = await db
        .delete(finPositionsZuordnungen)
        .where(
          and(
            eq(finPositionsZuordnungen.id, zuordnungId),
            eq(finPositionsZuordnungen.rechnungsstellerId, rechnungsstellerId),
          ),
        )
        .returning({ id: finPositionsZuordnungen.id });
      return geloescht.length > 0;
    },

    async rechnungsstellerHistorie(id, fremdNummer) {
      const rows = await db
        .select({
          id: finBelege.id,
          nummer: finBelege.nummer,
          buchungId: finBelege.buchungId,
          fremdNummer: finBelege.fremdNummer,
          erstelltAm: finBelege.erstelltAm,
        })
        .from(finBelege)
        .where(eq(finBelege.rechnungsstellerId, id))
        .orderBy(desc(finBelege.erstelltAm));
      const storno = await stornierte(
        db,
        rows.map((r) => r.buchungId),
      );
      const aktiv = rows.filter((r) => !storno.has(r.buchungId));
      const dublette = fremdNummer ? aktiv.find((r) => r.fremdNummer === fremdNummer) : undefined;
      let kategorieId: string | null = null;
      if (aktiv[0]) {
        const [p] = await db
          .select({ kategorieId: finBelegposten.kategorieId })
          .from(finBelegposten)
          .where(and(eq(finBelegposten.belegId, aktiv[0].id), eq(finBelegposten.art, 'kategorie')))
          .orderBy(asc(finBelegposten.pos))
          .limit(1);
        kategorieId = p?.kategorieId ?? null;
      }
      return {
        kategorieId,
        dublette: dublette ? { belegId: dublette.id, nummer: dublette.nummer } : null,
      };
    },

    async rechnungsstellerAnlegen({ name, ustId, steuernummer }) {
      return kern.wiederholen(() =>
        db.transaction(async (tx) => {
          await sperreBeruehren(tx, 'rechnungssteller');
          const alle = await tx.select().from(finRechnungssteller);
          const gleich = alle.filter((r) => gleicherName(r.name, name));
          const archiviert = gleich.find((r) => r.archiviert);
          if (gleich.some((r) => !r.archiviert))
            throw new BuchungUngueltig(['Diesen Rechnungssteller gibt es schon.']);
          if (archiviert) throw new RechnungsstellerArchiviert(archiviert.id, archiviert.name);
          const id = randomUUID();
          await tx
            .insert(finRechnungssteller)
            .values({ id, name: name.trim(), ustId, steuernummer });
          return id;
        }),
      );
    },

    async rechnungsstellerAendern(id, daten) {
      return kern.wiederholen(() =>
        db.transaction(async (tx) => {
          await sperreBeruehren(tx, 'rechnungssteller');
          const alle = await tx.select().from(finRechnungssteller);
          if (!alle.some((r) => r.id === id)) return false;
          if (
            daten.name !== undefined &&
            alle.some((r) => r.id !== id && gleicherName(r.name, daten.name!))
          )
            throw new BuchungUngueltig(['Diesen Rechnungssteller gibt es schon.']);
          await tx
            .update(finRechnungssteller)
            .set({
              ...(daten.name !== undefined && { name: daten.name.trim() }),
              ...(daten.archiviert !== undefined && { archiviert: daten.archiviert }),
              ...(daten.ustId !== undefined && { ustId: daten.ustId }),
              ...(daten.steuernummer !== undefined && { steuernummer: daten.steuernummer }),
            })
            .where(eq(finRechnungssteller.id, id));
          return true;
        }),
      );
    },

    async belege(abfrage) {
      const namen = await stellerNamen(db);
      const passt = (s: {
        rechnungsstellerId: string | null;
        belegdatum: string | null;
        zahlweg: string | null;
        mitgliedId: string | null;
      }) =>
        (!abfrage.rechnungsstellerId || s.rechnungsstellerId === abfrage.rechnungsstellerId) &&
        (!abfrage.zahlweg || s.zahlweg === abfrage.zahlweg) &&
        (!abfrage.mitgliedId || s.mitgliedId === abfrage.mitgliedId) &&
        (!abfrage.von || (s.belegdatum !== null && s.belegdatum >= abfrage.von)) &&
        (!abfrage.bis || (s.belegdatum !== null && s.belegdatum <= abfrage.bis));
      const liste: BelegListeEintrag[] = [];
      if (!abfrage.status || abfrage.status === 'entwurf') {
        const entwuerfe = await db
          .select()
          .from(finBelegEntwuerfe)
          .orderBy(desc(finBelegEntwuerfe.geaendertAm));
        for (const e of entwuerfe) {
          if (e.status === 'verworfen' || e.status === 'eingegangen') continue;
          const d = datenAusRow(e.daten);
          const eintrag: BelegListeEintrag = {
            id: e.id,
            status: 'entwurf',
            nummer: null,
            rechnungsstellerId: d.rechnungsstellerId,
            rechnungssteller: d.rechnungsstellerId
              ? (namen.get(d.rechnungsstellerId) ?? null)
              : null,
            rechnungsstellerName: d.rechnungsstellerName ?? null,
            belegdatum: d.belegdatum,
            summeCent: d.posten.length > 0 ? belegBerechnen(d).summe : null,
            zahlweg: d.zahlweg,
            mitgliedId: d.mitgliedId,
            hatDatei: d.datei !== null,
            erstelltAm: e.erstelltAm.toISOString(),
            entwurfStatus: e.status === 'eingereicht' ? 'eingereicht' : 'entwurf',
            eingereichtVon: e.eingereichtVon,
            eingereichtAm: e.eingereichtAm?.toISOString() ?? null,
            eingereichtBetragCent: d.eingereichtBetragCent,
            buchungsdatum: null,
            buchungVerschoben: false,
          };
          if (passt(eintrag)) liste.push(eintrag);
        }
      }
      if (abfrage.status !== 'entwurf') {
        const rows = await db
          .select()
          .from(finBelege)
          .orderBy(desc(finBelege.belegdatum), desc(finBelege.nummer));
        const storno = await stornierte(
          db,
          rows.map((r) => r.buchungId),
        );
        const datumJeBuchung = await buchungsdaten(
          db,
          rows.map((r) => r.buchungId),
        );
        const gebucht = rows.flatMap((r): BelegListeEintrag[] => {
          const buchungsdatum = datumJeBuchung.get(r.buchungId) ?? null;
          const status: BelegStatus = storno.has(r.buchungId) ? 'storniert' : 'gebucht';
          const eintrag: BelegListeEintrag = {
            id: r.id,
            status,
            nummer: r.nummer,
            rechnungsstellerId: r.rechnungsstellerId,
            rechnungssteller: namen.get(r.rechnungsstellerId) ?? null,
            rechnungsstellerName: null,
            belegdatum: r.belegdatum,
            summeCent: r.summeCent,
            zahlweg: r.zahlweg,
            mitgliedId: r.mitgliedId,
            hatDatei: r.dateiSchluessel !== null,
            erstelltAm: r.erstelltAm.toISOString(),
            entwurfStatus: null,
            eingereichtVon: r.eingereichtVon,
            eingereichtAm: r.eingereichtAm?.toISOString() ?? null,
            eingereichtBetragCent: r.eingereichtBetragCent,
            buchungsdatum,
            buchungVerschoben:
              buchungsdatum !== null &&
              belegBuchungVerschoben({
                zahlweg: r.zahlweg,
                belegdatum: r.belegdatum,
                bezahldatum: r.bezahldatum,
                buchungsdatum,
              }),
          };
          return passt(eintrag) && (!abfrage.status || abfrage.status === status) ? [eintrag] : [];
        });
        liste.push(...gebucht.slice(0, abfrage.limit));
      }
      return liste;
    },

    async beleg(id) {
      const [row] = await db
        .select({ beleg: finBelege, steller: finRechnungssteller.name })
        .from(finBelege)
        .innerJoin(finRechnungssteller, eq(finRechnungssteller.id, finBelege.rechnungsstellerId))
        .where(eq(finBelege.id, id));
      if (!row) return undefined;
      const b = row.beleg;
      const [posten, korrekturen, [buchung], erstattungen] = await Promise.all([
        db
          .select({ p: finBelegposten, kategorie: finKonten.name, ware: waren.name })
          .from(finBelegposten)
          .innerJoin(finKonten, eq(finKonten.id, finBelegposten.kategorieId))
          .leftJoin(waren, eq(waren.id, finBelegposten.wareId))
          .where(eq(finBelegposten.belegId, id))
          .orderBy(asc(finBelegposten.pos)),
        db.select().from(finBelegKorrekturen).where(eq(finBelegKorrekturen.belegId, id)),
        db
          .select({ seq: finBuchungen.seq, datum: finBuchungen.datum })
          .from(finBuchungen)
          .where(eq(finBuchungen.id, b.buchungId)),
        db
          .select({ e: finErstattungen, seq: finBuchungen.seq })
          .from(finErstattungBelege)
          .innerJoin(finErstattungen, eq(finErstattungen.id, finErstattungBelege.erstattungId))
          .innerJoin(finBuchungen, eq(finBuchungen.id, finErstattungen.buchungId))
          .where(eq(finErstattungBelege.belegId, id)),
      ]);
      const storno = await stornierte(db, [b.buchungId, ...erstattungen.map((e) => e.e.buchungId)]);
      const aktiv = erstattungen.find((e) => !storno.has(e.e.buchungId));
      const rechnung = belegBerechnen({
        modus: b.modus,
        posten: posten.map((x) => x.p),
        korrekturen,
        eigenbeleg: !b.dateiSha256 && !!b.eigenbelegBegruendung,
      });
      return {
        id: b.id,
        nummer: b.nummer,
        rechnungsstellerId: b.rechnungsstellerId,
        rechnungssteller: row.steller,
        belegdatum: b.belegdatum,
        modus: b.modus,
        zahlweg: b.zahlweg,
        bezahldatum: b.zahlweg === 'auslage' ? (aktiv?.e.datum ?? null) : b.bezahldatum,
        mitgliedId: b.mitgliedId,
        eigenbelegBegruendung: b.eigenbelegBegruendung,
        datei:
          b.dateiSha256 && b.dateiSchluessel && b.dateiTyp && b.dateiName
            ? {
                sha256: b.dateiSha256,
                schluessel: b.dateiSchluessel,
                typ: b.dateiTyp as BelegDateiInfo['typ'],
                name: b.dateiName,
              }
            : null,
        fremdNummer: b.fremdNummer,
        eRechnung: eRechnungAusJson(b.eRechnung),
        eRechnungPruefung: pruefungAusJson(b.eRechnungPruefung),
        privat: privatAusJson(b.privat),
        posten: posten.map(({ p, kategorie, ware }) => ({
          pos: p.pos,
          art: p.art ?? 'kategorie',
          kategorieId: p.kategorieId,
          kategorieName: kategorie,
          wareId: p.wareId,
          wareName: ware,
          gebindeId: p.gebindeId,
          pfandCent: p.pfandCent,
          pfandBetragCent: p.pfandBetragCent,
          text: p.text,
          anzahlMilli: p.anzahlMilli,
          einzelpreisCent: p.einzelpreisCent,
          gesamtCent: p.gesamtCent,
          steuersatz: p.steuersatz,
          betragCent: p.betragCent,
        })),
        korrekturen: korrekturen.map((k) => ({
          steuersatz: k.steuersatz,
          nettoCent: k.nettoCent,
          steuerCent: k.steuerCent,
        })),
        jeSteuersatz: rechnung.jeSteuersatz,
        summeCent: b.summeCent,
        buchung: { id: b.buchungId, seq: buchung?.seq ?? 0 },
        buchungsdatum: buchung?.datum ?? b.belegdatum,
        buchungVerschoben:
          !!buchung &&
          belegBuchungVerschoben({
            zahlweg: b.zahlweg,
            belegdatum: b.belegdatum,
            bezahldatum: b.bezahldatum,
            buchungsdatum: buchung.datum,
          }),
        storniert: storno.has(b.buchungId),
        erstattung: aktiv
          ? {
              id: aktiv.e.id,
              datum: aktiv.e.datum,
              buchung: { id: aktiv.e.buchungId, seq: aktiv.seq },
            }
          : null,
        eingereichtVon: b.eingereichtVon,
        eingereichtAm: b.eingereichtAm?.toISOString() ?? null,
        eingereichtBetragCent: b.eingereichtBetragCent,
        erstelltVon: b.erstelltVon,
        erstelltAm: b.erstelltAm.toISOString(),
      };
    },

    async entwurfAnlegen(daten, sub, eRechnung) {
      const id = randomUUID();
      const jetzt = new Date();
      await db.insert(finBelegEntwuerfe).values({
        id,
        daten: JSON.stringify(daten),
        ...dateiSpalten(daten),
        ...(eRechnung && anhangSpalten(eRechnung)),
        erstelltVon: sub,
        erstelltAm: jetzt,
        geaendertAm: jetzt,
      });
      return id;
    },

    async entwurf(id) {
      const [row] = await db.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
      return row ? entwurfEintrag(row) : undefined;
    },

    async eingangAnlegen(eingabe) {
      const id = randomUUID();
      const jetzt = new Date();
      await db.insert(finBelegEntwuerfe).values({
        id,
        daten: JSON.stringify(eingabe.daten),
        ...dateiSpalten(eingabe.daten),
        ...(eingabe.eRechnung && anhangSpalten(eingabe.eRechnung)),
        status: 'eingegangen',
        mail: JSON.stringify(eingabe.mail),
        mailSchluessel: eingabe.mailSchluessel,
        erstelltVon: RECHNUNGSMAIL_SYSTEM_SUB,
        erstelltAm: jetzt,
        geaendertAm: jetzt,
      });
      return id;
    },

    async posteingang(ansicht) {
      const basis = await posteingangBasis();
      if (ansicht === 'gebucht') {
        const entscheidungen = basis.gebucht
          .filter((e) => e.belegId)
          .sort((a, b) => b.am.getTime() - a.am.getTime());
        const belegIds = [...new Set(entscheidungen.map((e) => e.belegId!))];
        if (belegIds.length === 0) return [];
        const belegRows = await db
          .select({ b: finBelege, rechnungssteller: finRechnungssteller.name })
          .from(finBelege)
          .innerJoin(finRechnungssteller, eq(finRechnungssteller.id, finBelege.rechnungsstellerId))
          .where(inArray(finBelege.id, belegIds));
        const belege = new Map(belegRows.map((x) => [x.b.id, x]));
        return entscheidungen.flatMap((e) => {
          const x = belege.get(e.belegId!);
          return x ? [gebuchterEintrag(e, x.b, x.rechnungssteller)] : [];
        });
      }
      const rows = basis.entwuerfe
        .filter((r) => {
          const status = r.status ?? 'entwurf';
          return ansicht === 'offen'
            ? status === 'eingegangen'
            : ansicht === 'uebernommen'
              ? status === 'entwurf'
              : status === 'verworfen';
        })
        .sort((a, b) => b.erstelltAm.getTime() - a.erstelltAm.getTime());
      const doppelt = await doppelteNummern(basis, rows);
      return rows.map((r) =>
        posteingangEintrag(r, {
          ...anhangZaehlung(basis, r.mailSchluessel, r.id),
          doppelteNummer: doppelt.get(r.id) ?? null,
        }),
      );
    },

    async posteingangEintrag(id) {
      const [row] = await db.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
      if (!row || !istMailEintrag(row)) return undefined;
      const [entscheidungen, basis] = await Promise.all([
        db
          .select()
          .from(finBelegEingangEntscheidungen)
          .where(eq(finBelegEingangEntscheidungen.entwurfId, id))
          .orderBy(asc(finBelegEingangEntscheidungen.am)),
        posteingangBasis(),
      ]);
      const doppelt = await doppelteNummern(basis, [row]);
      const gebuchteGeschwister = basis.gebucht.filter(
        (e) => e.mailSchluessel === row.mailSchluessel && e.entwurfId !== id && e.belegId,
      );
      const belegNamen = new Map(
        gebuchteGeschwister.length === 0
          ? []
          : (
              await db
                .select({ id: finBelege.id, dateiName: finBelege.dateiName })
                .from(finBelege)
                .where(
                  inArray(
                    finBelege.id,
                    gebuchteGeschwister.map((e) => e.belegId!),
                  ),
                )
            ).map((b) => [b.id, b.dateiName] as const),
      );
      const geschwister: PosteingangGeschwister[] = [
        ...basis.entwuerfe
          .filter((e) => e.mailSchluessel === row.mailSchluessel && e.id !== id)
          .map((e) => ({
            id: e.id,
            dateiName: datenAusRow(e.daten).datei?.name ?? null,
            status: e.status ?? 'entwurf',
            belegId: null,
          })),
        ...gebuchteGeschwister.map((e) => ({
          id: e.entwurfId,
          dateiName: belegNamen.get(e.belegId!) ?? null,
          status: 'gebucht' as const,
          belegId: e.belegId,
        })),
      ].sort((a, b) => a.id.localeCompare(b.id));
      return {
        ...posteingangEintrag(row, {
          ...anhangZaehlung(basis, row.mailSchluessel, row.id),
          doppelteNummer: doppelt.get(row.id) ?? null,
        }),
        entscheidungen: entscheidungen.map((e) => ({
          id: e.id,
          entscheidung: e.entscheidung as PosteingangEntscheidung,
          grund: e.grund,
          von: e.von,
          am: e.am.toISOString(),
        })),
        geschwister,
      };
    },

    async posteingangOffen() {
      const rows = await db
        .select({ id: finBelegEntwuerfe.id })
        .from(finBelegEntwuerfe)
        .where(eq(finBelegEntwuerfe.status, 'eingegangen'));
      return rows.length;
    },

    posteingangUebernehmen: (id, sub, jetzt) =>
      posteingangWechsel(id, sub, jetzt, ['eingegangen'], 'entwurf', 'uebernommen', null),
    posteingangVerwerfen: (id, grund, sub, jetzt) =>
      posteingangWechsel(
        id,
        sub,
        jetzt,
        ['eingegangen', 'entwurf'],
        'verworfen',
        'verworfen',
        grund,
      ),
    posteingangWiederOeffnen: (id, grund, sub, jetzt) =>
      posteingangWechsel(id, sub, jetzt, ['verworfen'], 'eingegangen', 'wieder_geoeffnet', grund),

    async dateiAlsEntwurfVorhanden(sha256) {
      const [row] = await db
        .select({ id: finBelegEntwuerfe.id })
        .from(finBelegEntwuerfe)
        .where(eq(finBelegEntwuerfe.dateiSha256, sha256))
        .limit(1);
      return row ?? null;
    },

    async mailVerarbeitet(mailSchluessel) {
      const [entwurf] = await db
        .select({ id: finBelegEntwuerfe.id })
        .from(finBelegEntwuerfe)
        .where(eq(finBelegEntwuerfe.mailSchluessel, mailSchluessel))
        .limit(1);
      if (entwurf) return true;
      const [entscheidung] = await db
        .select({ id: finBelegEingangEntscheidungen.id })
        .from(finBelegEingangEntscheidungen)
        .where(eq(finBelegEingangEntscheidungen.mailSchluessel, mailSchluessel))
        .limit(1);
      return !!entscheidung;
    },

    async entwurfSpeichern(id, daten, eRechnung) {
      const [row] = await db.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
      if (!row) return 'fehlt';
      const rows = await db
        .update(finBelegEntwuerfe)
        .set({
          daten: JSON.stringify(daten),
          ...dateiSpalten(daten),
          ...(eRechnung && anhangSpalten(eRechnung)),
          geaendertAm: new Date(),
        })
        .where(and(eq(finBelegEntwuerfe.id, id), statusIn(ENTWURF_SPEICHERBAR)))
        .returning({ id: finBelegEntwuerfe.id });
      if (rows.length > 0) return 'ok';
      return statusRefusal(id, ENTWURF_SPEICHERBAR);
    },

    async entwurfLoeschen(id) {
      const [row] = await db.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
      if (!row) return 'fehlt';
      // An entry that came from a mail is never deleted (a received business letter): it is discarded with a reason.
      const rows = await db
        .delete(finBelegEntwuerfe)
        .where(
          and(
            eq(finBelegEntwuerfe.id, id),
            isNull(finBelegEntwuerfe.mailSchluessel),
            statusIn(ENTWURF_LOESCHBAR),
          ),
        )
        .returning({ id: finBelegEntwuerfe.id });
      if (rows.length > 0) return 'ok';
      return row.mailSchluessel ? 'fehlt' : statusRefusal(id, ENTWURF_LOESCHBAR);
    },

    async einreichungZuSchluessel(sub, schluessel) {
      const [row] = await db
        .select({ id: finBelegEntwuerfe.id })
        .from(finBelegEntwuerfe)
        .where(
          and(
            eq(finBelegEntwuerfe.idempotenzSchluessel, schluessel),
            eq(finBelegEntwuerfe.eingereichtVon, sub),
          ),
        );
      return row?.id;
    },

    async einreichungAnlegen(eingabe, sub, schluessel, eRechnung) {
      const schon = await this.einreichungZuSchluessel(sub, schluessel);
      if (schon) return { id: schon, wiederholt: true };
      const [gruppen, wareRows, verknuepft, alleGebinde] = await Promise.all([
        db.select().from(warengruppen),
        db.select().from(waren),
        db.select().from(wareGebinde),
        db.select().from(gebinde),
      ]);
      const { daten, fehler } = einreichungWarePosten(eingabe, (wid) => {
        const w = wareRows.find((x) => x.id === wid);
        return w
          ? {
              archiviert: w.archiviert,
              gebindeIds: verknuepft
                .filter((v) => v.wareId === wid)
                .map((v) => v.gebindeId)
                .filter((gid) => !alleGebinde.find((g) => g.id === gid)?.archiviert),
              kategorieId: warengruppeKategorie(gruppen, w.warengruppeId),
            }
          : undefined;
      });
      if (fehler.length > 0) throw new BuchungUngueltig(fehler);
      const id = randomUUID();
      const jetzt = new Date();
      try {
        await db.insert(finBelegEntwuerfe).values({
          id,
          daten: JSON.stringify(daten),
          ...dateiSpalten(daten),
          ...(eRechnung && anhangSpalten(eRechnung)),
          status: 'eingereicht',
          eingereichtVon: sub,
          eingereichtAm: jetzt,
          erstelltVon: sub,
          erstelltAm: jetzt,
          geaendertAm: jetzt,
          idempotenzSchluessel: schluessel,
        });
      } catch (err) {
        // The unique index on idempotenz_schluessel catches two parallel requests with one key.
        if (istDoppelt(err)) {
          const vorhanden = await this.einreichungZuSchluessel(sub, schluessel);
          if (vorhanden) return { id: vorhanden, wiederholt: true };
        }
        throw err;
      }
      return { id };
    },

    async entwurfVerwerfen(id, grund, sub) {
      const [row] = await db.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
      if (!row) return 'fehlt';
      const jetzt = new Date();
      const rows = await db
        .update(finBelegEntwuerfe)
        .set({
          status: 'verworfen',
          verworfenGrund: grund,
          verworfenVon: sub,
          verworfenAm: jetzt,
          geaendertAm: jetzt,
        })
        .where(and(eq(finBelegEntwuerfe.id, id), eq(finBelegEntwuerfe.status, 'eingereicht')))
        .returning({ id: finBelegEntwuerfe.id });
      return rows.length > 0 ? 'ok' : 'nicht_eingereicht';
    },

    async einreichungZurueckziehen(id, sub) {
      const [row] = await db.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
      if (!row || row.eingereichtVon !== sub) return 'fehlt';
      const rows = await db
        .delete(finBelegEntwuerfe)
        .where(and(eq(finBelegEntwuerfe.id, id), eq(finBelegEntwuerfe.status, 'eingereicht')))
        .returning({ id: finBelegEntwuerfe.id });
      return rows.length > 0 ? 'ok' : 'nicht_eingereicht';
    },

    einreichungen: (sub) => einreichungenAus(sub),

    async einreichung(id, sub) {
      return (await einreichungenAus(sub, id))[0];
    },

    async eingereichteBelege(belegIds) {
      if (belegIds.length === 0) return [];
      const rows = await db
        .select({
          eingereichtVon: finBelege.eingereichtVon,
          summeCent: finBelege.summeCent,
          eingereichtBetragCent: finBelege.eingereichtBetragCent,
        })
        .from(finBelege)
        .where(and(inArray(finBelege.id, belegIds), isNotNull(finBelege.eingereichtVon)));
      return rows.map((r) => ({
        eingereichtVon: r.eingereichtVon!,
        summeCent: r.eingereichtBetragCent ?? r.summeCent,
      }));
    },

    async belegWarnungen(id) {
      const [row] = await db.select().from(finBelegEntwuerfe).where(eq(finBelegEntwuerfe.id, id));
      return row
        ? warnungenFuer(db, datenAusRow(row.daten), eRechnungAusJson(row.eRechnung))
        : undefined;
    },

    async entwurfBuchen(id, eingabe, sub) {
      try {
        return await entwurfBuchenTx(id, eingabe, sub);
      } catch (err) {
        // The unique index on idempotenz_schluessel catches two parallel requests with one key.
        if (istDoppelt(err)) {
          const schon = await belegVorhanden(db, eingabe.idempotenzSchluessel);
          if (schon) return schon;
        }
        throw err;
      }
    },

    async entwurfKopieren(belegId, sub) {
      const detail = await store.beleg(belegId);
      if (!detail) return undefined;
      const daten = belegEntwurfDatenSchema.parse({
        rechnungsstellerId: detail.rechnungsstellerId,
        belegdatum: detail.belegdatum,
        modus: detail.modus,
        posten: detail.posten.map((p) => ({
          art: p.art,
          kategorieId: p.kategorieId,
          wareId: p.wareId,
          gebindeId: p.gebindeId,
          pfandCent: p.pfandCent,
          text: p.text,
          anzahlMilli: p.anzahlMilli,
          einzelpreisCent: p.einzelpreisCent,
          gesamtCent: p.gesamtCent,
          steuersatz: p.steuersatz,
        })),
        korrekturen: detail.korrekturen,
        zahlweg: detail.zahlweg,
        bezahldatum: detail.zahlweg === 'auslage' ? null : detail.bezahldatum,
        mitgliedId: detail.mitgliedId,
        eigenbelegBegruendung: detail.eigenbelegBegruendung,
        datei: detail.datei,
      });
      return store.entwurfAnlegen(daten, sub);
    },

    async dateiGebucht(sha256) {
      const rows = await db
        .select({ id: finBelege.id, nummer: finBelege.nummer, buchungId: finBelege.buchungId })
        .from(finBelege)
        .where(and(eq(finBelege.dateiSha256, sha256), isNotNull(finBelege.dateiSchluessel)));
      const storno = await stornierte(
        db,
        rows.map((r) => r.buchungId),
      );
      const treffer = rows.find((r) => !storno.has(r.buchungId));
      return treffer ? { id: treffer.id, nummer: treffer.nummer } : null;
    },

    auslagen: () => auslageDaten(db),

    async warengruppenKategorien() {
      const rows = await db.select().from(warengruppen).orderBy(asc(warengruppen.name));
      return rows.map((g) => ({
        id: g.id,
        name: g.name,
        parentId: g.parentId,
        archiviert: g.archiviert,
        kategorieId: g.kategorieId,
        wirksamKategorieId: warengruppeKategorie(rows, g.id),
      }));
    },

    async warengruppeKategorieSetzen(id, kategorieId) {
      return kern.wiederholen(() =>
        db.transaction(async (tx) => {
          const [gruppe] = await tx.select().from(warengruppen).where(eq(warengruppen.id, id));
          if (!gruppe) return false;
          if (kategorieId) {
            const [konto] = await tx.select().from(finKonten).where(eq(finKonten.id, kategorieId));
            if (!konto) throw new BuchungUngueltig(['Die Kategorie gibt es nicht.']);
            if (konto.art !== 'aufwand')
              throw new BuchungUngueltig([`„${konto.name}“ ist keine Aufwandskategorie.`]);
            if (konto.archiviert)
              throw new BuchungUngueltig([`Die Kategorie „${konto.name}“ ist archiviert.`]);
          }
          await tx.update(warengruppen).set({ kategorieId }).where(eq(warengruppen.id, id));
          return true;
        }),
      );
    },

    async artikelVorschlaege() {
      const rows = await db
        .select({
          artikel: sql<string>`min(trim(${finBelegposten.text}))`,
          kategorieId: finBelegposten.kategorieId,
          anzahl: sql<number>`count(*)::int`,
        })
        .from(finBelegposten)
        .innerJoin(finBelege, eq(finBelege.id, finBelegposten.belegId))
        .where(
          and(
            eq(finBelegposten.art, 'kategorie'),
            sql`trim(${finBelegposten.text}) <> ''`,
            sql`not exists (select 1 from fin_buchungen s where s.storno_von = ${finBelege.buchungId})`,
          ),
        )
        .groupBy(sql`lower(trim(${finBelegposten.text}))`, finBelegposten.kategorieId);
      const artikel = await db.select().from(finArtikel);
      return artikelVorschlaegeBilden(
        rows,
        new Map(artikel.map((a) => [a.nameNorm, a.steuersatzArt])),
      );
    },

    async artikel() {
      const [artikel, rows] = await Promise.all([
        db.select().from(finArtikel),
        db
          .select({
            artikel: sql<string>`min(trim(${finBelegposten.text}))`,
            kategorieId: finBelegposten.kategorieId,
            anzahl: sql<number>`count(*)::int`,
            zuletztAm: sql<string | Date>`max(${finBelege.erstelltAm})`,
          })
          .from(finBelegposten)
          .innerJoin(finBelege, eq(finBelege.id, finBelegposten.belegId))
          .where(
            and(
              eq(finBelegposten.art, 'kategorie'),
              sql`trim(${finBelegposten.text}) <> ''`,
              sql`not exists (select 1 from fin_buchungen s where s.storno_von = ${finBelege.buchungId})`,
            ),
          )
          .groupBy(sql`lower(trim(${finBelegposten.text}))`, finBelegposten.kategorieId),
      ]);
      return artikelListeBilden(
        artikel,
        rows.map((r) => ({
          ...r,
          zuletztAm: r.zuletztAm ? new Date(r.zuletztAm).toISOString() : null,
        })),
      );
    },

    artikelAnlegen: (daten, sub) =>
      kern.wiederholen(() =>
        db.transaction(async (tx) => {
          const nameNorm = artikelNameNorm(daten.name);
          const [schon] = await tx
            .select({ id: finArtikel.id })
            .from(finArtikel)
            .where(eq(finArtikel.nameNorm, nameNorm));
          if (schon) return { id: schon.id, neu: false };
          const jetzt = new Date();
          const zeitraum = steuersatzZeitraumAm(await zeitraeumeLaden(tx), heuteBerlin(jetzt));
          const id = randomUUID();
          await tx.insert(finArtikel).values({
            id,
            name: daten.name.trim(),
            nameNorm,
            // Legacy NOT NULL column, never read; derived from the Art.
            steuersatz: zeitraum ? (steuersatzFuerArt(daten.steuersatzArt, zeitraum) ?? 0) : 0,
            steuersatzArt: daten.steuersatzArt,
            erstelltAm: jetzt,
            erstelltVon: sub,
          });
          return { id, neu: true };
        }),
      ),

    async artikelSteuersatzArtSetzen(id, steuersatzArt) {
      const rows = await db
        .update(finArtikel)
        .set({ steuersatzArt })
        .where(eq(finArtikel.id, id))
        .returning({ id: finArtikel.id });
      return rows.length > 0;
    },

    async steuersatzZeitraeume() {
      const zeitraeume = await zeitraeumeLaden(db);
      return Promise.all(
        zeitraeume.map(async (z) => ({
          ...z,
          loeschbar: zeitraeume.length > 1 && (await zeitraumBelegt(db, zeitraeume, z.id)) === 0,
        })),
      );
    },

    async steuersatzZeitraumAnlegen(eingabe, sub) {
      return kern.wiederholen(() =>
        db.transaction(async (tx) => {
          const vorhanden = await tx
            .select({ id: finSteuersatzZeitraeume.id })
            .from(finSteuersatzZeitraeume)
            .where(eq(finSteuersatzZeitraeume.ab, eingabe.ab));
          if (vorhanden.length > 0)
            throw new BuchungUngueltig([
              `Es gibt schon einen Zeitraum ab ${datumAnzeigen(eingabe.ab)}.`,
            ]);
          const id = randomUUID();
          await tx.insert(finSteuersatzZeitraeume).values({
            id,
            ab: eingabe.ab,
            regel: eingabe.regel,
            ermaessigt: eingabe.ermaessigt,
            erstelltAm: new Date(),
            erstelltVon: sub,
          });
          return id;
        }),
      );
    },

    async steuersatzZeitraumLoeschen(id) {
      return kern.wiederholen(() =>
        db.transaction(async (tx) => {
          const zeitraeume = await zeitraeumeLaden(tx);
          const z = zeitraeume.find((x) => x.id === id);
          if (!z) return false;
          if (zeitraeume.length === 1)
            throw new BuchungUngueltig(['Der letzte Zeitraum kann nicht gelöscht werden.']);
          if ((await zeitraumBelegt(tx, zeitraeume, id)) > 0)
            throw new BuchungUngueltig([
              'In diesem Zeitraum sind schon Belege oder Kassenabrechnungen gebucht.',
            ]);
          await tx.delete(finSteuersatzZeitraeume).where(eq(finSteuersatzZeitraeume.id, id));
          return true;
        }),
      );
    },

    async belegWaren() {
      const [gruppen, wareRows, verknuepft, alleGebinde, aliasRows, eingekauft] = await Promise.all(
        [
          db.select().from(warengruppen),
          db.select().from(waren).where(eq(waren.archiviert, false)).orderBy(asc(waren.name)),
          db.select().from(wareGebinde),
          db.select().from(gebinde),
          db.select().from(wareAliase),
          db
            .select({
              wareId: finBelegposten.wareId,
              gebindeId: finBelegposten.gebindeId,
              einzelpreisCent: finBelegposten.einzelpreisCent,
              steuersatz: finBelegposten.steuersatz,
              modus: finBelege.modus,
              buchungId: finBelege.buchungId,
            })
            .from(finBelegposten)
            .innerJoin(finBelege, eq(finBelege.id, finBelegposten.belegId))
            .where(and(eq(finBelegposten.art, 'ware'), isNotNull(finBelegposten.wareId)))
            .orderBy(
              desc(finBelege.belegdatum),
              desc(finBelege.erstelltAm),
              desc(finBelegposten.pos),
            ),
        ],
      );
      const alle = alleGebinde as Gebinde[];
      const storno = await stornierte(db, [...new Set(eingekauft.map((e) => e.buchungId))]);
      const letzte = letzterPreisJeGebinde(
        eingekauft.filter((e) => !storno.has(e.buchungId)).map((e) => ({ ...e, modus: e.modus })),
      );
      return wareRows.map((w) => ({
        id: w.id,
        name: w.name,
        warengruppeId: w.warengruppeId,
        kategorieId: warengruppeKategorie(gruppen, w.warengruppeId),
        aliase: aliasRows
          .filter((a) => a.wareId === w.id)
          .map((a) => a.alias)
          .sort((a, b) => a.localeCompare(b, 'de')),
        // Every Ware has one (required by the API, filled by migration 0233).
        standardGebindeId: w.standardGebindeId!,
        gebinde: verknuepft
          .filter((v) => v.wareId === w.id)
          .flatMap((v) => {
            const g = alleGebinde.find((x) => x.id === v.gebindeId);
            return g && !g.archiviert
              ? [
                  {
                    id: g.id,
                    bezeichnung: gebindeBezeichnung(g as Gebinde, alle),
                    pfandGesamtCent: pfandGesamtCent(g as Gebinde, alle),
                    letzterPreisCent: letzte.get(warenGebindeKey(w.id, g.id)) ?? null,
                  },
                ]
              : [];
          }),
      }));
    },

    async erstatten(eingabe, sub, mitgliedName) {
      try {
        return await erstattenTx(eingabe, sub, mitgliedName);
      } catch (err) {
        if (istDoppelt(err)) {
          const [row] = await db
            .select({
              id: finErstattungen.id,
              buchungId: finErstattungen.buchungId,
              summeCent: finErstattungen.summeCent,
              seq: finBuchungen.seq,
            })
            .from(finErstattungen)
            .innerJoin(finBuchungen, eq(finBuchungen.id, finErstattungen.buchungId))
            .where(eq(finErstattungen.idempotenzSchluessel, eingabe.idempotenzSchluessel));
          if (row)
            return {
              id: row.id,
              buchungId: row.buchungId,
              buchungSeq: row.seq,
              summeCent: row.summeCent,
              wiederholt: true,
            };
        }
        throw err;
      }
    },
  };
  return store;
}
