import type {
  ERechnung,
  ERechnungMeldung,
  ERechnungPruefung,
  ERechnungPruefStufe,
} from './eRechnungTypen';

// Own checks without Schematron: the mandatory details of § 14 Abs. 4 UStG and the sum rules of EN 16931.
// Only a missing mandatory detail (or an unusable profile) is a `formatfehler` (the Vorsteuer is at risk);
// calculation errors and rule violations are a `warnung` (BMF letter of 15.10.2025: the invoice stays a valid
// E-Rechnung). Schematron findings (rule id, fatal/warning) can be merged in with `pruefungZusammenfuehren`.

/** `19 %`, `5,5 %`. */
const satzText = (satz: number): string => `${(satz / 100).toLocaleString('de-DE')} %`;

const euro = (cent: number): string =>
  `${(cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Rounds half away from zero. */
const runde = (x: number): number => (x < 0 ? -Math.round(-x) : Math.round(x));

const leer = (t: string | null | undefined): boolean => !t || t.trim() === '';

const anschriftFehlt = (p: ERechnung['verkaeufer']): boolean =>
  leer(p.anschrift.zeile1) || leer(p.anschrift.ort);

export function eRechnungPruefen(m: ERechnung): ERechnungPruefung {
  const meldungen: ERechnungMeldung[] = [];
  const add = (code: string, stufe: ERechnungPruefStufe, text: string) =>
    meldungen.push({ code, stufe, text, quelle: 'c4' });

  if (m.profil === 'MINIMUM' || m.profil === 'BASIC-WL') {
    add(
      'C4-PROFIL',
      'formatfehler',
      `Keine vollständige E-Rechnung (Profil ${m.profil}): Es fehlen die Rechnungspositionen.`,
    );
    return ergebnis(meldungen);
  }

  // § 14 Abs. 4 UStG
  if (leer(m.verkaeufer.name)) add('C4-UStG-1', 'formatfehler', 'Der Name des Verkäufers fehlt.');
  if (anschriftFehlt(m.verkaeufer))
    add('C4-UStG-1', 'formatfehler', 'Die Anschrift des Verkäufers ist unvollständig.');
  if (leer(m.kaeufer.name)) add('C4-UStG-1', 'formatfehler', 'Der Name des Käufers fehlt.');
  if (anschriftFehlt(m.kaeufer))
    add('C4-UStG-1', 'formatfehler', 'Die Anschrift des Käufers ist unvollständig.');
  if (leer(m.verkaeufer.ustIdNr) && leer(m.verkaeufer.steuernummer))
    add('C4-UStG-2', 'formatfehler', 'Die USt-IdNr. oder Steuernummer des Verkäufers fehlt.');
  if (leer(m.datum)) add('C4-UStG-3', 'formatfehler', 'Das Rechnungsdatum fehlt.');
  if (leer(m.nummer)) add('C4-UStG-4', 'formatfehler', 'Die Rechnungsnummer fehlt.');
  if (m.positionen.length === 0)
    add('C4-UStG-5', 'formatfehler', 'Die Rechnung enthält keine Positionen.');
  m.positionen.forEach((p, i) => {
    if (leer(p.text)) add('C4-UStG-5', 'formatfehler', `Position ${i + 1}: Die Bezeichnung fehlt.`);
    if (p.mengeMilli === 0)
      add('C4-UStG-5', 'warnung', `Position ${i + 1}: Die Menge fehlt oder ist 0.`);
  });
  if (leer(m.leistungsdatum) && leer(m.leistungVon) && leer(m.leistungBis))
    add('C4-UStG-6', 'warnung', 'Der Leistungszeitpunkt fehlt, es gilt das Rechnungsdatum.');
  if (m.steuern.length === 0)
    add('C4-UStG-7', 'formatfehler', 'Die Aufschlüsselung der Steuer nach Steuersätzen fehlt.');
  if (m.waehrung && m.waehrung !== 'EUR')
    add('C4-WAEHRUNG', 'warnung', `Die Rechnung lautet auf ${m.waehrung}, nicht auf EUR.`);

  // Sums
  const s = m.summen;
  const summenFehlen = [s.positionenNettoCent, s.nettoCent, s.steuerCent, s.bruttoCent].some(
    (x) => x === null,
  );
  if (summenFehlen) add('C4-SUMME-0', 'formatfehler', 'Die Rechnungssummen sind unvollständig.');
  const posSumme = m.positionen.reduce((t, p) => t + p.nettoCent, 0);
  if (s.positionenNettoCent !== null && s.positionenNettoCent !== posSumme)
    add(
      'C4-SUMME-1',
      'warnung',
      `Die Positionen ergeben ${euro(posSumme)}, die Rechnung nennt ${euro(s.positionenNettoCent)} als Summe der Positionen.`,
    );
  const nachlass = m.nachlaesse
    .filter((n) => n.art === 'nachlass')
    .reduce((t, n) => t + n.betragCent, 0);
  const zuschlag = m.nachlaesse
    .filter((n) => n.art === 'zuschlag')
    .reduce((t, n) => t + n.betragCent, 0);
  if (s.nachlaesseCent !== null && s.nachlaesseCent !== nachlass)
    add(
      'C4-SUMME-2',
      'warnung',
      'Die Nachlässe auf Rechnungsebene passen nicht zur Summe der Nachlässe.',
    );
  if (s.zuschlaegeCent !== null && s.zuschlaegeCent !== zuschlag)
    add(
      'C4-SUMME-2',
      'warnung',
      'Die Zuschläge auf Rechnungsebene passen nicht zur Summe der Zuschläge.',
    );
  if (s.positionenNettoCent !== null && s.nettoCent !== null) {
    const erwartet = s.positionenNettoCent - (s.nachlaesseCent ?? 0) + (s.zuschlaegeCent ?? 0);
    if (erwartet !== s.nettoCent)
      add(
        'C4-SUMME-3',
        'warnung',
        `Netto minus Nachlässe plus Zuschläge ergibt ${euro(erwartet)}, die Rechnung nennt ${euro(s.nettoCent)} als Gesamtbetrag ohne USt.`,
      );
  }
  const steuerSumme = m.steuern.reduce((t, x) => t + x.steuerCent, 0);
  if (s.steuerCent !== null && m.steuern.length > 0 && Math.abs(steuerSumme - s.steuerCent) > 1)
    add(
      'C4-SUMME-4',
      'warnung',
      `Die Steuerbeträge je Satz ergeben ${euro(steuerSumme)}, die Rechnung nennt ${euro(s.steuerCent)} Umsatzsteuer.`,
    );
  if (s.nettoCent !== null && s.steuerCent !== null && s.bruttoCent !== null) {
    if (s.nettoCent + s.steuerCent !== s.bruttoCent)
      add(
        'C4-SUMME-5',
        'warnung',
        `Netto plus USt ergibt ${euro(s.nettoCent + s.steuerCent)}, die Rechnung nennt ${euro(s.bruttoCent)} als Gesamtbetrag mit USt.`,
      );
  }
  if (s.bruttoCent !== null && s.zahlbetragCent !== null) {
    const erwartet = s.bruttoCent - (s.anzahlungCent ?? 0) + (s.rundungCent ?? 0);
    if (erwartet !== s.zahlbetragCent)
      add(
        'C4-SUMME-6',
        'warnung',
        `Der Zahlbetrag (${euro(s.zahlbetragCent)}) passt nicht zu Gesamtbetrag, Anzahlung und Rundung.`,
      );
  }

  // Tax per rate: base = lines - allowances + charges of that rate; tax = base * rate (+-1 ct)
  for (const st of m.steuern) {
    const grundlage =
      m.positionen
        .filter((p) => p.steuersatz === st.steuersatz && p.steuerKategorie === st.kategorie)
        .reduce((t, p) => t + p.nettoCent, 0) -
      m.nachlaesse
        .filter((n) => n.steuersatz === st.steuersatz && n.steuerKategorie === st.kategorie)
        .reduce((t, n) => t + (n.art === 'nachlass' ? n.betragCent : -n.betragCent), 0);
    if (grundlage !== st.grundlageCent)
      add(
        'C4-STEUER-1',
        'warnung',
        `Steuersatz ${satzText(st.steuersatz)}: Die Positionen ergeben ${euro(grundlage)}, die Rechnung nennt ${euro(st.grundlageCent)} als Entgelt.`,
      );
    const steuer = runde((st.grundlageCent * st.steuersatz) / 10000);
    if (Math.abs(steuer - st.steuerCent) > 1)
      add(
        'C4-STEUER-2',
        'warnung',
        `Steuersatz ${satzText(st.steuersatz)}: ${satzText(st.steuersatz)} von ${euro(st.grundlageCent)} sind ${euro(steuer)}, die Rechnung nennt ${euro(st.steuerCent)} Steuer.`,
      );
  }
  const nichtAufgefuehrt = m.positionen.filter(
    (p) =>
      !m.steuern.some((st) => st.steuersatz === p.steuersatz && st.kategorie === p.steuerKategorie),
  );
  if (m.steuern.length > 0 && nichtAufgefuehrt.length > 0)
    add(
      'C4-STEUER-3',
      'warnung',
      'Ein Steuersatz der Positionen fehlt in der Steueraufschlüsselung.',
    );

  return ergebnis(meldungen);
}

const ergebnis = (meldungen: ERechnungMeldung[]): ERechnungPruefung => ({
  stufe: meldungen.some((x) => x.stufe === 'formatfehler')
    ? 'formatfehler'
    : meldungen.length > 0
      ? 'warnung'
      : 'ok',
  meldungen,
});

/** Merges further findings (e.g. Schematron) into a result; the worst finding decides the level. */
export const pruefungZusammenfuehren = (
  a: ERechnungPruefung,
  weitere: readonly ERechnungMeldung[],
): ERechnungPruefung => ergebnis([...a.meldungen, ...weitere]);
