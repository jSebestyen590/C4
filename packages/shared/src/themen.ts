import { z } from 'zod';
import type { Anrede } from './anrede';
import type { ProtokollKnoten } from './protokolle';
import type { MitgliedStatus } from './status';

// Themen (see docs/themen.md): topics all members collect for the next Sitzungen. Open ones land as a
// Baustein "Eingereichtes Thema" (`bausteinSitzungsthema`) in the next protocol, where they are discussed
// and possibly closed. The notes taken in protocols are not stored at the Thema but derived from the
// protocol documents (`themaVerlauf`).

/** The section of the protocol a Thema lands in. */
export const THEMA_ABSCHNITTE = ['gegenwaertiges', 'sonstiges'] as const;
export const themaAbschnittSchema = z.enum(THEMA_ABSCHNITTE);
export type ThemaAbschnitt = z.infer<typeof themaAbschnittSchema>;
export const THEMA_ABSCHNITT_LABELS: Record<ThemaAbschnitt, string> = {
  gegenwaertiges: 'Gegenwärtiges',
  sonstiges: 'Sonstiges',
};

export const THEMA_STATI = ['offen', 'geschlossen'] as const;
export const themaStatusSchema = z.enum(THEMA_STATI);
export type ThemaStatus = z.infer<typeof themaStatusSchema>;
export const THEMA_STATUS_LABELS: Record<ThemaStatus, string> = {
  offen: 'Offen',
  geschlossen: 'Geschlossen',
};

export const THEMA_TITEL_MAX = 200;
export const THEMA_BESCHREIBUNG_MAX = 5000;
export const THEMA_KOMMENTAR_MAX = 2000;

/** Input of a Thema (submit and edit). */
export const themaEingabeSchema = z.strictObject({
  titel: z
    .string()
    .trim()
    .min(1, 'Bitte gib einen Titel an.')
    .max(THEMA_TITEL_MAX, `Der Titel darf höchstens ${THEMA_TITEL_MAX} Zeichen haben.`),
  beschreibung: z
    .string()
    .trim()
    .max(
      THEMA_BESCHREIBUNG_MAX,
      `Die Beschreibung darf höchstens ${THEMA_BESCHREIBUNG_MAX} Zeichen haben.`,
    )
    .default(''),
  abschnitt: themaAbschnittSchema.default('gegenwaertiges'),
});
export type ThemaEingabe = z.infer<typeof themaEingabeSchema>;

/** Input of a comment (write and edit). */
export const themaKommentarEingabeSchema = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1, 'Bitte schreib einen Kommentar.')
    .max(THEMA_KOMMENTAR_MAX, `Der Kommentar darf höchstens ${THEMA_KOMMENTAR_MAX} Zeichen haben.`),
});
export type ThemaKommentarEingabe = z.infer<typeof themaKommentarEingabeSchema>;

/** Query of `GET /api/themen`; without `status` all Themen. */
export const themenAbfrageSchema = z.object({ status: themaStatusSchema.optional() });
export type ThemenAbfrage = z.infer<typeof themenAbfrageSchema>;

/** An open Thema as the pre-filling of a new protocol (and "Themen übernehmen") needs it. */
export interface ThemaKurz {
  id: string;
  titel: string;
  beschreibung: string;
  /** Sub of the person who submitted it. */
  erstelltVon: string;
  abschnitt: ThemaAbschnitt;
  /** ISO instant. */
  erstelltAm: string;
}

/** A member embedded in a Thema DTO (shown with `StatusName`). */
export interface ThemaMitglied {
  sub: string;
  username: string | null;
  vorname: string;
  nachname: string;
  status: MitgliedStatus;
  anrede: Anrede;
}

/** The protocol that closed a Thema ("durch Protokoll vom ..."). */
export interface ThemaProtokollQuelle {
  protokollId: string;
  /** Title of the Sitzung. */
  eventName: string;
  /** Berlin date `YYYY-MM-DD` of the Sitzung. */
  datum: string;
}

export interface ThemaListeDto {
  id: string;
  titel: string;
  beschreibung: string;
  abschnitt: ThemaAbschnitt;
  status: ThemaStatus;
  erstelltVon: ThemaMitglied;
  /** ISO instant. */
  erstelltAm: string;
  kommentarAnzahl: number;
  /** Closed only: who and when (ISO), and the protocol that closed it (null = closed outside a protocol). */
  geschlossenVon: ThemaMitglied | null;
  geschlossenAm: string | null;
  geschlossenDurch: ThemaProtokollQuelle | null;
}

export interface ThemaKommentarDto {
  id: string;
  verfasstVon: ThemaMitglied;
  text: string;
  /** ISO instant. */
  erstelltAm: string;
  /** ISO instant; null = never edited. */
  geaendertAm: string | null;
  /** The caller wrote it (may edit and delete it). */
  eigener: boolean;
  /** The caller may delete it (own, or `themen:verwalten`). */
  loeschbar: boolean;
}

/** One protocol that mentions a Thema, with the notes taken there (see `themaVerlauf`). */
export interface ThemaVerlaufEintrag {
  protokollId: string;
  /** Berlin date `YYYY-MM-DD` of the Sitzung. */
  sitzungDatum: string;
  sitzungTitel: string;
  /** The Thema was closed in this protocol. */
  erledigt: boolean;
  /** The free text of the Baustein (TipTap nodes). */
  notizen: ProtokollKnoten[];
}

export interface ThemaDetailDto extends ThemaListeDto {
  geaendertAm: string;
  kommentare: ThemaKommentarDto[];
  verlauf: ThemaVerlaufEintrag[];
  /** Open only, and the submitter or `themen:verwalten`. */
  kannBearbeiten: boolean;
  /** Close or reopen: the submitter or `themen:verwalten`. */
  kannStatusAendern: boolean;
  /** The submitter or `themen:verwalten`, and no protocol mentions it (`verlauf` is empty). */
  kannLoeschen: boolean;
}

/** A protocol as `themaVerlauf` needs it. */
export interface VerlaufProtokoll {
  protokollId: string;
  status: 'entwurf' | 'abgeschlossen';
  fassung: 'normal' | 'offiziell';
  /** Berlin date `YYYY-MM-DD` of the Sitzung. */
  sitzungDatum: string;
  sitzungTitel: string;
  dokument: ProtokollKnoten;
}

/** The Baustein "Eingereichtes Thema" for `themaId` anywhere in the node (also inside other Bausteine). */
function sitzungsthemenVon(
  knoten: ProtokollKnoten,
  themaId: string,
  gefunden: ProtokollKnoten[] = [],
): ProtokollKnoten[] {
  if (knoten.type === 'bausteinSitzungsthema') {
    const daten = knoten.attrs?.daten as { themaId?: unknown } | undefined;
    if (daten?.themaId === themaId) gefunden.push(knoten);
  }
  for (const kind of knoten.content ?? []) sitzungsthemenVon(kind, themaId, gefunden);
  return gefunden;
}

/**
 * The protocols that hold a Baustein "Eingereichtes Thema" for the Thema, oldest Sitzung first, with
 * the notes taken there and whether the Thema was closed in it. Only closed normal protocols count
 * (drafts and official copies do not).
 */
export function themaVerlauf(
  protokolle: readonly VerlaufProtokoll[],
  themaId: string,
): ThemaVerlaufEintrag[] {
  const eintraege: ThemaVerlaufEintrag[] = [];
  for (const p of protokolle) {
    if (p.status !== 'abgeschlossen' || p.fassung !== 'normal') continue;
    const treffer = sitzungsthemenVon(p.dokument, themaId)[0];
    if (!treffer) continue;
    const daten = treffer.attrs?.daten as { erledigt?: unknown } | undefined;
    eintraege.push({
      protokollId: p.protokollId,
      sitzungDatum: p.sitzungDatum,
      sitzungTitel: p.sitzungTitel,
      erledigt: daten?.erledigt === true,
      notizen: treffer.content ?? [],
    });
  }
  return eintraege.sort(
    (a, b) =>
      a.sitzungDatum.localeCompare(b.sitzungDatum) || a.protokollId.localeCompare(b.protokollId),
  );
}
