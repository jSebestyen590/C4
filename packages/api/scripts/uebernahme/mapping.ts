import type { SteuersatzArt } from '@c4/shared';
import type { Datensatz } from './csv';

/** Trim, lower case, collapse whitespace: the key for name matches. */
export const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Number from Access ("1.5000", "1,5", ""), null when empty or not a number. */
export function zahl(s: string | undefined): number | null {
  const t = (s ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Money from Access ("1.5000") in whole cents; empty counts as 0. */
export const centAus = (s: string | undefined): number => Math.round((zahl(s) ?? 0) * 100);

/** ISO date (first 10 characters) or ''. */
export function datumAus(s: string | undefined): string {
  const m = /^\d{4}-\d{2}-\d{2}/.exec((s ?? '').trim());
  return m ? m[0] : '';
}

/** 0.19/0.16 -> regel, 0.07/0.05 -> ermaessigt, 0 -> keine; anything else null. */
export function steuersatzArtAus(s: string | undefined): SteuersatzArt | null {
  const n = zahl(s);
  if (n === null) return null;
  const nah = (x: number) => Math.abs(n - x) < 0.0005;
  if (nah(0.19) || nah(0.16)) return 'regel';
  if (nah(0.07) || nah(0.05)) return 'ermaessigt';
  if (nah(0)) return 'keine';
  return null;
}

export interface GebindeVorschlag {
  menge: number | null;
  einheit: 'l' | 'kg' | 'stk' | null;
  verpackungseinheit: 'flasche' | 'kasten' | 'fass' | 'packung';
  pfandCent: number | null;
  unterAccessId: string;
  unterAnzahl: number | null;
  hinweis: string;
}

/** Access Gebinde (Kolli, Volumen, Einheit, Pfand, Untereinheit) -> proposal for the app's Gebinde. */
export function gebindeVorschlag(g: Datensatz): GebindeVorschlag {
  const pfand = g.Pfand !== undefined && g.Pfand.trim() !== '' ? centAus(g.Pfand) : null;
  const pfandCent = pfand === null || pfand === 0 ? null : pfand;
  const unter = (g.Untereinheit ?? '').trim();
  const kolli = zahl(g.Kolli);
  const volumen = zahl(g.Volumen);
  const einheit = norm(g.Einheit ?? '');
  const basis = { pfandCent, unterAccessId: '', unterAnzahl: null, hinweis: '' };
  if (unter !== '' && unter !== '0') {
    return {
      ...basis,
      menge: null,
      einheit: null,
      verpackungseinheit: 'kasten',
      unterAccessId: unter,
      unterAnzahl: kolli === null ? null : Math.round(kolli),
      hinweis: 'Obergebinde (Kolli = Anzahl der Untergebinde)',
    };
  }
  const kolliHinweis = kolli !== null && kolli > 1 ? `Kolli ${kolli} ignoriert. ` : '';
  if (einheit === 'l') {
    return {
      ...basis,
      menge: volumen,
      einheit: 'l',
      verpackungseinheit: volumen !== null && volumen >= 10 ? 'fass' : 'flasche',
      hinweis: kolliHinweis,
    };
  }
  if (einheit === 'kg') {
    return {
      ...basis,
      menge: volumen,
      einheit: 'kg',
      verpackungseinheit: 'packung',
      hinweis: kolliHinweis,
    };
  }
  if (einheit === 'flasche') {
    return {
      ...basis,
      menge: 1,
      einheit: 'stk',
      verpackungseinheit: 'flasche',
      hinweis: kolliHinweis,
    };
  }
  if (einheit === 'stück' || einheit === 'stueck' || einheit === 'rahmen') {
    return {
      ...basis,
      menge: 1,
      einheit: 'stk',
      verpackungseinheit: 'packung',
      hinweis: kolliHinweis,
    };
  }
  return {
    ...basis,
    menge: volumen,
    einheit: null,
    verpackungseinheit: 'packung',
    hinweis: `Einheit „${g.Einheit ?? ''}“ unbekannt: bitte von Hand ausfüllen. `,
  };
}

/** Name of a Empfänger: "Vorname Nachname", else the Abteilung. */
export function empfaengerName(e: Datensatz): string {
  const person = [e.Vorname, e.Nachname]
    .map((x) => (x ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return person || (e.Abteilung ?? '').trim();
}

/** Structured address parts of an Empfänger; `land` defaults to `DE` (Access has no country). */
export function anschriftFelder(e: Datensatz): {
  strasse: string;
  plz: string;
  ort: string;
  land: string;
} {
  const t = (x: string | undefined) => (x ?? '').trim();
  return {
    strasse: [t(e.Strasse), t(e.Hausnummer)].filter(Boolean).join(' '),
    plz: t(e.PLZ),
    ort: t(e.Ort),
    land: 'DE',
  };
}

/**
 * Name incl. Abteilung and c/o: the app has no extra address line, so they are appended to the name
 * ("Name, Abteilung, c/o X"). `zuLang` when the result exceeds the name limit of 120 characters
 * (then the plain name is returned).
 */
export function empfaengerNameMitZusatz(e: Datensatz): { name: string; zuLang: boolean } {
  const t = (x: string | undefined) => (x ?? '').trim();
  const name = empfaengerName(e);
  const abteilung = t(e.Abteilung) === name ? '' : t(e.Abteilung);
  const co = t(e.c_o);
  const voll = [name, abteilung, co && !/^c\/o\b/i.test(co) ? `c/o ${co}` : co]
    .filter(Boolean)
    .join(', ');
  return voll.length > 120 ? { name, zuLang: true } : { name: voll, zuLang: false };
}

/** E-Mail from an Access hyperlink memo like `text#mailto:x@y.de#` (or a plain address). */
export function emailAusHyperlink(s: string | undefined): string {
  const t = (s ?? '').trim();
  if (t === '') return '';
  const teile = t
    .split('#')
    .map((x) => x.trim())
    .filter(Boolean);
  const mailto = teile.find((x) => x.toLowerCase().startsWith('mailto:'));
  const kandidat = mailto ?? teile.find((x) => x.includes('@')) ?? teile[0] ?? '';
  return kandidat.replace(/^mailto:/i, '').trim();
}

/** Value of one Strich in the Buch (fixed in Access): 1,10 €. */
export const STRICHWERT_CENT = 110;

/**
 * Buch balance as in Access: Anfangsbestand + sum(Abzahlung - Striche * 1,10 EUR - Cash), in whole cents.
 * `bis` (ISO date) keeps only Abrechnungen dated on or before it.
 */
export function saldoBerechnen(
  anfangsbestand: string | undefined,
  abrechnungen: Datensatz[],
  bis?: string,
): number {
  let summe = centAus(anfangsbestand);
  for (const a of abrechnungen) {
    if (bis && datumAus(a.Datum) > bis) continue;
    const striche = Math.round(zahl(a.Striche) ?? 0);
    summe += centAus(a.Abzahlung) - striche * STRICHWERT_CENT - centAus(a.Cash);
  }
  return summe;
}
