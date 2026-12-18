import {
  BAUSTEIN_DATEN_SCHEMAS,
  auswahlErgebnis,
  wahlErgebnis,
  type BausteinTyp,
  type ProtokollKnoten,
  type ProtokollMitgliedDto,
} from './protokolle';

/** All Bausteine of the given types anywhere in the node (any depth, also in notes), in document order. */
export function bausteineFinden(
  knoten: ProtokollKnoten,
  typen: readonly BausteinTyp[],
  gefunden: ProtokollKnoten[] = [],
): ProtokollKnoten[] {
  if ((typen as readonly string[]).includes(knoten.type)) gefunden.push(knoten);
  for (const kind of knoten.content ?? []) bausteineFinden(kind, typen, gefunden);
  return gefunden;
}

export type BeschlussArt = 'abstimmung' | 'aufnahme' | 'austritt' | 'auswahl';
export type BeschlussEntscheidung = 'angenommen' | 'abgelehnt';

/** A decision taken in a protocol (one Baustein), before the persons are resolved. */
export interface BeschlussEintrag {
  bausteinId: string;
  art: BeschlussArt;
  /** Abstimmung: the Antrag; Auswahl: the question; otherwise ''. */
  titel: string;
  /** Person of the app (Aufnahme, Austritt); null otherwise. */
  sub: string | null;
  /** Free-text name of old data (only without `sub`); null otherwise. */
  name: string | null;
  entscheidung: BeschlussEntscheidung | null;
  /** Auswahl only: the texts of the chosen options. */
  optionen: string[];
}

/** A Wahl with its elected persons, before the persons are resolved. */
export interface WahlEintrag {
  bausteinId: string;
  posten: string;
  gewaehlt: { sub: string | null; name: string }[];
}

const idVon = (k: ProtokollKnoten): string => String(k.attrs?.id ?? '');

const BESCHLUSS_TYPEN = [
  'bausteinBeschluss',
  'bausteinAufnahme',
  'bausteinEm',
  'bausteinAuswahl',
] as const satisfies readonly BausteinTyp[];

/** Decisions of a document: Abstimmung, Aufnahme, Austritt (only with a vote) and Auswahl. Invalid data is skipped. */
export function beschluesseAus(dokument: ProtokollKnoten): BeschlussEintrag[] {
  const eintraege: BeschlussEintrag[] = [];
  for (const k of bausteineFinden(dokument, BESCHLUSS_TYPEN)) {
    const bausteinId = idVon(k);
    const basis = { bausteinId, titel: '', sub: null, name: null, optionen: [] as string[] };
    if (k.type === 'bausteinBeschluss') {
      const r = BAUSTEIN_DATEN_SCHEMAS.bausteinBeschluss.safeParse(k.attrs?.daten);
      if (!r.success) continue;
      eintraege.push({
        ...basis,
        art: 'abstimmung',
        titel: r.data.antrag,
        entscheidung: r.data.ergebnis,
      });
    } else if (k.type === 'bausteinAufnahme') {
      const r = BAUSTEIN_DATEN_SCHEMAS.bausteinAufnahme.safeParse(k.attrs?.daten);
      if (!r.success) continue;
      eintraege.push({
        ...basis,
        art: 'aufnahme',
        sub: r.data.sub,
        name: r.data.sub ? null : r.data.name,
        entscheidung: r.data.abstimmung.ergebnis,
      });
    } else if (k.type === 'bausteinEm') {
      const r = BAUSTEIN_DATEN_SCHEMAS.bausteinEm.safeParse(k.attrs?.daten);
      if (!r.success || !r.data.abstimmung) continue;
      eintraege.push({
        ...basis,
        art: 'austritt',
        sub: r.data.sub,
        name: r.data.sub ? null : r.data.name,
        entscheidung: r.data.abstimmung.ergebnis,
      });
    } else {
      const r = BAUSTEIN_DATEN_SCHEMAS.bausteinAuswahl.safeParse(k.attrs?.daten);
      if (!r.success) continue;
      const gewaehlt = new Set(auswahlErgebnis(r.data).gewaehlt);
      eintraege.push({
        ...basis,
        art: 'auswahl',
        titel: r.data.frage,
        entscheidung: null,
        optionen: r.data.optionen.filter((o) => gewaehlt.has(o.id)).map((o) => o.text),
      });
    }
  }
  return eintraege;
}

/** Elections of a document with the accepting elected persons (see `wahlErgebnis`). Invalid data is skipped. */
export function wahlenAus(dokument: ProtokollKnoten): WahlEintrag[] {
  const eintraege: WahlEintrag[] = [];
  for (const k of bausteineFinden(dokument, ['bausteinWahl'])) {
    const r = BAUSTEIN_DATEN_SCHEMAS.bausteinWahl.safeParse(k.attrs?.daten);
    if (!r.success) continue;
    const nachId = new Map(r.data.kandidaten.map((c) => [c.id, c]));
    eintraege.push({
      bausteinId: idVon(k),
      posten: r.data.posten,
      gewaehlt: wahlErgebnis(r.data).gewaehlt.flatMap((id) => {
        const c = nachId.get(id);
        return c ? [{ sub: c.sub, name: c.name }] : [];
      }),
    });
  }
  return eintraege;
}

/** A decision in the list "Beschlüsse" (all closed protocols). */
export interface BeschlussListenDto {
  protokollId: string;
  /** Berlin date `YYYY-MM-DD` of the Sitzung. */
  sitzungDatum: string;
  sitzungTitel: string;
  bausteinId: string;
  art: BeschlussArt;
  titel: string;
  /** The person of the app (Aufnahme, Austritt); null = none or unknown. */
  person: ProtokollMitgliedDto | null;
  /** Free-text name (old data, or a person that is not known any more); null = none. */
  personName: string | null;
  entscheidung: BeschlussEntscheidung | null;
  optionen: string[];
}

/** An election in the list "Wahlen" (all closed protocols). */
export interface WahlListenDto {
  protokollId: string;
  sitzungDatum: string;
  sitzungTitel: string;
  bausteinId: string;
  posten: string;
  gewaehlt: { person: ProtokollMitgliedDto | null; name: string }[];
}

export interface BeschlussListenAntwort {
  beschluesse: BeschlussListenDto[];
}
export interface WahlListenAntwort {
  wahlen: WahlListenDto[];
}
