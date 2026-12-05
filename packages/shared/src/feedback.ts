import { z } from 'zod';
import type { ProtokollMitgliedDto } from './protokolle';

// Feedback (see docs/feedback.md): members report problems or ideas, discuss them in a thread,
// and holders of `feedback:verwalten` close and reopen them.

export const FEEDBACK_ARTEN = ['problem', 'idee', 'sonstiges'] as const;
export type FeedbackArt = (typeof FEEDBACK_ARTEN)[number];
export const FEEDBACK_ART_LABELS: Record<FeedbackArt, string> = {
  problem: 'Problem',
  idee: 'Idee',
  sonstiges: 'Sonstiges',
};

export const FEEDBACK_STATI = ['offen', 'abgeschlossen'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATI)[number];

export const FEEDBACK_EINTRAG_TYPEN = ['kommentar', 'abgeschlossen', 'wiedergeoeffnet'] as const;
export type FeedbackEintragTyp = (typeof FEEDBACK_EINTRAG_TYPEN)[number];

export const FEEDBACK_TITEL_MAX = 120;
export const FEEDBACK_TEXT_MAX = 5000;
export const FEEDBACK_BILD_TYPEN = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const FEEDBACK_BILD_MAX_BYTES = 10 * 1024 * 1024;

/** Image key prefix of one member: `feedbackbilder/<sub>/`. */
export const feedbackBildPrefix = (sub: string): string => `feedbackbilder/${sub}/`;

const BILD_SCHLUESSEL_FORM = /^feedbackbilder\/[A-Za-z0-9-]{1,64}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
/** Whether `schluessel` has the shape `feedbackbilder/<sub>/<uuid>.<jpg|png|webp>`. */
export const istFeedbackBildSchluessel = (schluessel: unknown): schluessel is string =>
  typeof schluessel === 'string' && BILD_SCHLUESSEL_FORM.test(schluessel);

const titel = z.string().trim().min(1, 'Bitte gib einen Titel an.').max(FEEDBACK_TITEL_MAX);
const text = z.string().trim().min(1, 'Bitte gib einen Text an.').max(FEEDBACK_TEXT_MAX);

export const feedbackAnlegenSchema = z.object({
  art: z.enum(FEEDBACK_ARTEN),
  titel,
  text,
  /** Page the form was opened from (path and query without `/app`). */
  seite: z.string().trim().max(500).nullable().optional(),
  /** User agent and window size. */
  geraet: z.string().trim().max(500).nullable().optional(),
  bildKey: z.string().max(200).nullable().optional(),
});
export type FeedbackAnlegen = z.infer<typeof feedbackAnlegenSchema>;

/** `bildKey`: undefined = keep, null = remove, string = replace by a newly uploaded image. */
export const feedbackBearbeitenSchema = z.object({
  art: z.enum(FEEDBACK_ARTEN),
  titel,
  text,
  bildKey: z.string().max(200).nullable().optional(),
});
export type FeedbackBearbeiten = z.infer<typeof feedbackBearbeitenSchema>;

export const feedbackKommentarSchema = z.object({ text });
export type FeedbackKommentar = z.infer<typeof feedbackKommentarSchema>;

export const feedbackStatusSchema = z.object({
  status: z.enum(FEEDBACK_STATI),
  kommentar: z.string().trim().max(FEEDBACK_TEXT_MAX).nullable().optional(),
});
export type FeedbackStatusAenderung = z.infer<typeof feedbackStatusSchema>;

export const feedbackBildUploadSchema = z.object({
  contentType: z.enum(FEEDBACK_BILD_TYPEN),
  groesse: z.number().int().min(1).max(FEEDBACK_BILD_MAX_BYTES),
});
export type FeedbackBildUpload = z.infer<typeof feedbackBildUploadSchema>;

export interface FeedbackBildUploadDto {
  uploadUrl: string;
  key: string;
}

export interface FeedbackListenEintragDto {
  id: string;
  art: FeedbackArt;
  titel: string;
  status: FeedbackStatus;
  ersteller: ProtokollMitgliedDto | null;
  erstelltAm: string;
  letzteAktivitaet: string;
  anzahlKommentare: number;
}

export interface FeedbackEintragDto {
  id: string;
  typ: FeedbackEintragTyp;
  autor: ProtokollMitgliedDto | null;
  /** Comment text; for status events the optional comment. */
  text: string | null;
  erstelltAm: string;
  bearbeitetAm: string | null;
  /** The viewer wrote this comment and the Feedback is still open. */
  darfBearbeiten: boolean;
}

export interface FeedbackDto extends FeedbackListenEintragDto {
  text: string;
  seite: string | null;
  geraet: string | null;
  /** Presigned GET URL of the image. */
  bildUrl: string | null;
  bearbeitetAm: string | null;
  abgeschlossenVon: ProtokollMitgliedDto | null;
  abgeschlossenAm: string | null;
  eintraege: FeedbackEintragDto[];
  /** The viewer created it and it is still open (edit, delete). */
  darfBearbeiten: boolean;
  /** The viewer holds `feedback:verwalten` (close, reopen). */
  darfVerwalten: boolean;
}
