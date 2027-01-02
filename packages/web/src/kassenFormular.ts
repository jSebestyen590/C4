import {
  anzahlenAus,
  NENNWERTE_CENT,
  type BestandKonto,
  type EventEinnahme,
  type EventKasseDto,
  type KassenTransfer,
  type StueckelungDto,
} from '@c4/shared';
import { mengeVon, mengenStueckelung, stueckelungMengen, type Mengen } from './bargeldFormular';

// Pure logic of the Kassen pages (Abrechnung): Fehlbestand, Nachschub (coin rolls), the transfers of
// the request body and the event allocation as typed.

/** Nachschub of one denomination: the Fach to take from and how many pieces (rolls x roll size). */
export interface NachschubWahl {
  fachId: string | null;
  stueck: number | null;
}
export type NachschubMap = Record<number, NachschubWahl | undefined>;

/**
 * Per denomination how many pieces are still missing to refill the Kasse to the Grundbestand:
 * `grundbestand - ist` minus what the transfer takes from the Ziel-Fach (negative transfer).
 * Only denominations with a positive shortfall appear.
 */
export function fehlbestandJe(
  ist: Mengen,
  grundbestand: readonly StueckelungDto[],
  transfer: Mengen,
): Map<number, number> {
  const grund = anzahlenAus(grundbestand);
  const fehlt = new Map<number, number>();
  for (const n of NENNWERTE_CENT) {
    const bedarf = (grund.get(n) ?? 0) - mengeVon(ist, n);
    const gedeckt = Math.max(0, -mengeVon(transfer, n));
    if (bedarf - gedeckt > 0) fehlt.set(n, bedarf - gedeckt);
  }
  return fehlt;
}

/** The Ziel-Fach stock with the Nachschub that lands in it. */
export function zielBestandMitNachschub(
  bestandZiel: readonly StueckelungDto[],
  nachschub: NachschubMap,
): StueckelungDto[] {
  const m = anzahlenAus(bestandZiel);
  for (const n of NENNWERTE_CENT) {
    const w = nachschub[n];
    if (w?.fachId && w.stueck && w.stueck > 0) m.set(n, (m.get(n) ?? 0) + w.stueck);
  }
  return NENNWERTE_CENT.map((n) => ({ nennwertCent: n, anzahl: m.get(n) ?? 0 }));
}

/** Transfers of the request: the Ziel-Fach entries as typed (signed) and every Nachschub as a negative count. */
export function transfersBody(
  zielFachId: string,
  transfer: Mengen,
  nachschub: NachschubMap,
): KassenTransfer[] {
  const ziel = mengenStueckelung(transfer).map((s) => ({ fachId: zielFachId, ...s }));
  const quellen = NENNWERTE_CENT.flatMap((n) => {
    const w = nachschub[n];
    return w?.fachId && w.stueck && w.stueck > 0
      ? [{ fachId: w.fachId, nennwertCent: n, anzahl: -w.stueck }]
      : [];
  });
  return [...ziel, ...quellen];
}

/** The proposal with the amounts the user typed laid over it (typed `null` = emptied = 0). */
export function eventBetraegeMit(
  vorschlag: readonly EventEinnahme[],
  eingaben: Readonly<Record<string, number | null | undefined>>,
): EventEinnahme[] {
  return vorschlag.map((v) => {
    const e = eingaben[v.eventId];
    return e === undefined ? v : { ...v, betragCent: e ?? 0 };
  });
}

/** The Fächer as stock accounts for the client-side stock rule. */
export function faecherAlsBestand(
  faecher: readonly {
    id: string;
    name: string;
    saldoCent: number;
    bestand: readonly StueckelungDto[];
  }[],
): BestandKonto[] {
  return faecher.map((f) => ({
    id: f.id,
    name: f.name,
    art: 'bargeld',
    stueckelung: true,
    saldoCent: f.saldoCent,
    anzahl: anzahlenAus(f.bestand),
  }));
}

/** `Mengen` of the Grundbestand as a form start value. */
export const grundbestandMengen = (g: readonly StueckelungDto[]): Mengen =>
  Object.fromEntries(g.filter((s) => s.anzahl > 0).map((s) => [s.nennwertCent, s.anzahl]));

/** One row of the review matrix: counts per denomination (signed) and their value. */
export interface MatrixZeile {
  key: string;
  label: string;
  werte: Record<number, number>;
  summeCent: number;
  /**
   * Only for Fach rows: what differs between „vorher“ and „nachher“ (the same on both rows).
   * A changed denomination may have the value 0, then it is missing in `werte`.
   */
  geaendert?: { nennwerte: ReadonlySet<number>; summe: boolean };
}

const zeileAus = (key: string, label: string, m: ReadonlyMap<number, number>): MatrixZeile => ({
  key,
  label,
  werte: Object.fromEntries([...m].filter(([, a]) => a !== 0)),
  summeCent: [...m].reduce((s, [n, a]) => s + n * a, 0),
});

/** The „vorher“ and „nachher“ row of a Fach, both marked with what changes. */
function fachZeilen(
  key: string,
  name: string,
  vorher: ReadonlyMap<number, number>,
  nachher: ReadonlyMap<number, number>,
): MatrixZeile[] {
  const a = zeileAus(`${key}-vorher`, `${name} vorher`, vorher);
  const b = zeileAus(`${key}-nachher`, `${name} nachher`, nachher);
  const geaendert = {
    nennwerte: new Set(
      NENNWERTE_CENT.filter((n) => (vorher.get(n) ?? 0) !== (nachher.get(n) ?? 0)),
    ),
    summe: a.summeCent !== b.summeCent,
  };
  return [
    { ...a, geaendert },
    { ...b, geaendert },
  ];
}

/**
 * Rows of the review matrix of a Kassenabrechnung: the counted Kasse, its delta (negative = goes
 * out), the Ziel-Fach before and after, and each Nachschub Fach before and after.
 */
export function abrechnungsMatrix(p: {
  ist: readonly StueckelungDto[];
  transfers: readonly KassenTransfer[];
  zielFach: { id: string; name: string; bestand: readonly StueckelungDto[] };
  quellen: readonly { id: string; name: string; bestand: readonly StueckelungDto[] }[];
}): MatrixZeile[] {
  const ziel = anzahlenAus(p.transfers.filter((t) => t.fachId === p.zielFach.id));
  const delta = new Map([...ziel].map(([n, a]) => [n, -a]));
  const zielVorher = anzahlenAus(p.zielFach.bestand);
  const zielNachher = new Map(zielVorher);
  for (const [n, a] of ziel) zielNachher.set(n, (zielNachher.get(n) ?? 0) + a);
  const faecher: MatrixZeile[] = [];
  const nachschubIds = [
    ...new Set(p.transfers.filter((t) => t.fachId !== p.zielFach.id).map((t) => t.fachId)),
  ];
  for (const id of nachschubIds) {
    const quelle = p.quellen.find((q) => q.id === id);
    const raus = anzahlenAus(p.transfers.filter((t) => t.fachId === id));
    const vorher = anzahlenAus(quelle?.bestand ?? []);
    const nachher = new Map(vorher);
    for (const [n, a] of raus) {
      nachher.set(n, (nachher.get(n) ?? 0) + a);
      zielNachher.set(n, (zielNachher.get(n) ?? 0) - a);
    }
    const name = quelle?.name ?? id;
    faecher.push(...fachZeilen(id, name, vorher, nachher));
  }
  return [
    zeileAus('ist', 'Kasse – gezählt (Ist)', anzahlenAus(p.ist)),
    zeileAus('delta', 'Kasse – Delta (Raus −, Rein +)', delta),
    ...fachZeilen('ziel', `${p.zielFach.name} (Ziel-Fach)`, zielVorher, zielNachher),
    ...faecher,
  ];
}

/**
 * The Kasse preselected when counting at an event: the first assigned, uncounted one, without one
 * the only active Kasse. Locked Kassen (`gesperrt`) are never preselected.
 */
export function zaehlVorauswahl(
  eventKassen: readonly Pick<EventKasseDto, 'kontoId' | 'zugewiesen' | 'gezaehlt'>[],
  aktive: readonly { kontoId: string }[],
  gesperrt: readonly string[] = [],
): string | null {
  const offen = eventKassen.find(
    (k) => k.zugewiesen && !k.gezaehlt && !gesperrt.includes(k.kontoId),
  );
  if (offen) return offen.kontoId;
  const einzige = aktive.length === 1 ? aktive[0]!.kontoId : null;
  return einzige && !gesperrt.includes(einzige) ? einzige : null;
}

/** Start values of a re-count: the counts of the valid Zählung of this Kasse, without zeros. */
export function zaehlungVorbelegung<
  Z extends { kontoId: string; ersetzt: boolean; posten: readonly StueckelungDto[] },
>(zaehlungen: readonly Z[], kontoId: string | null): { zaehlung: Z | null; ist: Mengen } {
  const zaehlung = zaehlungen.find((z) => z.kontoId === kontoId && !z.ersetzt) ?? null;
  const ist = stueckelungMengen((zaehlung?.posten ?? []).filter((p) => p.anzahl !== 0));
  return { zaehlung, ist };
}

/**
 * Expected content of a Kasse per denomination: the Dienst-Zählung of the latest event since the
 * last Abrechnung (ordered like `eventEinnahmenVorschlag`, of one event the newest count), without
 * one the stock of the books (the state after that Abrechnung).
 */
export function erwarteterBestand(
  zaehlungen: readonly {
    eventId: string;
    eventBeginn: string;
    gezaehltAm: string;
    posten: readonly StueckelungDto[];
  }[],
  bestand: readonly StueckelungDto[],
): Map<number, number> {
  const letzte = [...zaehlungen].sort(
    (a, b) =>
      a.eventBeginn.localeCompare(b.eventBeginn) ||
      a.eventId.localeCompare(b.eventId) ||
      a.gezaehltAm.localeCompare(b.gezaehltAm),
  );
  return anzahlenAus(letzte.at(-1)?.posten ?? bestand);
}
