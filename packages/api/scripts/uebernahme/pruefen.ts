import {
  gebindeFehler,
  MHD_ARTEN,
  rechnungsempfaengerEingabeSchema,
  STEUERSATZ_ARTEN,
  VERPACKUNGSEINHEITEN,
  type Gebinde,
} from '@c4/shared';
import type { Datensatz } from './csv';
import { norm, zahl } from './mapping';
import {
  entscheidungLesen,
  type AppDaten,
  type Bereich,
  type CsvDaten,
  type Entscheidung,
  type Zuordnung,
} from './typen';

export interface Zaehler {
  neu: number;
  zusammen: number;
  nicht: number;
}
export interface PruefErgebnis {
  zusammenfassung: Record<Bereich, Zaehler>;
  fehler: string[];
  /** Things worth a look that do not stop the import. */
  warnungen: string[];
}

const MAX_NAME = 120;
const ganzzahl = (s: string | undefined): number | null => {
  const n = zahl(s);
  return n !== null && Number.isInteger(n) ? n : null;
};

/** Looks up a Kategorie by id or (case-insensitive) name among the Aufwand Konten. */
export function kategorieFinden(
  eingabe: string,
  konten: { id: string; name: string }[],
): { id: string; name: string } | undefined {
  const t = eingabe.trim();
  return konten.find((k) => k.id === t) ?? konten.find((k) => norm(k.name) === norm(t));
}

/** Gebinde data of a CSV row; null fields for empty cells. Errors are returned as text. */
export function gebindeDatenAus(z: Datensatz): { daten: Omit<Gebinde, 'id'>; fehler: string[] } {
  const fehler: string[] = [];
  const leer = (s: string | undefined) => (s ?? '').trim() === '';
  let menge: number | null = null;
  if (!leer(z.menge)) {
    menge = zahl(z.menge);
    if (menge === null || menge <= 0) fehler.push('menge ist keine positive Zahl');
  }
  const einheit = (z.einheit ?? '').trim();
  if (einheit !== '' && !['l', 'kg', 'stk'].includes(einheit))
    fehler.push('einheit muss l, kg, stk oder leer sein');
  const verpackung = (z.verpackungseinheit ?? '').trim();
  if (!(VERPACKUNGSEINHEITEN as readonly string[]).includes(verpackung))
    fehler.push(`verpackungseinheit „${verpackung}“ unbekannt`);
  let pfandCent: number | null = null;
  if (!leer(z.pfand_cent)) {
    pfandCent = ganzzahl(z.pfand_cent);
    if (pfandCent === null || pfandCent < 0) fehler.push('pfand_cent ist keine ganze Zahl ≥ 0');
  }
  let unterAnzahl: number | null = null;
  if (!leer(z.unter_anzahl)) {
    unterAnzahl = ganzzahl(z.unter_anzahl);
    if (unterAnzahl === null) fehler.push('unter_anzahl ist keine ganze Zahl');
  }
  return {
    daten: {
      menge,
      einheit: (einheit === '' ? null : einheit) as Gebinde['einheit'],
      verpackungseinheit: verpackung as Gebinde['verpackungseinheit'],
      pfandCent,
      unterGebindeId: null,
      unterAnzahl,
    },
    fehler,
  };
}

/** Validates the Lauf 1 CSVs against the target environment; writes nothing. */
export function pruefen(csv: CsvDaten, app: AppDaten, zuordnung: Zuordnung = {}): PruefErgebnis {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const zusammenfassung = Object.fromEntries(
    (Object.keys(csv) as Bereich[]).map((b) => [b, { neu: 0, zusammen: 0, nicht: 0 }]),
  ) as Record<Bereich, Zaehler>;
  const f = (bereich: Bereich, z: Datensatz, text: string) =>
    fehler.push(`${bereich}.csv, access_id ${z.access_id || '?'}: ${text}`);

  const ziele: Record<Bereich, Set<string>> = {
    rechnungssteller: new Set(app.rechnungssteller.map((x) => x.id)),
    rechnungsempfaenger: new Set(app.empfaenger.map((x) => x.id)),
    warengruppen: new Set(app.warengruppen.map((x) => x.id)),
    gebinde: new Set(app.gebinde.map((x) => x.id)),
    artikel: new Set(app.waren.map((x) => x.id)),
    buch: new Set(app.seiten.map((x) => x.id)),
  };

  const entscheidungen = new Map<Bereich, Map<string, Entscheidung>>();
  for (const bereich of Object.keys(csv) as Bereich[]) {
    const karte = new Map<string, Entscheidung>();
    entscheidungen.set(bereich, karte);
    const ids = new Set<string>();
    for (const z of csv[bereich]) {
      if (ids.has(z.access_id!)) f(bereich, z, 'access_id kommt doppelt vor');
      ids.add(z.access_id!);
      const e = entscheidungLesen(z.entscheidung);
      if (!e) {
        f(bereich, z, `unbekannte entscheidung „${z.entscheidung ?? ''}“`);
        continue;
      }
      karte.set(z.access_id!, e);
      if (e.art === 'uebernehmen') zusammenfassung[bereich].neu++;
      else if (e.art === 'nicht') zusammenfassung[bereich].nicht++;
      else {
        zusammenfassung[bereich].zusammen++;
        if (!ziele[bereich].has(e.ziel))
          f(bereich, z, `zusammen-Ziel „${e.ziel}“ existiert in der App nicht`);
      }
    }
  }
  const art = (bereich: Bereich, z: Datensatz) =>
    entscheidungen.get(bereich)!.get(z.access_id!)?.art;
  const uebernommen = (bereich: Bereich, z: Datensatz) => art(bereich, z) === 'uebernehmen';
  /** Is this Access id taken over or merged (so something exists in the app afterwards)? */
  const vorhanden = (bereich: Bereich, accessId: string) => {
    const e = entscheidungen.get(bereich)!.get(accessId);
    return e?.art === 'uebernehmen' || e?.art === 'zusammen';
  };

  const doppelteNamen = (bereich: Bereich, text: string) => {
    const gesehen = new Set<string>();
    for (const z of csv[bereich]) {
      if (!uebernommen(bereich, z)) continue;
      const k = norm(z.name ?? '');
      if (gesehen.has(k)) f(bereich, z, `${text} „${z.name}“ kommt mehrfach zum Übernehmen vor`);
      gesehen.add(k);
    }
  };
  const nameLaenge = (bereich: Bereich, z: Datensatz) => {
    const name = (z.name ?? '').trim();
    if (name === '') f(bereich, z, 'name fehlt');
    else if (name.length > MAX_NAME) f(bereich, z, `name ist länger als ${MAX_NAME} Zeichen`);
  };

  for (const z of csv.rechnungssteller)
    if (uebernommen('rechnungssteller', z)) nameLaenge('rechnungssteller', z);
  doppelteNamen('rechnungssteller', 'Rechnungssteller');

  for (const z of csv.rechnungsempfaenger) {
    if (!uebernommen('rechnungsempfaenger', z)) continue;
    nameLaenge('rechnungsempfaenger', z);
    const r = rechnungsempfaengerEingabeSchema.safeParse({
      name: (z.name ?? '').trim(),
      strasse: z.strasse ?? '',
      plz: z.plz ?? '',
      ort: z.ort ?? '',
      land: (z.land ?? '').trim() || undefined,
      email: z.email ?? '',
      ustId: z.ust_id ?? '',
      kaeuferreferenz: z.kaeuferreferenz ?? '',
    });
    if (!r.success)
      for (const i of r.error.issues)
        f('rechnungsempfaenger', z, `${i.path.join('.') || 'eintrag'}: ${i.message}`);
  }

  for (const z of csv.warengruppen) {
    if (!uebernommen('warengruppen', z)) continue;
    nameLaenge('warengruppen', z);
    const k = (z.kategorie ?? '').trim();
    if (k === '')
      warnungen.push(`warengruppen.csv, access_id ${z.access_id}: keine kategorie („${z.name}“)`);
    else if (!kategorieFinden(k, app.aufwandKonten))
      f('warengruppen', z, `kategorie „${k}“ ist kein aktives Aufwand-Konto`);
  }
  doppelteNamen('warengruppen', 'Warengruppe');

  // Gebinde: build the list of all Gebinde (app + CSV) to reuse `gebindeFehler`.
  const appIdVonGebinde = (z: Datensatz): string | undefined => {
    const e = entscheidungen.get('gebinde')!.get(z.access_id!);
    return e?.art === 'uebernehmen'
      ? `access:${z.access_id}`
      : e?.art === 'zusammen'
        ? e.ziel
        : undefined;
  };
  const csvGebinde: Gebinde[] = [];
  const csvZeilen = new Map<string, Datensatz>();
  for (const z of csv.gebinde) {
    csvZeilen.set(z.access_id!, z);
    if (!uebernommen('gebinde', z)) continue;
    const { daten } = gebindeDatenAus(z);
    csvGebinde.push({ ...daten, id: `access:${z.access_id}`, unterGebindeId: null });
  }
  for (const g of csvGebinde) {
    const z = csvZeilen.get(g.id.slice('access:'.length))!;
    const unter = (z.unter_access_id ?? '').trim();
    if (unter === '') continue;
    const uz = csvZeilen.get(unter);
    g.unterGebindeId = uz ? (appIdVonGebinde(uz) ?? null) : null;
  }
  const alleGebinde = [...app.gebinde, ...csvGebinde];
  for (const z of csv.gebinde) {
    if (!uebernommen('gebinde', z)) continue;
    const { fehler: datenFehler } = gebindeDatenAus(z);
    for (const t of datenFehler) f('gebinde', z, t);
    const unter = (z.unter_access_id ?? '').trim();
    if (unter !== '') {
      const uz = csvZeilen.get(unter);
      if (!uz) f('gebinde', z, `unter_access_id ${unter} gibt es nicht`);
      else if (!vorhanden('gebinde', unter))
        f('gebinde', z, `Untergebinde ${unter} ist weder übernommen noch zusammengeführt`);
    }
    if (datenFehler.length === 0) {
      const g = csvGebinde.find((x) => x.id === `access:${z.access_id}`)!;
      if (unter !== '' && g.unterGebindeId === null) continue;
      const text = gebindeFehler(g, alleGebinde);
      if (text) f('gebinde', z, text);
    }
  }

  for (const z of csv.artikel) {
    if (!uebernommen('artikel', z)) continue;
    nameLaenge('artikel', z);
    if (!(STEUERSATZ_ARTEN as readonly string[]).includes(z.steuersatz_art ?? ''))
      f('artikel', z, `steuersatz_art „${z.steuersatz_art ?? ''}“ unbekannt`);
    if (!(MHD_ARTEN as readonly string[]).includes(z.mhd_art ?? ''))
      f('artikel', z, `mhd_art „${z.mhd_art ?? ''}“ unbekannt`);
    const wg = (z.warengruppe_access_id ?? '').trim();
    if (!vorhanden('warengruppen', wg))
      f('artikel', z, `Warengruppe ${wg || '(leer)'} ist weder übernommen noch zusammengeführt`);
    const gb = (z.gebinde_access_id ?? '').trim();
    if (!vorhanden('gebinde', gb))
      f('artikel', z, `Gebinde ${gb || '(leer)'} ist weder übernommen noch zusammengeführt`);
  }
  doppelteNamen('artikel', 'Artikel');

  // Buch
  const nummern = new Map<number, string>();
  const subs = new Map<string, string>();
  const bekannteSubs = new Set(app.konten.map((k) => k.sub));
  for (const z of csv.buch) {
    if (!uebernommen('buch', z)) continue;
    const nummer = ganzzahl(z.nummer);
    const sub = (z.mitglied_sub ?? '').trim();
    const extern = (z.extern_name ?? '').trim();
    // A page from an earlier run (mapped or same number and owner) is "already there", not a conflict.
    const schonDa =
      zuordnung.buch?.[z.access_id!] !== undefined ||
      app.seiten.some(
        (s) =>
          s.nummer === nummer &&
          (sub !== ''
            ? s.mitgliedSub === sub
            : s.mitgliedSub === null && norm(s.externName ?? '') === norm(extern)),
      );
    if (nummer === null || nummer <= 0) f('buch', z, 'nummer ist keine positive ganze Zahl');
    else {
      const frueher = nummern.get(nummer);
      if (frueher) f('buch', z, `Buchnummer ${nummer} kommt auch bei access_id ${frueher} vor`);
      nummern.set(nummer, z.access_id!);
      if (!schonDa && app.seiten.some((s) => s.nummer === nummer))
        f('buch', z, `Buchnummer ${nummer} ist bei einer aktiven Seite in der App schon vergeben`);
    }
    if (sub === '' && extern === '') f('buch', z, 'weder mitglied_sub noch extern_name gesetzt');
    else if (sub !== '' && extern !== '')
      f('buch', z, 'mitglied_sub und extern_name sind beide gesetzt');
    if (sub !== '') {
      if (!bekannteSubs.has(sub)) f('buch', z, `mitglied_sub ${sub} ist unbekannt`);
      const frueher = subs.get(sub);
      if (frueher) f('buch', z, `Mitglied hat auch bei access_id ${frueher} eine Seite`);
      subs.set(sub, z.access_id!);
      if (!schonDa && app.seiten.some((s) => s.mitgliedSub === sub))
        f(
          'buch',
          z,
          'Mitglied hat in der App schon eine aktive Seite (zusammen:<seiten-id> verwenden)',
        );
    }
    if (extern.length > MAX_NAME) f('buch', z, `extern_name ist länger als ${MAX_NAME} Zeichen`);
  }

  return { zusammenfassung, fehler, warnungen };
}

/** Checks the Saldenliste of Lauf 2. */
export function saldenlisteVerifizieren(
  zeilen: Datensatz[],
  seitenIds: Set<string>,
): { fehler: string[]; uebernehmen: number; nicht: number } {
  const fehler: string[] = [];
  let uebernehmen = 0;
  let nicht = 0;
  for (const z of zeilen) {
    const wo = `saldenliste.csv, nummer ${z.nummer || '?'}`;
    const e = entscheidungLesen(z.entscheidung);
    if (!e || e.art === 'zusammen') {
      fehler.push(`${wo}: entscheidung muss uebernehmen oder nicht sein`);
      continue;
    }
    if (e.art === 'nicht') {
      nicht++;
      continue;
    }
    uebernehmen++;
    if (ganzzahl(z.saldo_cent) === null) fehler.push(`${wo}: saldo_cent ist keine ganze Zahl`);
    if (!(z.seite_id ?? '').trim()) fehler.push(`${wo}: seite_id fehlt (Seite in Lauf 1 anlegen)`);
    else if (!seitenIds.has(z.seite_id!.trim()))
      fehler.push(`${wo}: seite_id ${z.seite_id} ist in der App keine aktive Seite`);
  }
  return { fehler, uebernehmen, nicht };
}
