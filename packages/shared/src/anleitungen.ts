import { z } from 'zod';
import type { Anrede } from './anrede';
import type { MitgliedStatus } from './status';

// Anleitungen (see docs/anleitungen.md): self-written instructions with a title, a short description and
// ordered steps; every step has rich text (TipTap JSON) and optional images.

export const ANLEITUNG_TITEL_MAX = 200;
export const ANLEITUNG_BESCHREIBUNG_MAX = 2000;
export const ANLEITUNG_SCHRITTE_MAX = 50;
export const ANLEITUNG_BILDER_JE_SCHRITT_MAX = 10;
export const ANLEITUNG_SCHRITT_TITEL_MAX = 200;
/** Upper bound of the serialized TipTap document of one step. */
export const ANLEITUNG_INHALT_MAX_ZEICHEN = 50_000;
/** Images are scaled to JPEG in the browser first; this is the upload limit. */
export const ANLEITUNG_BILD_MAX_BYTES = 5 * 1024 * 1024;

/** S3 key prefix of all images of one Anleitung. */
export const anleitungBildPrefix = (anleitungId: string): string =>
  `anleitungsbilder/${anleitungId}/`;

const BILD_SCHLUESSEL_FORM = /^anleitungsbilder\/([A-Za-z0-9-]{1,64})\/[0-9a-f-]{36}\.jpg$/;

/** Whether `schluessel` is an image key of exactly this Anleitung (`anleitungsbilder/<id>/<uuid>.jpg`). */
export const istAnleitungBildSchluessel = (anleitungId: string, schluessel: unknown): boolean =>
  typeof schluessel === 'string' && BILD_SCHLUESSEL_FORM.exec(schluessel)?.[1] === anleitungId;

/** A TipTap document (`{ type: 'doc', content: [...] }`); the editor owns the inner structure. */
export const anleitungInhaltSchema = z
  .looseObject({ type: z.literal('doc') })
  .refine((d) => JSON.stringify(d).length <= ANLEITUNG_INHALT_MAX_ZEICHEN, {
    message: 'Der Text des Schritts ist zu lang.',
  });
export type AnleitungInhalt = z.infer<typeof anleitungInhaltSchema>;

/** Input of a new Anleitung (`POST /api/anleitungen`); the steps come with the first save. */
export const anleitungNeuSchema = z.strictObject({
  titel: z
    .string()
    .trim()
    .min(1, 'Bitte gib einen Titel an.')
    .max(ANLEITUNG_TITEL_MAX, `Der Titel darf höchstens ${ANLEITUNG_TITEL_MAX} Zeichen haben.`),
  beschreibung: z
    .string()
    .trim()
    .max(
      ANLEITUNG_BESCHREIBUNG_MAX,
      `Die Beschreibung darf höchstens ${ANLEITUNG_BESCHREIBUNG_MAX} Zeichen haben.`,
    )
    .nullish()
    .transform((b) => b || null),
});
export type AnleitungNeu = z.infer<typeof anleitungNeuSchema>;

/** One step as the editor saves it; `bilder` are S3 keys in display order. */
export const anleitungSchrittEingabeSchema = z.strictObject({
  titel: z
    .string()
    .trim()
    .max(ANLEITUNG_SCHRITT_TITEL_MAX)
    .nullish()
    .transform((t) => t || null),
  inhalt: anleitungInhaltSchema,
  bilder: z
    .array(z.string().max(200))
    .max(
      ANLEITUNG_BILDER_JE_SCHRITT_MAX,
      `Ein Schritt darf höchstens ${ANLEITUNG_BILDER_JE_SCHRITT_MAX} Bilder haben.`,
    ),
});
export type AnleitungSchrittEingabe = z.infer<typeof anleitungSchrittEingabeSchema>;

/**
 * Input of `PUT /api/anleitungen/:id`: the whole Anleitung. `geaendertAm` is the value of the loaded
 * version; if somebody saved in between, the API answers 409.
 */
export const anleitungSpeichernSchema = anleitungNeuSchema.extend({
  geaendertAm: z.string().datetime(),
  schritte: z
    .array(anleitungSchrittEingabeSchema)
    .max(
      ANLEITUNG_SCHRITTE_MAX,
      `Eine Anleitung darf höchstens ${ANLEITUNG_SCHRITTE_MAX} Schritte haben.`,
    ),
});
export type AnleitungSpeichern = z.infer<typeof anleitungSpeichernSchema>;

/** Request for an upload URL of an image (`POST /api/anleitungen/:id/bilder`). */
export const anleitungBildAnfrageSchema = z.object({
  groesse: z.number().int().min(1).max(ANLEITUNG_BILD_MAX_BYTES),
});
export type AnleitungBildAnfrage = z.infer<typeof anleitungBildAnfrageSchema>;

export interface AnleitungBildUploadDto {
  uploadUrl: string;
  schluessel: string;
}

/** A member embedded in an Anleitung DTO (shown with `StatusName`); null when the profile is gone. */
export interface AnleitungMitglied {
  sub: string;
  username: string | null;
  vorname: string;
  nachname: string;
  status: MitgliedStatus;
  anrede: Anrede;
}

/** Entry of `GET /api/anleitungen` (sorted by title). */
export interface AnleitungListeEintrag {
  id: string;
  titel: string;
  beschreibung: string | null;
  /** Titles of the steps that have one, in order (for the search). */
  schrittTitel: string[];
  schrittAnzahl: number;
  /** ISO instant. */
  geaendertAm: string;
  geaendertVon: AnleitungMitglied | null;
}

export interface AnleitungBild {
  /** S3 key; send it back unchanged when saving. */
  schluessel: string;
  /** Presigned GET URL (expires after about an hour). */
  url: string;
}

export interface AnleitungSchritt {
  id: string;
  titel: string | null;
  inhalt: AnleitungInhalt;
  bilder: AnleitungBild[];
}

/** `GET /api/anleitungen/:id` and the answer of `PUT`. */
export interface Anleitung {
  id: string;
  titel: string;
  beschreibung: string | null;
  schritte: AnleitungSchritt[];
  /** ISO instant; send it back as `geaendertAm` when saving. */
  erstelltAm: string;
  erstelltVon: AnleitungMitglied | null;
  geaendertAm: string;
  geaendertVon: AnleitungMitglied | null;
}
