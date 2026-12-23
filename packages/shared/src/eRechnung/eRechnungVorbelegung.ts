import { einzelpreisAusGesamt, postenBetrag, type BelegKorrektur } from '../belege';
import { E_RECHNUNG_TYP_GUTSCHRIFT, type ERechnung } from './eRechnungTypen';
import { zuordnungFinden, type PositionsZuordnung } from './eRechnungZuordnung';

/** Rounds half away from zero. */
const runde = (x: number): number => (x < 0 ? -Math.round(-x) : Math.round(x));

/** One Kategorie item of the suggestion (shape of `belegPostenKategorieSchema` with the e-invoice link). */
export interface ERechnungVorschlagKategoriePosten {
  art: 'kategorie';
  kategorieId: string | null;
  text: string;
  anzahlMilli: number;
  einzelpreisCent: number;
  gesamtCent: number;
  steuersatz: number;
  /** Index into `ERechnung.positionen`; absent for allowances and charges on document level. */
  eRechnungPosition?: number;
  /** Set for items prefilled from a stored mapping: remember it again when booking. */
  zuordnungMerken?: boolean;
}

/**
 * One Ware item from a stored mapping (shape of `belegPostenWareSchema`): never carries a deposit, the
 * invoice is authoritative (a deposit counts only as its own Leergut position). `gesamtCent` is the exact
 * (discounted) net line amount of the position.
 */
export interface ERechnungVorschlagWarePosten {
  art: 'ware';
  wareId: string;
  gebindeId: string;
  kategorieId: string | null;
  anzahlMilli: number;
  einzelpreisCent: number;
  gesamtCent: number;
  steuersatz: number;
  pfandCent: null;
  eRechnungPosition: number;
  zuordnungMerken: true;
}

/**
 * One Leergut item (deposit or returned empties, shape of `belegPostenLeergutSchema`): a negative
 * `anzahlMilli` is deposit paid (positive amount), a positive one a return (negative amount).
 */
export interface ERechnungVorschlagLeergutPosten {
  art: 'leergut';
  text: string;
  anzahlMilli: number;
  einzelpreisCent: number;
  steuersatz: number;
  eRechnungPosition: number;
}

export type ERechnungVorschlagPosten =
  | ERechnungVorschlagKategoriePosten
  | ERechnungVorschlagWarePosten
  | ERechnungVorschlagLeergutPosten;

/** Positions whose text names a deposit or returned empties. */
const PFAND_TEXT = /pfand|leergut/i;

/** Suggestion for a Beleg draft (fits `BelegEntwurfDatenInput`). */
export interface ERechnungVorschlag {
  belegdatum: string | null;
  fremdNummer: string | null;
  modus: 'netto';
  posten: ERechnungVorschlagPosten[];
  /** Cents the invoice rounds differently from `belegBerechnen` (at most 10 ct per rate are valid). */
  korrekturen: BelegKorrektur[];
  /** Gross total of the invoice (BT-112, else net plus tax). */
  belegsummeCent: number | null;
  /** German notes for the Finanzer:in (e.g. Gutschrift). */
  hinweise: string[];
}

const TEXT_MAX = 100;
const kuerzen = (t: string): string => (t.length > TEXT_MAX ? `${t.slice(0, TEXT_MAX - 1)}…` : t);

/**
 * Prefill of a Beleg draft from an e-invoice: Netto mode, one Kategorie item per position (exact line
 * amount as `gesamtCent`), allowances and charges on document level as own items, rounding differences per
 * tax rate as `korrekturen`. `kategorieId` is the suggested Kategorie for all items (null: the user picks).
 * A Gutschrift (381) gets negative amounts; its Belegsumme is negative. A position with a stored mapping
 * (`zuordnungen` of the Rechnungssteller, key Artikelnummer, GTIN, then text) becomes a Ware item
 * (count = quantity times factor) or a Kategorie item with the mapped Artikel name and Kategorie; a mapping
 * wins over the Pfand/Leergut detection by text.
 */
export function eRechnungVorbelegung(
  modell: ERechnung,
  kategorieId: string | null = null,
  zuordnungen: readonly PositionsZuordnung[] = [],
): ERechnungVorschlag {
  const gutschrift = modell.typ === E_RECHNUNG_TYP_GUTSCHRIFT;
  const vorzeichen = gutschrift ? -1 : 1;
  const hinweise: string[] = [];
  if (gutschrift)
    hinweise.push(
      'Das ist eine Gutschrift: Die Beträge sind negativ (Erstattung durch den Rechnungssteller).',
    );
  if (modell.typ === '384')
    hinweise.push(
      'Das ist eine Korrekturrechnung: Prüfe, ob die ursprüngliche Rechnung schon gebucht ist.',
    );
  if (modell.waehrung && modell.waehrung !== 'EUR')
    hinweise.push(
      `Die Rechnung lautet auf ${modell.waehrung}, die Beträge sind nicht umgerechnet.`,
    );

  let pfandAnzahl = 0;
  const posten: ERechnungVorschlagPosten[] = modell.positionen.map((p, i) => {
    const gesamtCent = vorzeichen * p.nettoCent;
    const text = kuerzen(p.text.trim() || `Position ${p.nummer ?? i + 1}`);
    const z = zuordnungFinden(zuordnungen, p);
    if (z?.ziel === 'ware') {
      const anzahlMilli = runde((p.mengeMilli * z.faktorMilli) / 1000);
      return {
        art: 'ware',
        wareId: z.wareId,
        gebindeId: z.gebindeId,
        kategorieId: z.kategorieId ?? kategorieId,
        anzahlMilli,
        einzelpreisCent: einzelpreisAusGesamt(gesamtCent, anzahlMilli),
        gesamtCent,
        steuersatz: p.steuersatz,
        pfandCent: null,
        eRechnungPosition: i,
        zuordnungMerken: true,
      };
    }
    if (z?.ziel === 'kategorie')
      return {
        art: 'kategorie',
        kategorieId: z.kategorieId,
        text: kuerzen(z.artikel),
        anzahlMilli: p.mengeMilli,
        einzelpreisCent: einzelpreisAusGesamt(gesamtCent, p.mengeMilli),
        gesamtCent,
        steuersatz: p.steuersatz,
        eRechnungPosition: i,
        zuordnungMerken: true,
      };
    if (PFAND_TEXT.test(p.text) && p.mengeMilli !== 0 && gesamtCent !== 0) {
      pfandAnzahl++;
      const menge = Math.abs(p.mengeMilli);
      return {
        art: 'leergut',
        text,
        anzahlMilli: gesamtCent > 0 ? -menge : menge,
        einzelpreisCent: einzelpreisAusGesamt(Math.abs(gesamtCent), menge),
        steuersatz: p.steuersatz,
        eRechnungPosition: i,
      };
    }
    return {
      art: 'kategorie',
      kategorieId,
      text,
      anzahlMilli: p.mengeMilli,
      einzelpreisCent: einzelpreisAusGesamt(gesamtCent, p.mengeMilli),
      gesamtCent,
      steuersatz: p.steuersatz,
      eRechnungPosition: i,
    };
  });
  if (pfandAnzahl > 0)
    hinweise.push(
      `${pfandAnzahl} ${pfandAnzahl === 1 ? 'Position' : 'Positionen'} als Pfand/Leergut erkannt, ${pfandAnzahl === 1 ? 'sie steht' : 'sie stehen'} unter Leergut und ${pfandAnzahl === 1 ? 'bucht' : 'buchen'} auf „Pfand/Leergut“.`,
    );
  for (const n of modell.nachlaesse) {
    const gesamtCent = vorzeichen * (n.art === 'nachlass' ? -n.betragCent : n.betragCent);
    posten.push({
      art: 'kategorie',
      kategorieId,
      text: kuerzen(n.grund?.trim() || (n.art === 'nachlass' ? 'Nachlass' : 'Zuschlag')),
      anzahlMilli: 1000,
      einzelpreisCent: gesamtCent,
      gesamtCent,
      steuersatz: n.steuersatz,
    });
  }

  // Per tax rate: what the invoice states (BT-116/BT-117) minus what `belegBerechnen` calculates.
  const summen = new Map<number, number>();
  for (const p of posten) {
    const betrag = p.art === 'leergut' ? postenBetrag(p) : p.gesamtCent;
    summen.set(p.steuersatz, (summen.get(p.steuersatz) ?? 0) + betrag);
  }
  const korrekturen: BelegKorrektur[] = [];
  for (const [satz, summe] of summen) {
    const eintraege = modell.steuern.filter((s) => s.steuersatz === satz);
    if (eintraege.length === 0) continue;
    const nettoCent = vorzeichen * eintraege.reduce((t, s) => t + s.grundlageCent, 0) - summe;
    const steuerCent =
      vorzeichen * eintraege.reduce((t, s) => t + s.steuerCent, 0) - runde((summe * satz) / 10000);
    if (nettoCent !== 0 || steuerCent !== 0)
      korrekturen.push({ steuersatz: satz, nettoCent, steuerCent });
  }

  const s = modell.summen;
  const brutto =
    s.bruttoCent ??
    (s.nettoCent !== null && s.steuerCent !== null ? s.nettoCent + s.steuerCent : null);
  return {
    belegdatum: modell.datum,
    fremdNummer: modell.nummer,
    modus: 'netto',
    posten,
    korrekturen,
    belegsummeCent: brutto === null ? null : vorzeichen * brutto,
    hinweise,
  };
}
