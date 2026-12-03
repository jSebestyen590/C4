import { HTTPException } from 'hono/http-exception';
import {
  faelligkeit,
  heuteBerlin,
  sortiereFaelligkeiten,
  type EventSchulungDto,
  type FaelligkeitDto,
  type Permission,
  type SchulungMitgliedDto,
} from '@c4/shared';
import type { AppDeps } from './app';
import { istDeaktiviert } from './mitglieder';
import {
  SchulungKonflikt,
  SchulungUngueltig,
  SchulungVerboten,
  type StandZeile,
  type TerminDetail,
} from './schulungen';

/** Maps the Schulungen errors to HTTP statuses (400 invalid, 403 forbidden, 409 conflict). */
export const schulungFehler = (err: unknown): never => {
  if (err instanceof SchulungUngueltig) throw new HTTPException(400, { message: err.message });
  if (err instanceof SchulungVerboten) throw new HTTPException(403, { message: err.message });
  if (err instanceof SchulungKonflikt) throw new HTTPException(409, { message: err.message });
  throw err;
};

export const SCHULUNG_ABGESCHLOSSEN = 'Die Schulung ist abgeschlossen.';

/** Shared view logic of the Schulungen routes and the event detail. */
export function baueSchulungAnsicht(deps: AppDeps) {
  /** All members by sub with the display data of `StatusName`. */
  const mitgliederAnsicht = async (): Promise<
    Map<string, SchulungMitgliedDto & { deaktiviert: boolean }>
  > => {
    const [rows, konten] = await Promise.all([deps.mitglieder.alle(), deps.userAdmin.konten()]);
    return new Map(
      rows.map((r) => [
        r.sub,
        {
          sub: r.sub,
          username: konten.get(r.sub)?.username ?? null,
          vorname: r.vorname,
          nachname: r.nachname,
          status: r.status,
          anrede: r.anrede ?? 'neutral',
          deaktiviert: istDeaktiviert(r),
        },
      ]),
    );
  };

  const alsMitglied = (
    m: SchulungMitgliedDto & { deaktiviert?: boolean },
  ): SchulungMitgliedDto => ({
    sub: m.sub,
    username: m.username,
    vorname: m.vorname,
    nachname: m.nachname,
    status: m.status,
    anrede: m.anrede,
  });

  /** `schulungen:verwalten` or responsible for the Schulung today. */
  const darfSchulung = async (
    sub: string,
    permissions: readonly Permission[],
    schulungId: string,
    heute = heuteBerlin(),
  ): Promise<boolean> =>
    permissions.includes('schulungen:verwalten') ||
    (await deps.schulungen.zustaendigeSchulungen(sub, heute)).has(schulungId);

  /**
   * Checks that `sub` may create a Termin (event or poll) of the Schulung with the Kategorie:
   * 403 without `darfSchulung`, 400 for an unknown or archived Schulung or a Kategorie without Teilnahme.
   */
  const schulungTerminPruefen = async (
    sub: string,
    permissions: readonly Permission[],
    schulungId: string,
    kategorieId: string,
  ): Promise<void> => {
    if (!(await darfSchulung(sub, permissions, schulungId))) {
      throw new HTTPException(403, { message: 'Forbidden' });
    }
    const s = await deps.schulungen.holen(schulungId);
    if (!s) throw new HTTPException(400, { message: 'Die Schulung gibt es nicht.' });
    if (s.archiviert) throw new HTTPException(400, { message: 'Die Schulung ist archiviert.' });
    const kategorie = (await deps.kalender.kategorien(true)).find((k) => k.id === kategorieId);
    if (kategorie && kategorie.art !== 'teilnahme') {
      throw new HTTPException(400, {
        message: 'Schulungstermine brauchen eine Kategorie mit Teilnahme.',
      });
    }
  };

  /** Fälligkeiten of the active members, sorted (never, then by `gueltigBis`). */
  const faelligkeiten = (
    zeilen: readonly StandZeile[],
    mitglieder: ReadonlyMap<string, SchulungMitgliedDto>,
    heute: string,
  ): FaelligkeitDto[] =>
    sortiereFaelligkeiten(
      zeilen.flatMap((z) => {
        const m = mitglieder.get(z.sub);
        return m
          ? [{ mitglied: alsMitglied(m), ...faelligkeit(z.gueltigBisListe, z.offen, heute) }]
          : [];
      }),
    );

  /** The Schulung section of an event; undefined when the event is no Termin. */
  const eventSchulung = async (
    eventId: string,
    sub: string,
    permissions: readonly Permission[],
    termin?: TerminDetail,
  ): Promise<EventSchulungDto | undefined> => {
    const t = termin ?? (await deps.schulungen.terminZuEvent(eventId));
    if (!t) return undefined;
    const schulung = await deps.schulungen.holen(t.schulungId);
    if (!schulung) return undefined;
    const darfVerwalten = await darfSchulung(sub, permissions, t.schulungId);
    const ich = t.teilnehmende.find((x) => x.sub === sub);
    let teilnehmende: EventSchulungDto['teilnehmende'] = null;
    if (darfVerwalten) {
      const mitglieder = await mitgliederAnsicht();
      teilnehmende = t.teilnehmende.flatMap((x) => {
        const m = mitglieder.get(x.sub);
        return m && x.aktiv ? [{ mitglied: alsMitglied(m), antwort: x.antwort ?? 'offen' }] : [];
      });
    }
    return {
      schulungId: schulung.id,
      schulungName: schulung.name,
      terminId: t.id,
      abgeschlossen: t.abgeschlossen,
      gueltigBis: t.gueltigBis,
      darfVerwalten,
      meineAntwort: ich ? (ich.antwort ?? 'offen') : null,
      teilnehmende,
    };
  };

  return {
    mitgliederAnsicht,
    alsMitglied,
    darfSchulung,
    schulungTerminPruefen,
    faelligkeiten,
    eventSchulung,
  };
}

export type SchulungAnsicht = ReturnType<typeof baueSchulungAnsicht>;
