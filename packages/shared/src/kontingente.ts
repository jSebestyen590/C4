import { z } from 'zod';
import { idempotenzSchluessel, type FinanzMitgliedDto } from './finanzen';

// Getränke-Kontingente je Event (see docs/kontingente.md): a sub-ledger without journal bookings. All
// money moves in cash through the Eventkasse. Entries and Abschlüsse are only ever inserted; a
// correction is a Storno row (negative amount, `stornoVon`, reason).

export const KONTINGENT_ARTEN = ['vorauszahlung', 'nachtraeglich'] as const;
export type KontingentArt = (typeof KONTINGENT_ARTEN)[number];

export const KONTINGENT_EINTRAG_TYPEN = ['einzahlung', 'verbrauch'] as const;
export type KontingentEintragTyp = (typeof KONTINGENT_EINTRAG_TYPEN)[number];

export const KONTINGENT_ABSCHLUSS_ARTEN = ['rest_ausgezahlt', 'bar_bezahlt', 'rechnung'] as const;
export type KontingentAbschlussArt = (typeof KONTINGENT_ABSCHLUSS_ARTEN)[number];

/** Most vorgefertigte Beträge in the list. */
export const KONTINGENT_BETRAEGE_MAX = 30;
/** Largest single amount (100,000.00 EUR). */
export const KONTINGENT_BETRAG_MAX_CENT = 100_000_00;
export const KONTINGENT_FORMEL_MAX = 500;

// ----- Pure logic

export interface KontingentStandEintrag {
  typ: KontingentEintragTyp;
  /** Signed: a Storno row carries the negated amount of its original. */
  betragCent: number;
}

export interface KontingentStandAbschluss {
  id: string;
  art: KontingentAbschlussArt;
  betragCent: number;
  stornoVon: string | null;
}

export interface KontingentStand<A extends KontingentStandAbschluss = KontingentStandAbschluss> {
  eingezahltCent: number;
  verbrauchtCent: number;
  /** Einzahlungen minus Verbrauch (negative only for a Nachträglich-Kontingent, where it is meaningless). */
  restCent: number;
  /** The valid Abschluss: the newest one without a reversal row; null when open. */
  abschluss: A | null;
}

/**
 * The state of a Kontingent from its rows (entries and Abschlüsse in chronological order, Storno rows
 * included).
 */
export function kontingentStand<A extends KontingentStandAbschluss>(
  eintraege: readonly KontingentStandEintrag[],
  abschluesse: readonly A[],
): KontingentStand<A> {
  let eingezahltCent = 0;
  let verbrauchtCent = 0;
  for (const e of eintraege) {
    if (e.typ === 'einzahlung') eingezahltCent += e.betragCent;
    else verbrauchtCent += e.betragCent;
  }
  const storniert = new Set(abschluesse.flatMap((a) => (a.stornoVon ? [a.stornoVon] : [])));
  const gueltig = abschluesse.filter((a) => a.stornoVon === null && !storniert.has(a.id));
  return {
    eingezahltCent,
    verbrauchtCent,
    restCent: eingezahltCent - verbrauchtCent,
    abschluss: gueltig.at(-1) ?? null,
  };
}

/** The amount an Abschluss of this Art has to carry for the current state; null for a wrong Art. */
export function kontingentAbschlussBetragCent(
  kontingentArt: KontingentArt,
  abschlussArt: KontingentAbschlussArt,
  stand: Pick<KontingentStand, 'restCent' | 'verbrauchtCent'>,
): number | null {
  if (kontingentArt === 'vorauszahlung') {
    return abschlussArt === 'rest_ausgezahlt' ? stand.restCent : null;
  }
  return abschlussArt === 'bar_bezahlt' || abschlussArt === 'rechnung'
    ? stand.verbrauchtCent
    : null;
}

/** A button of the Betragsliste with how often it was tapped. */
export interface KontingentAuswahl {
  bezeichnung: string | null;
  betragCent: number;
  anzahl: number;
}

const zahlText = (cent: number) =>
  new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    cent / 100,
  );

/**
 * Amount and formula text of an entry built from tapped buttons plus an optional free expression:
 * `2 × Bier 1,50 + 3,00`. `frei` is the text the user typed and its evaluated amount.
 */
export function formelAusAuswahl(
  auswahl: readonly KontingentAuswahl[],
  frei?: { ausdruck: string; betragCent: number } | null,
): { betragCent: number; formel: string } {
  const teile: string[] = [];
  let betragCent = 0;
  for (const a of auswahl) {
    if (a.anzahl <= 0) continue;
    betragCent += a.anzahl * a.betragCent;
    const name = a.bezeichnung ? `${a.bezeichnung} ` : '';
    teile.push(`${a.anzahl > 1 ? `${a.anzahl} × ` : ''}${name}${zahlText(a.betragCent)}`);
  }
  const ausdruck = frei?.ausdruck.trim();
  if (frei && ausdruck) {
    betragCent += frei.betragCent;
    teile.push(ausdruck);
  }
  const formel = teile.join(' + ');
  return {
    betragCent,
    formel:
      formel.length > KONTINGENT_FORMEL_MAX
        ? `${formel.slice(0, KONTINGENT_FORMEL_MAX - 1)}…`
        : formel,
  };
}

// ----- Input schemas

const betragFeld = z
  .number('Bitte gib einen Betrag an.')
  .int('Beträge müssen ganze Cent sein.')
  .min(1, 'Der Betrag muss größer als 0 sein.')
  .max(KONTINGENT_BETRAG_MAX_CENT, 'Der Betrag ist zu groß.');

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Höchstens ${max} Zeichen erlaubt.`)
    .nullish()
    .transform((v) => (v ? v : null));

const begruendung = z
  .string('Bitte gib eine Begründung an.')
  .trim()
  .min(1, 'Bitte gib eine Begründung an.')
  .max(500, 'Höchstens 500 Zeichen erlaubt.');

/** Selected preset amounts of one Kontingent (order = display order, no duplicates). */
export const kontingentTastenSchema = z
  .array(
    z.object({
      bezeichnung: optText(40),
      betragCent: betragFeld,
    }),
  )
  .max(KONTINGENT_BETRAEGE_MAX, `Höchstens ${KONTINGENT_BETRAEGE_MAX} Beträge erlaubt.`)
  .superRefine((liste, ctx) => {
    const gesehen = new Set<string>();
    for (const t of liste) {
      const key = `${t.bezeichnung ?? ''}|${t.betragCent}`;
      if (gesehen.has(key)) {
        ctx.addIssue({ code: 'custom', message: 'Ein Betrag ist doppelt gewählt.' });
        return;
      }
      gesehen.add(key);
    }
  });
export type KontingentTastenEingabe = z.output<typeof kontingentTastenSchema>;

/** Body of `PUT /api/kontingente/:id/tasten`. */
export const kontingentTastenBodySchema = z.object({ tasten: kontingentTastenSchema });

/** Body of `POST /api/kontingente`. `einzahlungCent` is required for a Vorauszahlung and forbidden otherwise. */
export const kontingentEingabeSchema = z
  .object({
    idempotenzSchluessel,
    eventId: z.string('Das Event fehlt.').min(1, 'Das Event fehlt.'),
    art: z.enum(KONTINGENT_ARTEN, 'Bitte wähle die Art.'),
    mitgliedSub: z
      .string()
      .min(1)
      .nullish()
      .transform((v) => v ?? null),
    externName: optText(100),
    notiz: optText(500),
    einzahlungCent: betragFeld.nullish().transform((v) => v ?? null),
    /** Chosen preset amounts (must come from the current list). */
    tasten: kontingentTastenSchema.default([]),
  })
  .superRefine((v, ctx) => {
    if ((v.mitgliedSub === null) === (v.externName === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['mitgliedSub'],
        message: 'Bitte wähle ein Mitglied oder gib einen Namen an.',
      });
    }
    if (v.art === 'vorauszahlung' && v.einzahlungCent === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['einzahlungCent'],
        message: 'Bitte gib die Einzahlung an.',
      });
    }
    if (v.art === 'nachtraeglich' && v.einzahlungCent !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['einzahlungCent'],
        message: 'Ein nachträgliches Kontingent hat keine Einzahlung.',
      });
    }
  });
export type KontingentEingabe = z.output<typeof kontingentEingabeSchema>;

/** Body of `POST /api/kontingente/:id/eintraege`. */
export const kontingentEintragEingabeSchema = z.object({
  idempotenzSchluessel,
  typ: z.enum(KONTINGENT_EINTRAG_TYPEN, 'Bitte wähle die Art des Eintrags.'),
  betragCent: betragFeld,
  formel: optText(KONTINGENT_FORMEL_MAX),
});
export type KontingentEintragEingabe = z.output<typeof kontingentEintragEingabeSchema>;

/** Body of both Storno routes. */
export const kontingentStornoSchema = z.object({ idempotenzSchluessel, begruendung });
export type KontingentStornoEingabe = z.output<typeof kontingentStornoSchema>;

/** Body of `POST /api/kontingente/:id/abschluss`; `erwartetCent` is the amount the client saw. */
export const kontingentAbschlussEingabeSchema = z.object({
  idempotenzSchluessel,
  art: z.enum(KONTINGENT_ABSCHLUSS_ARTEN, 'Bitte wähle die Art des Abschlusses.'),
  erwartetCent: z
    .number('Der erwartete Betrag fehlt.')
    .int('Beträge müssen ganze Cent sein.')
    .min(0, 'Der Betrag darf nicht negativ sein.')
    .max(KONTINGENT_BETRAG_MAX_CENT),
  notiz: optText(500),
});
export type KontingentAbschlussEingabe = z.output<typeof kontingentAbschlussEingabeSchema>;

/** Body of `PUT /api/kontingent-betraege`: replaces the whole list (order = position). */
export const kontingentBetraegeSchema = z.object({
  betraege: z
    .array(
      z.object({
        bezeichnung: optText(40),
        betragCent: betragFeld,
      }),
    )
    .max(KONTINGENT_BETRAEGE_MAX, `Höchstens ${KONTINGENT_BETRAEGE_MAX} Beträge erlaubt.`),
});
export type KontingentBetraegeEingabe = z.output<typeof kontingentBetraegeSchema>;

/** Query `?status=` of `GET /api/finanzen/kontingente`. */
export const KONTINGENT_UEBERSICHT_STATI = ['offen', 'rechnung', 'alle'] as const;
export type KontingentUebersichtStatus = (typeof KONTINGENT_UEBERSICHT_STATI)[number];

// ----- DTOs

export interface KontingentAbschlussDto {
  id: string;
  art: KontingentAbschlussArt;
  /** Negative on a Storno row. */
  betragCent: number;
  notiz: string | null;
  stornoVon: string | null;
  stornoBegruendung: string | null;
  /** True once a Storno row points at it. */
  storniert: boolean;
  /** The open Rechnungsentwurf of this Abschluss (Art `rechnung`); null once the Rechnung is issued. */
  rechnungsentwurfId: string | null;
  /** The Rechnung issued from that draft. */
  rechnungId: string | null;
  rechnungNummer: string | null;
  erstelltAm: string;
  erstelltVon: FinanzMitgliedDto | null;
}

export interface KontingentStandDto {
  eingezahltCent: number;
  verbrauchtCent: number;
  restCent: number;
  /** The valid Abschluss; null while open. */
  abschluss: KontingentAbschlussDto | null;
}

export interface KontingentDto {
  id: string;
  eventId: string;
  art: KontingentArt;
  /** Recipient: a member or an external name, exactly one. */
  mitglied: FinanzMitgliedDto | null;
  externName: string | null;
  notiz: string | null;
  erstelltAm: string;
  stand: KontingentStandDto;
}

export interface KontingentEintragDto {
  id: string;
  typ: KontingentEintragTyp;
  /** Negative on a Storno row. */
  betragCent: number;
  formel: string | null;
  stornoVon: string | null;
  stornoBegruendung: string | null;
  storniert: boolean;
  erstelltAm: string;
  erstelltVon: FinanzMitgliedDto | null;
}

export interface KontingentDetailDto extends KontingentDto {
  /** Newest first. */
  eintraege: KontingentEintragDto[];
  /** Newest first, Storno rows included. */
  abschluesse: KontingentAbschlussDto[];
  event: KontingentEventDto;
  /** The Kontingent's own amount buttons in display order. */
  tasten: KontingentTasteDto[];
}

export interface KontingentTasteDto {
  bezeichnung: string | null;
  betragCent: number;
}

export interface KontingentEventDto {
  id: string;
  /** The Kategorie's name when the event has no title. */
  titel: string;
  beginn: string;
  abgesagt: boolean;
}

export interface KontingentBetragDto {
  id: string;
  bezeichnung: string | null;
  betragCent: number;
}

/** Row of the Finanzen list over all events. */
export interface KontingentUebersichtDto extends KontingentDto {
  event: KontingentEventDto;
  /** Open Rechnungsentwurf of the valid Abschluss, if there is one. */
  rechnungsentwurfId: string | null;
  /** The Rechnung issued from the draft of the valid Abschluss. */
  rechnungId: string | null;
  rechnungNummer: string | null;
}

/** 409 body of a Verbrauch beyond the Rest or an Abschluss on a changed state. */
export interface KontingentKonfliktDto {
  error: string;
  restCent?: number;
  /** The amount an Abschluss would carry now. */
  betragCent?: number;
}
