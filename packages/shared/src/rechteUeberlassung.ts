import { z } from 'zod';
import type { Anrede } from './anrede';
import { heuteBerlin, rechteZeitraum } from './datum';
import { POSTEN_RECHTE, type PostenRecht } from './roles';
import { datumSchema } from './schemas';
import type { Bezeichnungen } from './posten';
import type { MitgliedStatus } from './status';

/** Why a Überlassung does not (fully) apply today; null when it does. */
export type UeberlassungHinweis =
  'beginnt' | 'abgelaufen' | 'posten_abgegeben' | 'posten_archiviert' | 'recht_entfernt';

/** Display data of a member inside a Überlassung. */
export interface UeberlassungMitglied {
  sub: string;
  username: string | null;
  vorname: string;
  nachname: string;
  status: MitgliedStatus;
  anrede: Anrede;
}

/** The Posten a Überlassung stems from. */
export interface UeberlassungPosten extends Bezeichnungen {
  id: string;
  name: string;
}

export interface RechteUeberlassung {
  id: string;
  empfaenger: UeberlassungMitglied;
  /** The rights that were passed on (as stored). */
  rechte: PostenRecht[];
  start: string;
  ende: string | null;
  /** The Besetzung of the giver this Überlassung hangs on; null for a direct grant. */
  besetzungId: string | null;
  /** The Posten of a Überlassung from a Posten; null for a direct grant. */
  posten: UeberlassungPosten | null;
  /** The giver: the holder of the Besetzung, or the granting member for a direct grant. */
  ueberlassenVon: UeberlassungMitglied;
  /** Who created the entry (later changes by others are not tracked). */
  erstelltVon: UeberlassungMitglied;
  /** Whether at least one right applies today. */
  wirksam: boolean;
  /** The rights that apply today (stored rights minus rights the Posten no longer grants; empty if not `wirksam`). */
  wirksameRechte: PostenRecht[];
  /** Reason why the Überlassung does not or only partly apply today; null otherwise. */
  hinweis: UeberlassungHinweis | null;
  /** Effective end: the own `ende` or, if earlier, the end of the Besetzung's rights (null = open). */
  wirksamBis: string | null;
  /** Whether `wirksamBis` stems from the Besetzung (end of the Posten rights), not from the own `ende`. */
  wirksamBisAusPosten: boolean;
  /** Whether the requesting member may change or end it. */
  darfBearbeiten: boolean;
}

/** Data of a Überlassung needed to judge whether it applies. */
export interface UeberlassungZeitraum {
  rechte: readonly string[];
  start: string;
  ende: string | null;
  /** Null = direct grant. */
  besetzungId: string | null;
}

/** The Besetzung a Überlassung is bound to, plus whether its Posten is archived. */
export interface UeberlassungBesetzung {
  startDatum: string;
  endDatum: string | null;
  postenArchiviert: boolean;
}

const istPostenRecht = (r: string): r is PostenRecht =>
  (POSTEN_RECHTE as readonly string[]).includes(r);

/**
 * Effective end of a Überlassung: the earlier of its own end and the end of the rights of the Besetzung
 * (incl. transition month). `ausPosten` is true if the Besetzung's end decides.
 */
export function ueberlassungEnde(
  u: Pick<UeberlassungZeitraum, 'ende' | 'besetzungId'>,
  besetzung?: Pick<UeberlassungBesetzung, 'startDatum' | 'endDatum'>,
): { ende: string | null; ausPosten: boolean } {
  if (u.besetzungId === null || !besetzung) return { ende: u.ende, ausPosten: false };
  const { bis } = rechteZeitraum(besetzung.startDatum, besetzung.endDatum);
  if (bis === null) return { ende: u.ende, ausPosten: false };
  if (u.ende === null || bis < u.ende) return { ende: bis, ausPosten: true };
  return { ende: u.ende, ausPosten: false };
}

/**
 * Which rights of a Überlassung apply on `heute`, and why not if they don't.
 *
 * - The period `start`..`ende` (both inclusive, no end = open) must contain `heute`.
 * - From a Posten (`besetzungId` set): the Besetzung must exist and its rights must still apply (period
 *   incl. transition month, see `rechteZeitraum`), the Posten must not be archived, and only rights the
 *   Posten still grants (`postenRechte`) count.
 * - Direct grant: the period alone decides.
 */
export function ueberlassungWirksam(
  u: UeberlassungZeitraum,
  heute: string,
  besetzung?: UeberlassungBesetzung,
  postenRechte: readonly string[] = [],
): { wirksameRechte: PostenRecht[]; hinweis: UeberlassungHinweis | null } {
  const rechte = [...new Set(u.rechte)].filter(istPostenRecht);
  const keine = (hinweis: UeberlassungHinweis) => ({ wirksameRechte: [], hinweis });
  if (u.ende !== null && u.ende < heute) return keine('abgelaufen');
  if (u.start > heute) return keine('beginnt');
  if (u.besetzungId === null) return { wirksameRechte: rechte, hinweis: null };

  if (!besetzung) return keine('posten_abgegeben');
  const { von, bis } = rechteZeitraum(besetzung.startDatum, besetzung.endDatum);
  if (von > heute || (bis !== null && bis < heute)) return keine('posten_abgegeben');
  if (besetzung.postenArchiviert) return keine('posten_archiviert');
  const wirksameRechte = rechte.filter((r) => postenRechte.includes(r));
  return {
    wirksameRechte,
    hinweis: wirksameRechte.length < rechte.length ? 'recht_entfernt' : null,
  };
}

const rechteAuswahl = z
  .array(z.enum(POSTEN_RECHTE))
  .min(1, 'Wähle mindestens ein Recht aus.')
  .transform((r) => [...new Set(r)]);

const zeitraumPruefen = (b: { start: string; ende: string | null }, ctx: z.RefinementCtx) => {
  if (b.ende !== null && b.ende < b.start) {
    ctx.addIssue({
      code: 'custom',
      message: 'Das Ende darf nicht vor dem Start liegen.',
      path: ['ende'],
    });
  }
};

/** Input of `PUT /api/rechte-ueberlassungen/:id`. */
export const rechteUeberlassungAendernSchema = z
  .object({
    rechte: rechteAuswahl,
    start: datumSchema,
    ende: datumSchema.nullable().default(null),
  })
  .superRefine(zeitraumPruefen);
export type RechteUeberlassungAendern = z.input<typeof rechteUeberlassungAendernSchema>;

/**
 * Input of `POST /api/rechte-ueberlassungen`: `postenId` set = from the caller's Besetzung of that Posten,
 * null = direct grant (needs `rechte:vergeben`). `start` defaults to today.
 */
export const rechteUeberlassungDatenSchema = z
  .object({
    empfaengerSub: z.string().min(1, 'Wähle ein Mitglied aus.'),
    rechte: rechteAuswahl,
    start: datumSchema.default(() => heuteBerlin()),
    ende: datumSchema.nullable().default(null),
    postenId: z.string().min(1).nullable().default(null),
  })
  .superRefine(zeitraumPruefen);
export type RechteUeberlassungDaten = z.input<typeof rechteUeberlassungDatenSchema>;
