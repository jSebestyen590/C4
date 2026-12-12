import type { Datensatz } from './csv';
import { centAus, datumAus, saldoBerechnen } from './mapping';
import type { AccessDaten, Zuordnung } from './typen';

/** Stichtag of Lauf 2: only Abrechnungen up to this date count. */
export const STICHTAG = '2026-12-31';

/** Saldenliste of Lauf 2: one row per Buch page of Access; `seite_id` from the mapping of Lauf 1. */
export function saldenlisteBauen(access: AccessDaten, zuordnung: Zuordnung): Datensatz[] {
  const mitglied = new Map(access.mitglieder.map((m) => [m.Mitglied_ID!, m]));
  return access.buch.map((b) => {
    const m = mitglied.get(b.Mitglied_ID!);
    const abrechnungen = access.abrechnungen.filter(
      (a) => a.Mitglied_ID === b.Mitglied_ID && datumAus(a.Datum) <= STICHTAG,
    );
    const anfang = centAus(b.Anfangsbestand);
    const saldo = saldoBerechnen(b.Anfangsbestand, abrechnungen, STICHTAG);
    const seiteId = zuordnung.buch?.[b.Buch_ID!] ?? '';
    const hinweise: string[] = [];
    let entscheidung = 'uebernehmen';
    if (saldo === 0) {
      entscheidung = 'nicht';
      hinweise.push('Saldo 0');
    }
    if (!seiteId) {
      entscheidung = 'nicht';
      hinweise.push(saldo === 0 ? 'keine Seite angelegt' : 'KEINE SEITE ANGELEGT, aber Saldo ≠ 0');
    }
    return {
      nummer: b.Buch_ID!,
      name: [m?.Vorname, m?.Nachname]
        .map((x) => (x ?? '').trim())
        .filter(Boolean)
        .join(' '),
      seite_id: seiteId,
      anfangsbestand_cent: String(anfang),
      summe_cent: String(saldo - anfang),
      saldo_cent: String(saldo),
      anzahl_abrechnungen: String(abrechnungen.length),
      letzte_abrechnung:
        abrechnungen
          .map((a) => datumAus(a.Datum))
          .sort()
          .at(-1) ?? '',
      entscheidung,
      hinweis: hinweise.join('; '),
    };
  });
}
