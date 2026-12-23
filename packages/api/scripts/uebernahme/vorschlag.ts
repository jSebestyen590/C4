import { gebindeDoppelt, type Gebinde } from '@c4/shared';
import type { Datensatz } from './csv';
import {
  anschriftFelder,
  datumAus,
  emailAusHyperlink,
  empfaengerName,
  empfaengerNameMitZusatz,
  gebindeVorschlag,
  norm,
  saldoBerechnen,
  steuersatzArtAus,
} from './mapping';
import { NUTZUNG_AB, type AccessDaten, type AppDaten, type CsvDaten } from './typen';

interface Nutzung {
  anzahl: number;
  letzte: string;
}
type NutzungKarte = Map<string, Nutzung>;

function zaehlen(karte: NutzungKarte, id: string | undefined, datum: string, anzahl = 1): void {
  if (!id) return;
  const n = karte.get(id) ?? { anzahl: 0, letzte: '' };
  n.anzahl += anzahl;
  if (datum > n.letzte) n.letzte = datum;
  karte.set(id, n);
}

function zusammenfuehren(karte: NutzungKarte, id: string, von: Nutzung | undefined): void {
  if (von) zaehlen(karte, id, von.letzte, von.anzahl);
}

const keine: Nutzung = { anzahl: 0, letzte: '' };

/** `uebernehmen` / `nicht` / `zusammen:<id>` plus the reason. */
function entscheiden(
  treffer: string | undefined,
  nutzung: Nutzung,
  trefferHinweis: string,
  nichtErlaubt = true,
): { entscheidung: string; hinweis: string } {
  if (treffer) return { entscheidung: `zusammen:${treffer}`, hinweis: trefferHinweis };
  if (nichtErlaubt && (nutzung.letzte === '' || nutzung.letzte < NUTZUNG_AB)) {
    return { entscheidung: 'nicht', hinweis: `keine Verwendung seit ${NUTZUNG_AB}` };
  }
  return { entscheidung: 'uebernehmen', hinweis: '' };
}

const nutzungSpalten = (n: Nutzung) => ({
  nutzung_anzahl: String(n.anzahl),
  letzte_verwendung: n.letzte,
});

function nachNamen<T extends { id: string; name: string }>(liste: T[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of liste) if (!m.has(norm(x.name))) m.set(norm(x.name), x.id);
  return m;
}

/** Short description of a Gebinde row, e.g. `0.5 l flasche` or `20 × 0.5 l flasche`. */
export function gebindeBeschreibung(z: Datensatz, alle: Map<string, Datensatz>): string {
  const unter = alle.get((z.unter_access_id ?? '').trim());
  if (unter) return `${z.unter_anzahl} × ${gebindeBeschreibung(unter, alle)}`;
  return [z.menge, z.einheit, z.verpackungseinheit].filter(Boolean).join(' ');
}

/** Makes the names of the rows to take over unique: adds the Warengruppe, then the Gebinde. */
function artikelNamenEindeutig(
  artikel: Datensatz[],
  access: AccessDaten,
  gebinde: Map<string, Datensatz>,
): void {
  const gruppen = new Map(
    access.warengruppen.map((g) => [g.Warengruppen_ID!, (g.Bezeichnung ?? '').trim()]),
  );
  const doppelt = (zeilen: Datensatz[]) => {
    const anzahl = new Map<string, number>();
    for (const z of zeilen) anzahl.set(norm(z.name!), (anzahl.get(norm(z.name!)) ?? 0) + 1);
    return zeilen.filter((z) => (anzahl.get(norm(z.name!)) ?? 0) > 1);
  };
  const offen = () => artikel.filter((z) => z.entscheidung === 'uebernehmen');
  const ergaenzen = (z: Datensatz, teil: string, hinweis: string) => {
    z.name = teil ? `${z.name} (${teil})` : z.name!;
    z.hinweis = verbinden(z.hinweis!, hinweis);
  };
  for (const z of doppelt(offen())) {
    const wg = gruppen.get(z.warengruppe_access_id!) ?? '';
    ergaenzen(z, wg, 'Name ergänzt, weil mehrfach');
  }
  for (const z of doppelt(offen())) {
    const g = gebinde.get(z.gebinde_access_id!);
    if (g) z.name = `${z.name!.replace(/\)$/, '')}, ${gebindeBeschreibung(g, gebinde)})`;
  }
  // Still the same name: real duplicates in Access (same Warengruppe and Gebinde). Keep the most used one.
  const behalten = new Map<string, Datensatz>();
  for (const z of doppelt(offen()).sort(
    (a, b) => Number(b.nutzung_anzahl ?? 0) - Number(a.nutzung_anzahl ?? 0),
  )) {
    const erster = behalten.get(norm(z.name!));
    if (!erster) behalten.set(norm(z.name!), z);
    else {
      z.entscheidung = 'nicht';
      z.hinweis = verbinden(z.hinweis!, `Dublette von access_id ${erster.access_id}`);
    }
  }
}

const verbinden = (...teile: string[]) => teile.filter(Boolean).join('; ');

/** One row per Access record with the proposal; pure, no IO. */
export function vorschlagBauen(access: AccessDaten, app: AppDaten): CsvDaten {
  // Nutzung per Access table.
  const belegDatum = new Map(access.belege.map((b) => [b.Beleg_ID!, datumAus(b.Buchungsdatum)]));
  const stellerNutzung: NutzungKarte = new Map();
  for (const b of access.belege)
    zaehlen(stellerNutzung, b.Rechnungssteller_ID, datumAus(b.Buchungsdatum));
  const empfaengerNutzung: NutzungKarte = new Map();
  for (const r of access.rechnungen) zaehlen(empfaengerNutzung, r.Empfaenger_ID, datumAus(r.Datum));

  const artikelNutzung: NutzungKarte = new Map();
  const gebindeNutzung: NutzungKarte = new Map();
  for (const p of access.belegPosten) {
    const datum = belegDatum.get(p.Beleg_ID!) ?? '';
    zaehlen(artikelNutzung, p.Artikel_ID, datum);
    zaehlen(gebindeNutzung, p.Gebinde_ID, datum);
  }
  for (const p of access.rePosten) {
    zaehlen(artikelNutzung, p.Artikel_ID, datumAus(p.Datum));
    zaehlen(gebindeNutzung, p.Gebinde_ID, datumAus(p.Datum));
  }
  const gruppenNutzung: NutzungKarte = new Map();
  for (const a of access.artikel) {
    const n = artikelNutzung.get(a.Artikel_ID!);
    zusammenfuehren(gruppenNutzung, a.Warengruppen_ID!, n);
    zusammenfuehren(gebindeNutzung, a.Gebinde_ID!, n);
  }
  // A used Obergebinde needs its Untergebinde.
  for (const g of access.gebinde) {
    const unter = (g.Untereinheit ?? '').trim();
    if (unter && unter !== '0')
      zusammenfuehren(gebindeNutzung, unter, gebindeNutzung.get(g.Gebinde_ID!));
  }

  const rechnungssteller = access.rechnungssteller.map((r) => {
    const n = stellerNutzung.get(r.Rechnungssteller_ID!) ?? keine;
    const name = (r.Bezeichnung ?? '').trim();
    const e = entscheiden(
      nachNamen(app.rechnungssteller).get(norm(name)),
      n,
      'gleicher Name in der App',
    );
    return {
      access_id: r.Rechnungssteller_ID!,
      name,
      ...nutzungSpalten(n),
      entscheidung: e.entscheidung,
      hinweis: e.hinweis,
    };
  });

  const empfaenger = access.empfaenger.map((r) => {
    const n = empfaengerNutzung.get(r.RE_Empfaenger_ID!) ?? keine;
    const { name, zuLang } = empfaengerNameMitZusatz(r);
    const adresse = anschriftFelder(r);
    const e = entscheiden(nachNamen(app.empfaenger).get(norm(name)), n, 'gleicher Name in der App');
    return {
      access_id: r.RE_Empfaenger_ID!,
      name,
      ...adresse,
      email: '',
      ust_id: '',
      kaeuferreferenz: '',
      ...nutzungSpalten(n),
      entscheidung: e.entscheidung,
      hinweis: verbinden(
        e.hinweis,
        adresse.strasse && adresse.plz && adresse.ort ? '' : 'Anschrift fehlt: ergänzen oder nicht',
        zuLang ? 'Abteilung/c/o passt nicht in den Namen (über 120 Zeichen): ergänzen' : '',
      ),
    };
  });

  const aufwandNachName = nachNamen(app.aufwandKonten);
  const warengruppen = access.warengruppen.map((g) => {
    const n = gruppenNutzung.get(g.Warengruppen_ID!) ?? keine;
    const name = (g.Bezeichnung ?? '').trim();
    const e = entscheiden(
      nachNamen(app.warengruppen).get(norm(name)),
      n,
      'gleicher Name in der App',
    );
    const kategorie =
      app.aufwandKonten.find((k) => k.id === aufwandNachName.get(norm(name)))?.name ?? '';
    return {
      access_id: g.Warengruppen_ID!,
      name,
      kategorie,
      ...nutzungSpalten(n),
      entscheidung: e.entscheidung,
      hinweis: verbinden(e.hinweis, kategorie ? '' : 'Kategorie fehlt'),
    };
  });

  // Gebinde: Basisgebinde first, so Obergebinde can compare against the matched Untergebinde.
  const vorschlaege = access.gebinde.map((g) => ({ g, v: gebindeVorschlag(g) }));
  const appIdVon = new Map<string, string>();
  const appGebinde: Gebinde[] = app.gebinde;
  const gebindeZeilen = new Map<string, Datensatz>();
  const sortiert = [...vorschlaege].sort(
    (a, b) => Number(a.v.unterAccessId !== '') - Number(b.v.unterAccessId !== ''),
  );
  for (const { g, v } of sortiert) {
    const id = g.Gebinde_ID!;
    const n = gebindeNutzung.get(id) ?? keine;
    const unterApp = v.unterAccessId ? (appIdVon.get(v.unterAccessId) ?? null) : null;
    const doppelt =
      v.unterAccessId && !unterApp
        ? undefined
        : gebindeDoppelt(
            {
              menge: v.menge,
              einheit: v.einheit,
              verpackungseinheit: v.verpackungseinheit,
              pfandCent: v.pfandCent,
              unterGebindeId: unterApp,
              unterAnzahl: v.unterAnzahl,
            },
            appGebinde,
          );
    if (doppelt) appIdVon.set(id, doppelt.id);
    const e = entscheiden(doppelt?.id, n, 'gleiches Gebinde in der App');
    gebindeZeilen.set(id, {
      access_id: id,
      access_kolli: g.Kolli ?? '',
      access_volumen: g.Volumen ?? '',
      access_einheit: g.Einheit ?? '',
      access_pfand: g.Pfand ?? '',
      menge: v.menge === null ? '' : String(v.menge),
      einheit: v.einheit ?? '',
      verpackungseinheit: v.verpackungseinheit,
      pfand_cent: v.pfandCent === null ? '' : String(v.pfandCent),
      unter_access_id: v.unterAccessId,
      unter_anzahl: v.unterAnzahl === null ? '' : String(v.unterAnzahl),
      ...nutzungSpalten(n),
      entscheidung: e.entscheidung,
      hinweis: verbinden(
        v.hinweis.trim(),
        v.unterAccessId === '' && v.menge === null ? 'Menge fehlt: ergänzen' : '',
        e.hinweis,
      ),
    });
  }
  const gebinde = access.gebinde.map((g) => gebindeZeilen.get(g.Gebinde_ID!)!);

  const wareNachName = nachNamen(app.waren);
  const artikel = access.artikel.map((a) => {
    const n = artikelNutzung.get(a.Artikel_ID!) ?? keine;
    const name = (a.Bezeichnung ?? '').trim();
    const steuer = steuersatzArtAus(a.Steuersatz);
    const e = entscheiden(wareNachName.get(norm(name)), n, 'gleiche Ware in der App');
    return {
      access_id: a.Artikel_ID!,
      name,
      warengruppe_access_id: a.Warengruppen_ID ?? '',
      gebinde_access_id: a.Gebinde_ID ?? '',
      steuersatz_art: steuer ?? '',
      mhd_art: 'keins',
      ...nutzungSpalten(n),
      entscheidung: e.entscheidung,
      hinweis: verbinden(e.hinweis, steuer ? '' : `Steuersatz „${a.Steuersatz ?? ''}“ unbekannt`),
    };
  });

  artikelNamenEindeutig(artikel, access, gebindeZeilen);

  // Buch pages with their member.
  const mitgliedNachId = new Map(access.mitglieder.map((m) => [m.Mitglied_ID!, m]));
  const abrechnungenVon = new Map<string, Datensatz[]>();
  for (const a of access.abrechnungen) {
    const l = abrechnungenVon.get(a.Mitglied_ID!) ?? [];
    l.push(a);
    abrechnungenVon.set(a.Mitglied_ID!, l);
  }
  const kontoNachMail = new Map(
    app.konten.filter((k) => k.email).map((k) => [norm(k.email!), k] as const),
  );
  const kontoNachSub = new Map(app.konten.map((k) => [k.sub, k]));
  const mitgliederNachName = new Map<string, string[]>();
  for (const m of app.mitglieder) {
    const k = norm(`${m.vorname} ${m.nachname}`);
    mitgliederNachName.set(k, [...(mitgliederNachName.get(k) ?? []), m.sub]);
  }
  const buch = access.buch.map((b) => {
    const m = mitgliedNachId.get(b.Mitglied_ID!);
    const abrechnungen = abrechnungenVon.get(b.Mitglied_ID!) ?? [];
    const n: Nutzung = {
      anzahl: abrechnungen.length,
      letzte:
        abrechnungen
          .map((a) => datumAus(a.Datum))
          .sort()
          .at(-1) ?? '',
    };
    const saldo = saldoBerechnen(b.Anfangsbestand, abrechnungen);
    const vorname = (m?.Vorname ?? '').trim();
    const nachname = (m?.Nachname ?? '').trim();
    const mail = emailAusHyperlink(m?.Mail);
    const hinweise: string[] = [];
    let sub = mail ? (kontoNachMail.get(norm(mail))?.sub ?? '') : '';
    if (sub) hinweise.push('Mitglied per E-Mail gefunden');
    else {
      const treffer = mitgliederNachName.get(norm(`${vorname} ${nachname}`)) ?? [];
      if (treffer.length === 1) {
        sub = treffer[0]!;
        hinweise.push('Mitglied per Vor- und Nachname gefunden');
      } else if (treffer.length > 1) hinweise.push('Name in der App mehrdeutig');
    }
    const nummer = Number(b.Buch_ID);
    const seite = sub ? app.seiten.find((s) => s.mitgliedSub === sub) : undefined;
    if (!seite && app.seiten.some((s) => s.nummer === nummer))
      hinweise.push('Nummer ist in der App schon vergeben');
    const e = entscheiden(seite?.id, n, 'Mitglied hat schon eine aktive Seite', saldo === 0);
    return {
      access_id: b.Buch_ID!,
      nummer: b.Buch_ID!,
      access_name: [vorname, (m?.Spitzname ?? '').trim(), nachname].filter(Boolean).join(' '),
      mail,
      mitglied_sub: sub,
      username: sub ? (kontoNachSub.get(sub)?.username ?? '') : '',
      extern_name: sub ? '' : [vorname, nachname].filter(Boolean).join(' '),
      saldo_cent: String(saldo),
      ...nutzungSpalten(n),
      entscheidung: e.entscheidung,
      hinweis: verbinden(...hinweise, e.hinweis),
    };
  });

  return {
    rechnungssteller,
    rechnungsempfaenger: empfaenger,
    warengruppen,
    gebinde,
    artikel,
    buch,
  };
}
