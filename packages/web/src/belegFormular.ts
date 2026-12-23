import {
  BELEG_DATEI_TYPEN,
  belegBerechnen,
  belegDateiTypNormalisieren,
  eRechnungVorbelegung,
  privatanteilBerechnen,
  belegPruefen,
  postenBetrag,
  einzelpreisAusGesamt,
  postenZeilenLabel,
  STEUERSATZ_NOTFALL,
  heuteBerlin,
  steuersatzFuerArt,
  steuersatzUmstellen,
  type SteuersatzZeitraum,
  type BelegDatei,
  type BelegDateiTyp,
  type BelegEntwurfDaten,
  type BelegFehler,
  type BelegPosten,
  type BelegPostenArt,
  type BelegModus,
  type ERechnung,
  type BelegWareDto,
  type PositionsZuordnung,
  type ERechnungVorschlag,
  type ERechnungVorschlagPosten,
  type KontoDto,
  type StueckelungDto,
  type Zahlweg,
} from '@c4/shared';
import { mengenLeer, mengenStueckelung, stueckelungMengen, type Mengen } from './bargeldFormular';

// Pure logic of the Beleg form: the typed state of the page <-> the draft data of the API, field
// parsing (quantity with comma, file type, hash) and the small helpers around it.

/** One typed item row. `anzahl` is the text as typed ("1,5"); the amount is whole cent. */
export interface PostenZeile {
  /** Stable key for React; not stored. */
  key: string;
  kategorieId: string | null;
  text: string;
  anzahl: string;
  einzelpreisCent: number | null;
  steuersatz: number;
  /**
   * Unrounded price (cent, may have fractions) when the typed price is a calculation like
   * `(7,99 + 4,50)/12` that is no whole cent; null = `einzelpreisCent` is exact. Saved as the exact
   * line total `gesamtCent = round(preisExaktCent * Anzahl)`.
   */
  preisExaktCent: number | null;
  /** The typed calculation of the price (shown again after leaving the field and after a reload); null = plain amount. */
  preisFormel: string | null;
  /** Item kind: Kategorie (Aufwand), Ware (stock) or Leergut (returned empties). */
  art: BelegPostenArt;
  /** Ware items: the Ware, the Gebinde the quantity counts and the deposit per Gebinde (null = none). */
  wareId: string | null;
  gebindeId: string | null;
  pfandCent: number | null;
  /** Items from an e-invoice (Kategorie, Ware): index of the position in `ERechnung.positionen`; else null. */
  eRechnungPosition: number | null;
  /** E-invoice items: remember the mapping for the Rechnungssteller when booking. */
  zuordnungMerken: boolean;
}

/** Typed correction of one tax rate (cent, both may be empty = 0). */
export interface KorrekturEingabe {
  nettoCent: number | null;
  steuerCent: number | null;
}

export interface BelegFormular {
  rechnungsstellerId: string | null;
  /** `YYYY-MM-DD` or empty. */
  belegdatum: string;
  /** Invoice number of the Rechnungssteller (empty = none). */
  fremdNummer: string;
  modus: BelegModus;
  posten: PostenZeile[];
  korrekturen: Record<number, KorrekturEingabe>;
  zahlweg: Zahlweg | null;
  bezahldatum: string;
  fachId: string | null;
  /** Notes handed over (positive counts as typed). */
  gegeben: Mengen;
  /** Change received. */
  wechselgeld: Mengen;
  mitgliedId: string | null;
  eigenbeleg: boolean;
  eigenbelegBegruendung: string;
  datei: BelegDatei | null;
  /** Teilübernahme: positions of the e-invoice that are private (not part of `posten`) and the member they are for. */
  privatPositionen: number[];
  privatMitgliedId: string | null;
  /** The total printed on the paper Beleg (cent), null while not entered. */
  belegsummeCent: number | null;
  /** Submissions: what the member stated, their free Rechnungssteller name and note. */
  eingereichtBetragCent: number | null;
  rechnungsstellerName: string;
  notiz: string;
}

let zaehler = 0;
const neuerKey = () => `p${++zaehler}`;

export const neuerPosten = (
  steuersatz: number = STEUERSATZ_NOTFALL.regel,
  art: BelegPostenArt = 'ware',
): PostenZeile => ({
  key: neuerKey(),
  kategorieId: null,
  text: '',
  anzahl: '',
  einzelpreisCent: null,
  preisExaktCent: null,
  preisFormel: null,
  steuersatz,
  art,
  wareId: null,
  gebindeId: null,
  pfandCent: null,
  eRechnungPosition: null,
  zuordnungMerken: false,
});

/** Order of the item kinds in a Beleg (and the three tables of the Finanzer:in form). */
export const POSTEN_REIHENFOLGE: readonly BelegPostenArt[] = ['ware', 'kategorie', 'leergut'];
const rang = (art: BelegPostenArt) => POSTEN_REIHENFOLGE.indexOf(art);

/** Items grouped by kind (Waren, Kategorien, Leergut); stable within a kind. */
export const postenSortieren = <T extends { art: BelegPostenArt }>(posten: readonly T[]): T[] =>
  posten
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rang(a.p.art) - rang(b.p.art) || a.i - b.i)
    .map((x) => x.p);

/** Appends an item at the end of its kind's group (the list stays grouped). */
export function postenHinzufuegen<T extends { art: BelegPostenArt }>(
  posten: readonly T[],
  neu: T,
): T[] {
  const sortiert = postenSortieren(posten);
  let ende = -1;
  sortiert.forEach((p, i) => {
    if (rang(p.art) <= rang(neu.art)) ende = i;
  });
  return [...sortiert.slice(0, ende + 1), neu, ...sortiert.slice(ende + 1)];
}

// ----- Empty rows: every table ends with one empty row that is not part of the Beleg

/**
 * Whether an item row is still empty (not saved, not checked). Ware: no Ware chosen; Kategorie:
 * no Artikel, Kategorie or price; Leergut: no description or price. The preset quantity and tax
 * rate do not count.
 */
export function postenLeer(
  p: Pick<PostenZeile, 'art' | 'wareId' | 'text' | 'kategorieId' | 'einzelpreisCent'>,
): boolean {
  if (p.art === 'ware') return !p.wareId;
  if (p.art === 'kategorie')
    return p.text.trim() === '' && !p.kategorieId && p.einzelpreisCent === null;
  return p.text.trim() === '' && p.einzelpreisCent === null;
}

/**
 * Patch for the price input of a row: the rounded price and, when the typed calculation is no
 * whole cent, the exact one.
 */
export const preisPatch = (
  cent: number | null,
  exaktCent?: number | null,
  formel?: string | null,
): Partial<PostenZeile> => ({
  einzelpreisCent: cent,
  preisFormel: formel || null,
  preisExaktCent: cent !== null && exaktCent != null && exaktCent !== cent ? exaktCent : null,
});

/** The rounded price per piece/Gebinde ("≈ 1,00 € je Stück") when the exact price differs, else null. */
export function einzelpreisHinweis(
  p: Pick<PostenZeile, 'einzelpreisCent' | 'preisExaktCent'>,
): number | null {
  return p.preisExaktCent === null ? null : p.einzelpreisCent;
}

/** Exact line total (cent) of an item with an exact price: `round(preisExakt * Anzahl)`. */
export const gesamtAusExakt = (preisExaktCent: number, anzahlMilli: number): number =>
  Math.round((preisExaktCent * anzahlMilli) / 1000);

/** The filled items in Beleg order (grouped by kind): what is saved, checked and booked. */
export const gefuelltePosten = (posten: readonly PostenZeile[]): PostenZeile[] =>
  postenSortieren(posten).filter((p) => !postenLeer(p));

export interface TabellenZeile {
  p: PostenZeile;
  /** The empty row at the end of the table. */
  leer: boolean;
  /** 1-based position among the filled rows of the table; null for the empty row. */
  nr: number | null;
}

/**
 * Rows of the table of one kind: the filled items, then exactly one empty row. That is the form's
 * last item of the kind when it is empty (a row that was cleared again keeps its place), else the
 * view's own empty row `leere[art]`, which joins the form once something is typed into it.
 */
export function tabellenZeilen(
  posten: readonly PostenZeile[],
  leere: Readonly<Record<BelegPostenArt, PostenZeile>>,
  art: BelegPostenArt,
): TabellenZeile[] {
  const dieser = posten.filter((p) => p.art === art);
  const letzte = dieser.at(-1);
  const leer = letzte && postenLeer(letzte) ? letzte : leere[art];
  return [
    ...dieser.filter((p) => !postenLeer(p)).map((p, i) => ({ p, leer: false, nr: i + 1 })),
    { p: leer, leer: true, nr: null },
  ];
}

export const leeresFormular = (): BelegFormular => ({
  rechnungsstellerId: null,
  belegdatum: '',
  fremdNummer: '',
  modus: 'brutto',
  posten: [neuerPosten()],
  korrekturen: {},
  zahlweg: null,
  bezahldatum: '',
  fachId: null,
  gegeben: {},
  wechselgeld: {},
  mitgliedId: null,
  eigenbeleg: false,
  eigenbelegBegruendung: '',
  datei: null,
  privatPositionen: [],
  privatMitgliedId: null,
  belegsummeCent: null,
  eingereichtBetragCent: null,
  rechnungsstellerName: '',
  notiz: '',
});

// ----- Quantity (thousandths)

/** "1,5" -> 1500; accepts a comma or a point, up to 3 decimals; null when invalid or empty. */
export function anzahlLesen(text: string): number | null {
  const roh = text.trim();
  const t = roh.includes(',') ? roh.replace(/\./g, '').replace(',', '.') : roh;
  if (!/^-?\d+(\.\d{1,3})?$/.test(t)) return null;
  return Math.round(Number(t) * 1000);
}

/** 1500 -> "1,5"; 1000 -> "1". */
export function anzahlText(milli: number): string {
  const text = (milli / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return text.replace('.', ',');
}

/** Tax rate as text: 1900 -> "19 %", 700 -> "7 %". */
export const satzText = (satz: number): string => `${(satz / 100).toLocaleString('de-DE')} %`;

/** The tax rate of a Kategorie's default Art in the period (`saetze`), or null without a default. */
export function steuersatzVorschlag(
  konto: Partial<Pick<KontoDto, 'steuersatzArt'>> | undefined,
  saetze: Pick<SteuersatzZeitraum, 'regel' | 'ermaessigt'>,
): number | null {
  const art = konto?.steuersatzArt;
  return art === undefined ? null : steuersatzFuerArt(art, saetze);
}

/**
 * The Belegdatum moved into another tax rate period: items with the old regular/reduced rate get the
 * same Art in the new period (also the corrections). `geaendert` counts the filled items that changed.
 */
export function saetzeUmstellen(
  f: BelegFormular,
  alt: Pick<SteuersatzZeitraum, 'regel' | 'ermaessigt'>,
  neu: Pick<SteuersatzZeitraum, 'regel' | 'ermaessigt'>,
): { form: BelegFormular; geaendert: number } {
  if (alt.regel === neu.regel && alt.ermaessigt === neu.ermaessigt)
    return { form: f, geaendert: 0 };
  let geaendert = 0;
  const posten = f.posten.map((p) => {
    const satz = steuersatzUmstellen(p.steuersatz, alt, neu);
    if (satz === p.steuersatz) return p;
    if (!postenLeer(p)) geaendert++;
    return { ...p, steuersatz: satz };
  });
  const korrekturen: Record<number, KorrekturEingabe> = {};
  for (const [satz, k] of Object.entries(f.korrekturen))
    korrekturen[steuersatzUmstellen(Number(satz), alt, neu)] = k;
  return { form: { ...f, posten, korrekturen }, geaendert };
}

// ----- Denominations: signed as booked on the Fach (given negative, change positive)

export function stueckelungAus(gegeben: Mengen, wechselgeld: Mengen): StueckelungDto[] {
  const netto = new Map<number, number>();
  for (const s of mengenStueckelung(gegeben, -1))
    netto.set(s.nennwertCent, (netto.get(s.nennwertCent) ?? 0) + s.anzahl);
  for (const s of mengenStueckelung(wechselgeld, 1))
    netto.set(s.nennwertCent, (netto.get(s.nennwertCent) ?? 0) + s.anzahl);
  return [...netto]
    .filter(([, anzahl]) => anzahl !== 0)
    .map(([nennwertCent, anzahl]) => ({ nennwertCent, anzahl }))
    .sort((a, b) => a.nennwertCent - b.nennwertCent);
}

/** Splits a signed Stückelung into the two typed columns. */
export function mengenAus(s: readonly StueckelungDto[]): { gegeben: Mengen; wechselgeld: Mengen } {
  return {
    gegeben: stueckelungMengen(
      s.filter((x) => x.anzahl < 0).map((x) => ({ ...x, anzahl: -x.anzahl })),
    ),
    wechselgeld: stueckelungMengen(s.filter((x) => x.anzahl > 0)),
  };
}

/** Cent handed over minus change received: what the typed counts pay. */
export const bezahltCent = (gegeben: Mengen, wechselgeld: Mengen): number =>
  -stueckelungAus(gegeben, wechselgeld).reduce((s, x) => s + x.nennwertCent * x.anzahl, 0);

// ----- Form <-> draft data

const postenAnzahl = (p: PostenZeile): number => anzahlLesen(p.anzahl) ?? 0;

function postenZuDaten(p: PostenZeile): BelegPosten {
  const gesamtCent =
    p.preisExaktCent !== null && p.art !== 'leergut'
      ? gesamtAusExakt(p.preisExaktCent, postenAnzahl(p))
      : null;
  const basis = {
    text: p.text.trim(),
    anzahlMilli: postenAnzahl(p),
    einzelpreisCent:
      gesamtCent === null
        ? (p.einzelpreisCent ?? 0)
        : einzelpreisAusGesamt(gesamtCent, postenAnzahl(p)),
    gesamtCent,
    steuersatz: p.steuersatz,
    ...(p.preisFormel && { preisFormel: p.preisFormel }),
  };
  if (p.art === 'leergut') {
    return {
      art: 'leergut',
      text: basis.text,
      anzahlMilli: basis.anzahlMilli,
      einzelpreisCent: basis.einzelpreisCent,
      ...(basis.preisFormel && { preisFormel: basis.preisFormel }),
      steuersatz: basis.steuersatz,
      ...(p.eRechnungPosition !== null && { eRechnungPosition: p.eRechnungPosition }),
    };
  }
  if (p.art === 'ware') {
    return {
      art: 'ware',
      anzahlMilli: basis.anzahlMilli,
      einzelpreisCent: basis.einzelpreisCent,
      gesamtCent: basis.gesamtCent,
      ...(basis.preisFormel && { preisFormel: basis.preisFormel }),
      steuersatz: basis.steuersatz,
      wareId: p.wareId,
      gebindeId: p.gebindeId,
      kategorieId: p.kategorieId,
      pfandCent: p.pfandCent,
      ...(p.eRechnungPosition !== null && {
        eRechnungPosition: p.eRechnungPosition,
        ...(p.zuordnungMerken && { zuordnungMerken: true }),
      }),
    };
  }
  return {
    art: 'kategorie',
    kategorieId: p.kategorieId,
    ...basis,
    ...(p.eRechnungPosition !== null && {
      eRechnungPosition: p.eRechnungPosition,
      ...(p.zuordnungMerken && { zuordnungMerken: true }),
    }),
  };
}

/** The draft data as the API stores it. Unreadable inputs become 0 (the check names them). */
export function formularZuDaten(f: BelegFormular): BelegEntwurfDaten {
  const korrekturen =
    f.modus === 'netto' && !formularEigenbeleg(f)
      ? Object.entries(f.korrekturen)
          .map(([satz, k]) => ({
            steuersatz: Number(satz),
            nettoCent: k.nettoCent ?? 0,
            steuerCent: k.steuerCent ?? 0,
          }))
          .filter((k) => k.nettoCent !== 0 || k.steuerCent !== 0)
      : [];
  return {
    rechnungsstellerId: f.rechnungsstellerId,
    belegdatum: f.belegdatum || null,
    fremdNummer: f.fremdNummer.trim() || null,
    modus: f.modus,
    posten: gefuelltePosten(f.posten).map(postenZuDaten),
    korrekturen,
    zahlweg: f.zahlweg,
    bezahldatum: f.zahlweg && f.zahlweg !== 'auslage' && f.bezahldatum ? f.bezahldatum : null,
    fachId: f.zahlweg === 'bar' ? f.fachId : null,
    stueckelung: f.zahlweg === 'bar' ? stueckelungAus(f.gegeben, f.wechselgeld) : [],
    mitgliedId: f.zahlweg === 'auslage' ? f.mitgliedId : null,
    eigenbelegBegruendung: f.eigenbeleg && !f.datei ? f.eigenbelegBegruendung.trim() : null,
    datei: f.datei,
    privat:
      f.privatPositionen.length > 0
        ? { positionen: [...f.privatPositionen], mitgliedId: f.privatMitgliedId }
        : null,
    belegsummeCent: f.belegsummeCent,
    eingereichtBetragCent: f.eingereichtBetragCent,
    rechnungsstellerName: f.rechnungsstellerName.trim() || null,
    notiz: f.notiz.trim() || null,
  };
}

export function datenZuFormular(d: BelegEntwurfDaten): BelegFormular {
  const { gegeben, wechselgeld } = mengenAus(d.stueckelung);
  return {
    rechnungsstellerId: d.rechnungsstellerId,
    belegdatum: d.belegdatum ?? '',
    fremdNummer: d.fremdNummer ?? '',
    modus: d.modus,
    posten: d.posten.length > 0 ? postenSortieren(d.posten.map(postenZuZeile)) : [neuerPosten()],
    korrekturen: Object.fromEntries(
      d.korrekturen.map((k) => [
        k.steuersatz,
        { nettoCent: k.nettoCent, steuerCent: k.steuerCent },
      ]),
    ),
    zahlweg: d.zahlweg,
    bezahldatum: d.bezahldatum ?? '',
    fachId: d.fachId,
    gegeben,
    wechselgeld,
    mitgliedId: d.mitgliedId,
    eigenbeleg: d.eigenbelegBegruendung !== null && !d.datei,
    eigenbelegBegruendung: d.eigenbelegBegruendung ?? '',
    datei: d.datei,
    privatPositionen: d.privat?.positionen ?? [],
    privatMitgliedId: d.privat?.mitgliedId ?? null,
    belegsummeCent: d.belegsummeCent ?? d.eingereichtBetragCent ?? null,
    eingereichtBetragCent: d.eingereichtBetragCent ?? null,
    rechnungsstellerName: d.rechnungsstellerName ?? '',
    notiz: d.notiz ?? '',
  };
}

/** The exact price of a loaded line: `gesamtCent / Anzahl` when that is no whole cent, else null. */
function preisExakt(p: BelegPosten): number | null {
  if (p.art === 'leergut' || (p.gesamtCent ?? null) === null || p.anzahlMilli === 0) return null;
  const exakt = Number(((p.gesamtCent! * 1000) / p.anzahlMilli).toFixed(6));
  return Number.isInteger(exakt) ? null : exakt;
}

function postenZuZeile(p: BelegPosten): PostenZeile {
  const ware = p.art === 'ware' ? p : null;
  return {
    key: neuerKey(),
    art: p.art,
    kategorieId: p.art === 'leergut' ? null : (p.kategorieId ?? null),
    text: p.art === 'ware' ? '' : p.text,
    anzahl: anzahlText(p.anzahlMilli),
    einzelpreisCent: p.einzelpreisCent,
    preisExaktCent: preisExakt(p),
    preisFormel: p.preisFormel ?? null,
    steuersatz: p.steuersatz,
    wareId: ware?.wareId ?? null,
    gebindeId: ware?.gebindeId ?? null,
    pfandCent: ware?.pfandCent ?? null,
    eRechnungPosition: p.eRechnungPosition ?? null,
    zuordnungMerken: p.art !== 'leergut' && (p.zuordnungMerken ?? false),
  };
}

/** Whether the form is an Eigenbeleg (no file, with reason): booked without Vorsteuer. */
export const formularEigenbeleg = (f: Pick<BelegFormular, 'datei' | 'eigenbeleg'>): boolean =>
  f.eigenbeleg && !f.datei;

/** Text under the summaries of an Eigenbeleg. */
export const EIGENBELEG_HINWEIS = 'Eigenbeleg: keine Vorsteuer, der volle Betrag ist Aufwand.';

/** Whether the form holds anything worth saving as a draft (empty rows do not count). */
export function hatInhalt(f: BelegFormular): boolean {
  return (
    f.datei !== null ||
    f.belegdatum !== '' ||
    f.fremdNummer.trim() !== '' ||
    f.zahlweg !== null ||
    f.eigenbelegBegruendung.trim() !== '' ||
    f.notiz.trim() !== '' ||
    f.belegsummeCent !== null ||
    f.posten.some((p) => !postenLeer(p))
  );
}

/** What is missing before the Beleg can be booked, incl. unreadable quantities. */
export function formularFehler(
  f: BelegFormular,
  zeitraeume: readonly Pick<SteuersatzZeitraum, 'ab' | 'regel' | 'ermaessigt'>[],
  eRechnung: ERechnung | null = null,
): BelegFehler[] {
  const eigenbeleg = formularEigenbeleg(f);
  const fehler = belegPruefen(formularZuDaten(f), {
    heute: heuteBerlin(),
    zeitraeume,
    privatCent: privatCentVon(f, eRechnung),
  })
    // An Eigenbeleg has no visible Steuersatz field: its rates are not checked.
    .filter((x) => !(eigenbeleg && x.meldung.includes('gilt am Belegdatum nicht')));
  // Same order and numbering as `formularZuDaten`: the position within the art.
  const zaehler: Record<BelegPostenArt, number> = { ware: 0, kategorie: 0, leergut: 0 };
  gefuelltePosten(f.posten).forEach((p) => {
    const n = postenZeilenLabel(p.art, ++zaehler[p.art]);
    if (p.anzahl.trim() !== '' && anzahlLesen(p.anzahl) === null)
      fehler.push({
        feld: 'posten',
        meldung: `${n}: Die Anzahl ist ungültig, bitte gib z. B. 2 oder 1,5 ein.`,
      });
    if (p.einzelpreisCent === null)
      fehler.push({ feld: 'posten', meldung: `${n}: Bitte gib den Einzelpreis an.` });
    if (p.art === 'leergut' && p.einzelpreisCent !== null && p.einzelpreisCent < 0)
      fehler.push({ feld: 'posten', meldung: `${n}: Das Pfand je Stück darf nicht negativ sein.` });
  });
  return fehler;
}

export const fehlerZu = (fehler: readonly BelegFehler[], feld: string): string | undefined =>
  fehler.find((x) => x.feld === feld)?.meldung;

/** Totals of the form per tax rate (live display). */
export function formularSumme(f: BelegFormular) {
  return belegBerechnen({ ...formularZuDaten(f), eigenbeleg: formularEigenbeleg(f) });
}

/** Deposit (cent, incl. tax) per tax rate: the part of the totals that comes from the Pfand of Ware items. */
export function pfandJeSatz(
  posten: readonly Pick<PostenZeile, 'steuersatz'>[],
  pfandBetraege: readonly number[],
): Record<number, number> {
  const summen: Record<number, number> = {};
  posten.forEach((p, i) => {
    const c = pfandBetraege[i] ?? 0;
    if (c !== 0) summen[p.steuersatz] = (summen[p.steuersatz] ?? 0) + c;
  });
  return summen;
}

/** Tax rates the items use, highest first (the rows of the correction fields). */
export const verwendeteSaetze = (f: BelegFormular): number[] =>
  [...new Set(gefuelltePosten(f.posten).map((p) => p.steuersatz))].sort((a, b) => b - a);

/** Fach counts must pay the Beleg exactly; the German hint, or null when it fits (or is empty). */
export function stueckelungHinweis(
  summeCent: number,
  gegeben: Mengen,
  wechselgeld: Mengen,
): string | null {
  if (mengenLeer(gegeben) && mengenLeer(wechselgeld)) return null;
  const bezahlt = bezahltCent(gegeben, wechselgeld);
  if (bezahlt === summeCent) return null;
  const diff = summeCent - bezahlt;
  // A negative sum is an inflow: the received money (Wechselgeld column) is counted.
  if (summeCent < 0)
    return diff < 0 ? `Es fehlen noch ${cent(-diff)} Eingang.` : `Es sind ${cent(diff)} zu viel.`;
  return diff > 0 ? `Es fehlen noch ${cent(diff)}.` : `Es sind ${cent(-diff)} zu viel.`;
}

const cent = (c: number) =>
  (c / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

// ----- File

const ENDUNG_TYP: Record<string, BelegDateiTyp> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heic',
  xml: 'application/xml',
};

/** The Beleg file type of a picked file; falls back to the extension (HEIC often has no type). */
export function dateiTypVon(datei: { type: string; name: string }): BelegDateiTyp | null {
  const typ = datei.type === 'image/heif' ? 'image/heic' : belegDateiTypNormalisieren(datei.type);
  if ((BELEG_DATEI_TYPEN as readonly string[]).includes(typ)) return typ as BelegDateiTyp;
  const endung = datei.name.split('.').pop()?.toLowerCase() ?? '';
  return ENDUNG_TYP[endung] ?? null;
}

/** Lower-case hex of a digest. */
export const hexVon = (bytes: ArrayBuffer | Uint8Array): string =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Compact file size, e.g. "1,4 MB". */
export function groesseText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024)
    return `${(bytes / 1024).toLocaleString('de-DE', { maximumFractionDigits: 0 })} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
}

// ----- E-invoice: prefill and Teilübernahme (private positions)

/** Gross amount of the private positions (cent); 0 without an e-invoice or private positions. */
export const privatCentVon = (
  f: Pick<BelegFormular, 'privatPositionen'>,
  eRechnung: ERechnung | null,
): number =>
  eRechnung && f.privatPositionen.length > 0
    ? privatanteilBerechnen(eRechnung, f.privatPositionen).bruttoCent
    : 0;

/** The form row of a suggested item of an e-invoice; the exact line amount is kept as the exact price. */
export const vorschlagPostenZuZeile = (
  p: ERechnungVorschlagPosten,
  kategorieId: string | null,
): PostenZeile =>
  postenZuZeile(
    p.art === 'ware'
      ? {
          art: 'ware',
          wareId: p.wareId,
          gebindeId: p.gebindeId,
          kategorieId: p.kategorieId ?? kategorieId,
          eRechnungPosition: p.eRechnungPosition,
          zuordnungMerken: p.zuordnungMerken,
          anzahlMilli: p.anzahlMilli,
          einzelpreisCent: p.einzelpreisCent,
          gesamtCent: p.gesamtCent,
          preisFormel: null,
          steuersatz: p.steuersatz,
          pfandCent: null,
        }
      : p.art === 'leergut'
        ? {
            art: 'leergut',
            text: p.text,
            eRechnungPosition: p.eRechnungPosition,
            anzahlMilli: p.anzahlMilli,
            einzelpreisCent: p.einzelpreisCent,
            preisFormel: null,
            steuersatz: p.steuersatz,
          }
        : {
            art: 'kategorie',
            kategorieId,
            text: p.text,
            eRechnungPosition: p.eRechnungPosition,
            ...(p.zuordnungMerken && { zuordnungMerken: true }),
            anzahlMilli: p.anzahlMilli,
            einzelpreisCent: p.einzelpreisCent,
            gesamtCent: p.gesamtCent,
            preisFormel: null,
            steuersatz: p.steuersatz,
          },
  );

/** Kategorie of the items that come from the e-invoice (the first one that has one), else `vorgabe`. */
export const eRechnungKategorieId = (
  f: Pick<BelegFormular, 'posten'>,
  vorgabe: string | null,
): string | null =>
  f.posten.find((p) => p.eRechnungPosition !== null && p.kategorieId)?.kategorieId ?? vorgabe;

/**
 * Takes the suggestion of an e-invoice into the form: Belegdatum, invoice number, Netto mode, items (without
 * the private positions), corrections and Belegsumme replace the typed ones. `rechnungsstellerId` null keeps
 * the chosen Rechnungssteller. The Bezahldatum follows the Belegdatum as long as it was equal or empty.
 */
export function vorschlagUebernehmen(
  f: BelegFormular,
  v: ERechnungVorschlag,
  kategorieId: string | null,
  rechnungsstellerId: string | null,
): BelegFormular {
  const posten = v.posten
    .filter(
      (p) => p.eRechnungPosition === undefined || !f.privatPositionen.includes(p.eRechnungPosition),
    )
    .map((p) => vorschlagPostenZuZeile(p, kategorieId));
  const belegdatum = v.belegdatum ?? f.belegdatum;
  return {
    ...f,
    rechnungsstellerId: rechnungsstellerId ?? f.rechnungsstellerId,
    belegdatum,
    bezahldatum:
      f.bezahldatum === '' || f.bezahldatum === f.belegdatum ? belegdatum : f.bezahldatum,
    fremdNummer: v.fremdNummer ?? f.fremdNummer,
    modus: v.modus,
    posten: posten.length > 0 ? postenSortieren(posten) : [neuerPosten()],
    korrekturen: Object.fromEntries(
      v.korrekturen.map((k) => [
        k.steuersatz,
        { nettoCent: k.nettoCent, steuerCent: k.steuerCent },
      ]),
    ),
    belegsummeCent: v.belegsummeCent ?? f.belegsummeCent,
  };
}

/** Takes every private position back (their items return) and clears the member of the private part. */
export function privatAlleZuruecknehmen(
  f: BelegFormular,
  modell: ERechnung,
  kategorieId: string | null,
  zuordnungen: readonly PositionsZuordnung[] = [],
): BelegFormular {
  const zurueck = [...f.privatPositionen].reduce(
    (acc, i) => privatUmschalten(acc, modell, i, kategorieId, zuordnungen),
    f,
  );
  return { ...zurueck, privatPositionen: [], privatMitgliedId: null };
}

/**
 * Marks a position of the e-invoice as private (its item leaves the form) or takes it back (its item from the
 * suggestion comes back with the given Kategorie).
 */
export function privatUmschalten(
  f: BelegFormular,
  modell: ERechnung,
  index: number,
  kategorieId: string | null,
  zuordnungen: readonly PositionsZuordnung[] = [],
): BelegFormular {
  if (f.privatPositionen.includes(index)) {
    const privatPositionen = f.privatPositionen.filter((i) => i !== index);
    const vorschlag = eRechnungVorbelegung(modell, kategorieId, zuordnungen).posten.find(
      (p) => p.eRechnungPosition === index,
    );
    const posten = f.posten.filter((p) => !postenLeer(p));
    return {
      ...f,
      privatPositionen,
      privatMitgliedId: privatPositionen.length > 0 ? f.privatMitgliedId : null,
      posten: vorschlag
        ? postenHinzufuegen(posten, vorschlagPostenZuZeile(vorschlag, kategorieId))
        : f.posten,
    };
  }
  const rest = f.posten.filter((p) => p.eRechnungPosition !== index);
  return {
    ...f,
    privatPositionen: [...f.privatPositionen, index].sort((a, b) => a - b),
    posten: rest.length > 0 ? rest : [neuerPosten()],
  };
}

/** What happens with the private part of a Teilübernahme, by Zahlweg; null while no Zahlweg is chosen. */
export function privatHinweis(zahlweg: Zahlweg | null, vereinsCent: number): string | null {
  if (zahlweg === 'auslage') return `Erstattet wird nur der Vereinsanteil (${cent(vereinsCent)}).`;
  if (zahlweg) return 'Der Privatanteil wird auf „Forderungen an Mitglieder“ gebucht.';
  return null;
}

/** The form without anything that refers to the stored e-invoice (the file was removed or replaced). */
export const ohneERechnung = (f: BelegFormular): BelegFormular => ({
  ...f,
  privatPositionen: [],
  privatMitgliedId: null,
  posten: f.posten.map((p) =>
    p.eRechnungPosition === null ? p : { ...p, eRechnungPosition: null, zuordnungMerken: false },
  ),
});

/** Switches "Zuordnung merken" of the item with this key (only items of an e-invoice have it). */
export const zuordnungMerkenUmschalten = (f: BelegFormular, key: string): BelegFormular => ({
  ...f,
  posten: f.posten.map((p) =>
    p.key === key && p.eRechnungPosition !== null && p.art !== 'leergut'
      ? { ...p, zuordnungMerken: !p.zuordnungMerken }
      : p,
  ),
});

/**
 * Turns a Kategorie item of an e-invoice into a Ware item of the given Ware: Anzahl = invoice quantity, the
 * exact line amount and the Steuersatz stay, no deposit (the
 * invoice is authoritative), Kategorie from the Ware (else the item's), "Zuordnung merken" on.
 */
export function wareZuordnen(
  p: PostenZeile,
  position: { mengeMilli: number },
  ware: Pick<BelegWareDto, 'id' | 'kategorieId'>,
  gebindeId: string,
): PostenZeile {
  const alt = postenZuDaten(p);
  const gesamtCent = alt.art === 'leergut' ? 0 : postenBetrag(alt);
  const anzahlMilli = position.mengeMilli;
  const exakt = anzahlMilli === 0 ? null : Number(((gesamtCent * 1000) / anzahlMilli).toFixed(6));
  return {
    ...p,
    art: 'ware',
    wareId: ware.id,
    gebindeId,
    pfandCent: null,
    kategorieId: ware.kategorieId ?? p.kategorieId,
    text: '',
    anzahl: anzahlText(anzahlMilli),
    einzelpreisCent: einzelpreisAusGesamt(gesamtCent, anzahlMilli),
    preisExaktCent: exakt !== null && !Number.isInteger(exakt) ? exakt : null,
    preisFormel: null,
    zuordnungMerken: true,
  };
}

/**
 * Gebinde (and deposit) of a Ware item after its Ware was edited: a Gebinde newly added to the Ware (not in `vorher`)
 * is chosen, else the current one stays while the Ware still has it, else the Ware's standard Gebinde. The deposit
 * follows only a changed Gebinde and per `pfandFuerGebinde` (items of an e-invoice never get one).
 * Null: the Ware is gone, nothing changes.
 */
/** Deposit per Gebinde for an item: from the Gebinde, but never for items of an e-invoice (the invoice rules, no double count). */
export function pfandFuerGebinde(
  p: { eRechnungPosition: number | null },
  ware: { gebinde: readonly { id: string; pfandGesamtCent: number | null }[] } | undefined,
  gebindeId: string | null,
): number | null {
  if (p.eRechnungPosition !== null) return null;
  return ware?.gebinde.find((g) => g.id === gebindeId)?.pfandGesamtCent ?? null;
}

export function gebindeNachWareBearbeitung(
  vorher: { gebinde: readonly { id: string }[] } | undefined,
  nachher:
    | {
        gebinde: readonly { id: string; pfandGesamtCent: number | null }[];
        standardGebindeId: string | null;
      }
    | undefined,
  aktuellGebindeId: string | null,
  p: { eRechnungPosition: number | null },
): { gebindeId: string | null; pfandCent?: number | null } | null {
  if (!nachher) return null;
  const alt = new Set(vorher?.gebinde.map((g) => g.id));
  const neu = nachher.gebinde.find((g) => !alt.has(g.id));
  if (!neu && nachher.gebinde.some((g) => g.id === aktuellGebindeId))
    return { gebindeId: aktuellGebindeId };
  const g = neu ?? nachher.gebinde.find((x) => x.id === nachher.standardGebindeId);
  const gewaehlt = g ?? (nachher.gebinde.length === 1 ? nachher.gebinde[0] : undefined);
  return {
    gebindeId: gewaehlt?.id ?? null,
    pfandCent: pfandFuerGebinde(p, nachher, gewaehlt?.id ?? null),
  };
}

/** One mapping that booking will remember: the invoice text and where it points to. */
export interface GemerkteZuordnung {
  key: string;
  rechnungstext: string;
  ziel: string;
}

/**
 * The mappings booking remembers (items of the e-invoice with "Zuordnung merken"), for the summary before booking:
 * Ware items show Ware and Gebinde, Kategorie items Artikel and Kategorie.
 */
export function gemerkteZuordnungen(
  posten: readonly PostenZeile[],
  eRechnung: Pick<ERechnung, 'positionen'> | null,
  waren: readonly BelegWareDto[],
  kategorieName: (id: string | null) => string,
): GemerkteZuordnung[] {
  return posten.flatMap((p) => {
    if (!eRechnung || p.eRechnungPosition === null || p.art === 'leergut' || !p.zuordnungMerken)
      return [];
    const position = eRechnung.positionen[p.eRechnungPosition];
    if (!position) return [];
    const rechnungstext = position.text.trim() || `Position ${p.eRechnungPosition + 1}`;
    if (p.art === 'kategorie')
      return [
        {
          key: p.key,
          rechnungstext,
          ziel: `Artikel ${p.text.trim() || '–'} → ${kategorieName(p.kategorieId) || 'ohne Kategorie'}`,
        },
      ];
    const ware = waren.find((w) => w.id === p.wareId);
    const gebinde = ware?.gebinde.find((g) => g.id === p.gebindeId);
    return [
      {
        key: p.key,
        rechnungstext,
        ziel: `${ware?.name ?? 'Ware'}${gebinde ? ` · ${gebinde.bezeichnung}` : ''}`,
      },
    ];
  });
}

/**
 * Whether a Ware item offers "Als Standardkategorie der Warengruppe speichern": the chosen Kategorie differs from
 * the Kategorie the Warengruppe of the Ware suggests (also when the group has none yet).
 */
export const standardKategorieAnbieten = (
  p: Pick<PostenZeile, 'art' | 'kategorieId'>,
  ware: Pick<BelegWareDto, 'warengruppeId' | 'kategorieId'> | undefined,
): boolean =>
  p.art === 'ware' &&
  !!ware?.warengruppeId &&
  p.kategorieId !== null &&
  p.kategorieId !== ware.kategorieId;
