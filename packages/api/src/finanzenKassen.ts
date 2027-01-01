import {
  berechneKassenabrechnung,
  eventEinnahmenVorschlag,
  eventKassenEinnahme,
  eventKassenSumme,
  type EventKasseDto,
  fachFehler,
  kasseKontenFehler,
  pruefeBestand,
  pruefeBuchung,
  pruefeKassenTransfers,
  stueckelungVollstaendig,
  steuersatzAm,
  type BestandKonto,
  type BuchungVerweisDto,
  type KasseDto,
  type KassenabrechnungEingabe,
  type KassenKonto,
  type KassenRechnung,
  type KontoVerweisDto,
  type StueckelungDto,
} from '@c4/shared';

// Barkassen: pure helpers shared by the database store and the fake (see docs/finanzen.md).

/** Master data of a Kasse the store needs to settle it. */
export interface KassenStamm {
  kontoId: string;
  grundbestand: StueckelungDto[];
}

export interface KassenPlan {
  /** German messages; empty = the Abrechnung may be booked. */
  fehler: string[];
  rechnung?: KassenRechnung;
}

/**
 * Validates a Kassenabrechnung against the accounts (Kasse, Erlöskonto, Ziel-Fach, Nachschub-Fächer
 * must be usable), computes it and checks the booking (lines, group rule, stock rule).
 * `konten` and `bestand` hold every account of the Abrechnung; the Bargeld ones need their stock.
 */
export function planeKassenabrechnung(p: {
  eingabe: KassenabrechnungEingabe;
  stamm: KassenStamm;
  konten: readonly KassenKonto[];
  bestand: readonly BestandKonto[];
  /** Tax rate periods: the Art of the Erlöskonto is turned into the rate valid on the date of the Abrechnung. */
  zeitraeume: readonly { ab: string; regel: number; ermaessigt: number }[];
}): KassenPlan {
  const { eingabe } = p;
  const nach = new Map(p.konten.map((k) => [k.id, k]));
  const kasse = nach.get(eingabe.kontoId);
  const erloes = nach.get(eingabe.erloesKontoId);
  const ziel = nach.get(eingabe.zielFachId);
  const fehler = [
    ...fachFehler(kasse, 'Die Kasse'),
    ...kasseKontenFehler(erloes, ziel, eingabe.kontoId),
    ...pruefeKassenTransfers(eingabe.transfers, eingabe.zielFachId, eingabe.kontoId),
  ];
  for (const id of new Set(eingabe.transfers.map((t) => t.fachId)))
    if (id !== eingabe.zielFachId && id !== eingabe.kontoId)
      fehler.push(...fachFehler(nach.get(id)));
  const kasseBestand = p.bestand.find((b) => b.id === eingabe.kontoId);
  if (fehler.length > 0 || !kasse || !erloes || !kasseBestand) return { fehler };

  const rechnung = berechneKassenabrechnung({
    kasse: { id: kasse.id, name: kasse.name },
    bestand: stueckelungVollstaendig(kasseBestand.anzahl),
    grundbestand: p.stamm.grundbestand,
    ist: eingabe.ist,
    transfers: eingabe.transfers,
    erloesKonto: {
      id: erloes.id,
      steuersatz: steuersatzAm(p.zeitraeume, erloes.steuersatzArt ?? null, eingabe.datum),
    },
    zielFachId: eingabe.zielFachId,
    events: eingabe.events,
  });
  if (rechnung.zeilen.length > 0) {
    fehler.push(
      ...pruefeBuchung({ zeilen: rechnung.zeilen }, p.konten),
      ...pruefeBestand(rechnung.zeilen, p.bestand),
    );
  }
  return { fehler, rechnung };
}

/** The newest entry per `eventId` (by `gezaehltAm`, then `id`). */
export function neuesteJeEvent<T extends { id: string; eventId: string; gezaehltAm: string }>(
  liste: readonly T[],
): T[] {
  const neueste = new Map<string, T>();
  for (const z of liste) {
    const alt = neueste.get(z.eventId);
    if (!alt || z.gezaehltAm > alt.gezaehltAm || (z.gezaehltAm === alt.gezaehltAm && z.id > alt.id))
      neueste.set(z.eventId, z);
  }
  return [...neueste.values()];
}

export interface AbrechnungKurz {
  id: string;
  datum: string;
  buchung: BuchungVerweisDto | null;
  /** ISO timestamp. */
  erstelltAm: string;
  storniert: boolean;
}

/**
 * Per Kasse the sum of the amounts of all Abrechnungen (not reversed) that booked the event.
 * One event can be booked by several Abrechnungen of the same Kasse; each adds its amount.
 */
export function abgerechneteBetraege(
  zeilen: readonly { kontoId: string; buchungId: string | null; betragCent: number }[],
  storniert: ReadonlySet<string | null>,
): Map<string, number> {
  const summe = new Map<string, number>();
  for (const z of zeilen) {
    if (z.buchungId !== null && storniert.has(z.buchungId)) continue;
    summe.set(z.kontoId, (summe.get(z.kontoId) ?? 0) + z.betragCent);
  }
  return summe;
}

/** An Abrechnung with all its events, as the Kassen section of an event needs it. */
export interface EventAbrechnung {
  id: string;
  kontoId: string;
  buchungId: string | null;
  datum: string;
  sollCent: number;
  istCent: number;
  /** ISO timestamp. */
  erstelltAm: string;
  events: readonly { eventId: string; zaehlungId: string | null; betragCent: number }[];
}

interface EventZaehlung {
  id: string;
  kontoId: string;
  eventId: string;
  summeCent: number;
  gezaehltAm: string;
  eventBeginn: string;
}

const alsVorschlag = (z: EventZaehlung) => ({
  eventId: z.eventId,
  zaehlungId: z.id,
  summeCent: z.summeCent,
  gezaehltAm: z.gezaehltAm,
  eventBeginn: z.eventBeginn,
});

const neuesteZuerst = <T extends { id: string; erstelltAm: string }>(a: T, b: T): number =>
  b.erstelltAm.localeCompare(a.erstelltAm) || b.id.localeCompare(a.id);

const neuesteZaehlungAmEvent = (
  eventId: string,
  zaehlungen: readonly EventZaehlung[],
): EventZaehlung | undefined =>
  zaehlungen
    .filter((z) => z.eventId === eventId)
    .sort((a, b) => b.gezaehltAm.localeCompare(a.gezaehltAm) || b.id.localeCompare(a.id))[0];

/** What the Finanzer:in settled for the event: `abrechnungen` are the active ones with it, newest first. */
export function eventKasseAbrechnung(
  eventId: string,
  abrechnungen: readonly EventAbrechnung[],
): EventKasseDto['abrechnung'] {
  const neueste = abrechnungen[0];
  if (!neueste) return null;
  return {
    datum: neueste.datum,
    gezaehltCent: neueste.istCent,
    umsatzCent: abrechnungen
      .flatMap((a) => a.events)
      .filter((e) => e.eventId === eventId)
      .reduce((s, e) => s + e.betragCent, 0),
    weitereEvents: new Set(neueste.events.map((e) => e.eventId).filter((id) => id !== eventId))
      .size,
    anzahl: abrechnungen.length,
  };
}

/**
 * The Dienst-Zählung of a Kasse at an event. Unsettled: the newest count with the current proposal
 * (`vorschlagCent`). Settled: the count linked to the newest Abrechnung, its turnover proposed from the
 * stock and the linked counts of each Abrechnung (not from today's stock), summed. Without a linked
 * count: the newest count without turnover. `zaehlungen` are all counts of the Kasse.
 */
export function eventKasseDienst(p: {
  eventId: string;
  zaehlungen: readonly EventZaehlung[];
  /** Active Abrechnungen with the event, newest first. */
  abrechnungen: readonly EventAbrechnung[];
  vorschlagCent: number | null;
}): EventKasseDto['dienst'] {
  const verknuepft = (a: EventAbrechnung | undefined) => {
    const id = a?.events.find((e) => e.eventId === p.eventId)?.zaehlungId;
    return id ? p.zaehlungen.find((z) => z.id === id) : undefined;
  };
  const neueste = p.abrechnungen[0];
  const gezaehlt = neueste ? verknuepft(neueste) : neuesteZaehlungAmEvent(p.eventId, p.zaehlungen);
  if (!gezaehlt) {
    const z = neueste && neuesteZaehlungAmEvent(p.eventId, p.zaehlungen);
    return z ? { zaehlungId: z.id, gezaehltCent: z.summeCent, umsatzCent: null } : null;
  }
  const umsatzCent = neueste
    ? p.abrechnungen.reduce((summe, a) => {
        const ids = new Set(a.events.map((e) => e.zaehlungId));
        const vorschlag = eventEinnahmenVorschlag(
          a.sollCent,
          p.zaehlungen.filter((z) => ids.has(z.id)).map(alsVorschlag),
        ).find((e) => e.eventId === p.eventId);
        return summe + (vorschlag?.betragCent ?? 0);
      }, 0)
    : p.vorschlagCent;
  return { zaehlungId: gezaehlt.id, gezaehltCent: gezaehlt.summeCent, umsatzCent };
}

/** The newest Abrechnung that is not reversed. */
export const letzteAbrechnung = (liste: readonly AbrechnungKurz[]): AbrechnungKurz | undefined =>
  [...liste].filter((a) => !a.storniert).sort(neuesteZuerst)[0];

/** Dienst-Zählungen made after `seit` (an ISO timestamp, null = all), the newest per event. */
export const offeneZaehlungen = <T extends { id: string; eventId: string; gezaehltAm: string }>(
  zaehlungen: readonly T[],
  seit: string | null,
): T[] => neuesteJeEvent(zaehlungen.filter((z) => seit === null || z.gezaehltAm > seit));

/** The `KasseDto` of one Kasse from its loaded parts. */
export function baueKasseDto(p: {
  konto: { id: string; name: string; archiviert: boolean };
  bestand: BestandKonto;
  grundbestand: readonly StueckelungDto[];
  erloesKonto: KontoVerweisDto;
  zielFach: KontoVerweisDto;
  abrechnungen: readonly AbrechnungKurz[];
  zaehlungen: readonly { id: string; eventId: string; gezaehltAm: string }[];
  standardKategorieIds: readonly string[];
}): KasseDto {
  const letzte = letzteAbrechnung(p.abrechnungen);
  return {
    kontoId: p.konto.id,
    name: p.konto.name,
    archiviert: p.konto.archiviert,
    grundbestand: stueckelungVollstaendig(
      new Map(p.grundbestand.map((s) => [s.nennwertCent, s.anzahl])),
    ),
    bestand: stueckelungVollstaendig(p.bestand.anzahl),
    saldoCent: p.bestand.saldoCent,
    standardErloesKonto: p.erloesKonto,
    standardZielFach: p.zielFach,
    letzteAbrechnung: letzte
      ? { id: letzte.id, datum: letzte.datum, buchung: letzte.buchung }
      : null,
    offeneZaehlungen: offeneZaehlungen(p.zaehlungen, letzte?.erstelltAm ?? null).length,
    standardKategorieIds: [...p.standardKategorieIds],
  };
}

/** Why a Kasse cannot be counted or settled (empty = fine). */
export const kasseNutzbarFehler = (
  stamm: unknown,
  konto: { name: string; archiviert: boolean } | undefined,
): string[] => {
  if (!stamm || !konto) return ['Die Kasse gibt es nicht.'];
  if (konto.archiviert) return [`Die Kasse „${konto.name}“ ist archiviert.`];
  return [];
};

/** Event display title: its own title or the name of its Kategorie. */
export const eventTitelAnzeige = (titel: string | null, kategorie: string): string =>
  titel && titel.trim() !== '' ? titel : kategorie;

/**
 * The Kassen of an event with their income and the sum. Rows: the assigned Kassen and every other
 * Kasse that was counted at the event (assigned first, then by name); archived Kassen are not passed in.
 * `zaehlungen` are all counts of those Kassen (any event), `abrechnungen` all Abrechnungen with the
 * event, `storniert` the ids of the reversed Buchungen.
 */
export function baueEventKassen(p: {
  eventId: string;
  kassen: readonly { kontoId: string; name: string; saldoCent: number; seit: string | null }[];
  zugewiesen: ReadonlySet<string>;
  zaehlungen: readonly EventZaehlung[];
  abrechnungen: readonly EventAbrechnung[];
  storniert: ReadonlySet<string | null>;
}): { kassen: EventKasseDto[]; summeCent: number; unvollstaendig: boolean } {
  const abgerechnet = abgerechneteBetraege(
    p.abrechnungen.flatMap((a) =>
      a.events
        .filter((e) => e.eventId === p.eventId)
        .map((e) => ({ kontoId: a.kontoId, buchungId: a.buchungId, betragCent: e.betragCent })),
    ),
    p.storniert,
  );
  const zeilen = p.kassen
    .map((k): EventKasseDto => {
      const eigene = p.zaehlungen.filter((z) => z.kontoId === k.kontoId);
      const gezaehlt = eigene.some((z) => z.eventId === p.eventId);
      const aktive = p.abrechnungen
        .filter(
          (a) =>
            a.kontoId === k.kontoId &&
            (a.buchungId === null || !p.storniert.has(a.buchungId)) &&
            a.events.some((e) => e.eventId === p.eventId),
        )
        .sort(neuesteZuerst);
      const e = eventKassenEinnahme({
        eventId: p.eventId,
        sollCent: k.saldoCent,
        zaehlungen: eigene
          .filter((z) => k.seit === null || z.gezaehltAm > k.seit)
          .map(alsVorschlag),
        abgerechnetCent: abgerechnet.get(k.kontoId) ?? null,
      });
      return {
        kontoId: k.kontoId,
        name: k.name,
        zugewiesen: p.zugewiesen.has(k.kontoId),
        gezaehlt,
        einnahmeCent: e.einnahmeCent,
        status: e.status,
        dienst: eventKasseDienst({
          eventId: p.eventId,
          zaehlungen: eigene,
          abrechnungen: aktive,
          vorschlagCent: e.einnahmeCent,
        }),
        abrechnung: eventKasseAbrechnung(p.eventId, aktive),
      };
    })
    .filter((k) => k.zugewiesen || k.gezaehlt || k.status === 'abgerechnet')
    .sort((a, b) => Number(b.zugewiesen) - Number(a.zugewiesen) || a.name.localeCompare(b.name));
  return { kassen: zeilen, ...eventKassenSumme(zeilen) };
}
