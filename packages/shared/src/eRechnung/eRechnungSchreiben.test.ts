import { describe, expect, it } from 'vitest';
import { eRechnungLesen } from './eRechnungLesen';
import { eRechnungPruefen } from './eRechnungPruefen';
import { eRechnungSchreiben } from './eRechnungSchreiben';
import { rechnungQuellen as q } from './fixtures/rechnungQuellen';
import { rechnungBerechnen } from '../rechnungen';

const lesen = (name: string) => {
  const xml = eRechnungSchreiben(q[name]!);
  const e = eRechnungLesen(xml);
  if (!e.ok) throw new Error(e.fehler);
  return { xml, m: e.modell, profil: e.profil };
};

describe('eRechnungSchreiben', () => {
  it('ist deterministisch', () => {
    for (const name of Object.keys(q)) {
      expect(eRechnungSchreiben(q[name]!)).toBe(eRechnungSchreiben(q[name]!));
    }
    const xml = eRechnungSchreiben(q.netto!);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).not.toContain('\r');
  });

  it('wird gelesen und eigene Prüfung findet keine Fehler', () => {
    for (const name of Object.keys(q)) {
      const { m } = lesen(name);
      const pruefung = eRechnungPruefen(m);
      const fehler = pruefung.meldungen.filter((x) => x.stufe === 'formatfehler');
      // The "ohnePlz" case has no postcode on purpose; that is no own-check error either.
      expect(fehler, name).toEqual([]);
      expect(m.waehrung).toBe('EUR');
      expect(m.profilId).toBe('urn:cen.eu:en16931:2017');
    }
  });

  it('Brutto-Modus mit krummen Preisen: Zeilen ergeben die Steuersätze', () => {
    const { m, profil } = lesen('bruttoKrumm');
    expect(profil).toBe('EN16931');
    expect(m.typ).toBe('380');
    expect(m.nummer).toBe('RE-2026-0001');
    const b = rechnungBerechnen({ modus: 'brutto', posten: q.bruttoKrumm!.posten });
    expect(m.positionen).toHaveLength(3);
    expect(m.positionen.map((p) => p.nettoCent)).toEqual(b.nettoCent);
    expect(m.summen.positionenNettoCent).toBe(b.nettoCent.reduce((a, c) => a + c, 0));
    expect(m.summen.zahlbetragCent).toBe(b.summe);
    expect(m.summen.bruttoCent).toBe(b.summe);
    expect(m.steuern).toHaveLength(2);
  });

  it('Netto-Modus', () => {
    const { m } = lesen('netto');
    expect(m.summen.positionenNettoCent).toBe(9999 + 2500);
    expect(m.summen.steuerCent).toBe(1900 + 175);
    expect(m.positionen[0]!.mengeMilli).toBe(3000);
  });

  it('Preis: exakt als Nettopreis, sonst mit Basismenge', () => {
    // 3 x 33,33 EUR net: price exact
    expect(eRechnungSchreiben(q.netto!)).toContain('<ram:ChargeAmount>33.3300</ram:ChargeAmount>');
    // 13 x 0,77 brutto at 7 %: the distributed net per line rarely divides exactly
    const xml = eRechnungSchreiben(q.bruttoKrumm!);
    const mitBasis = [...xml.matchAll(/<ram:BasisQuantity/g)].length;
    const ohneBasis = [
      ...xml.matchAll(
        /<ram:NetPriceProductTradePrice><ram:ChargeAmount>[\d.]+<\/ram:ChargeAmount><\/ram:NetPriceProductTradePrice>/g,
      ),
    ].length;
    expect(mitBasis + ohneBasis).toBe(3);
    expect(mitBasis).toBeGreaterThan(0);
  });

  it('Pfand als eigene Zeile direkt nach dem Posten', () => {
    const { m } = lesen('pfand');
    expect(m.positionen.map((p) => p.text)).toEqual([
      'Mineralwasser',
      'Pfand Mineralwasser',
      'Vollmilch',
      'Pfand Vollmilch',
    ]);
    expect(m.positionen[1]!.mengeMilli).toBe(4000);
    expect(m.positionen[1]!.einheit).toBe('C62');
    const b = rechnungBerechnen({ modus: 'brutto', posten: q.pfand!.posten });
    expect(m.summen.bruttoCent).toBe(b.summe);
  });

  it('zwei Steuersätze mit USt-Id und Käuferreferenz', () => {
    const { m } = lesen('zweiSaetze');
    expect(m.steuern.map((s) => s.steuersatz).sort((a, b) => a - b)).toEqual([700, 1900]);
    expect(m.kaeufer.ustIdNr).toBe('DE123456789');
    expect(m.kaeuferReferenz).toBe('04011000-12345-34');
    expect(m.verkaeufer.steuernummer).toBe('232/123/45678');
  });

  it('Menge mit Nachkomma', () => {
    const { m, xml } = lesen('nachkommaMenge');
    expect(m.positionen[0]!.mengeMilli).toBe(1500);
    expect(xml).toContain('<ram:BilledQuantity unitCode="HUR">1.5</ram:BilledQuantity>');
    expect(xml).toContain('<ram:ChargeAmount>45.0000</ram:ChargeAmount>');
  });

  it('Leistungszeitraum statt Leistungsdatum', () => {
    const { m } = lesen('zeitraum');
    expect(m.leistungVon).toBe('2026-11-01');
    expect(m.leistungBis).toBe('2026-11-30');
    expect(m.leistungsdatum).toBe('2026-11-30'); // BT-72 = end of the period
    expect(lesen('netto').m.leistungsdatum).toBe('2026-12-02');
  });

  it('Leistungsdatum: BT-72 immer gesetzt (bei Zeitraum = Ende), BG-14 nur bei Zeitraum, nie ein leeres Delivery', () => {
    const { xml } = lesen('zeitraum');
    expect(xml).toContain('<ram:BillingSpecifiedPeriod>');
    expect(xml).toContain('<ram:OccurrenceDateTime><udt:DateTimeString format="102">20261130');
    expect(lesen('netto').xml).not.toContain('<ram:BillingSpecifiedPeriod>');
    for (const name of Object.keys(q)) {
      expect(lesen(name).xml).not.toContain(
        '<ram:ApplicableHeaderTradeDelivery></ram:ApplicableHeaderTradeDelivery>',
      );
    }
  });

  it('Stornorechnung: 381, Bezug auf das Original, positive Beträge', () => {
    const { m, xml } = lesen('storno');
    expect(m.typ).toBe('381');
    expect(m.bezuege).toEqual([{ nummer: 'RE-2026-0001', datum: '2026-12-03' }]);
    expect(m.freitexte.join(' ')).toContain(
      'Storno zu Rechnung RE-2026-0001: Falscher Empfänger & Betrag',
    );
    expect(m.zahlung).toEqual([]);
    expect(xml).not.toMatch(/>-\d/);
    const original = {
      modus: 'brutto' as const,
      posten: q.storno!.posten.map((p) => ({ ...p, anzahlMilli: -p.anzahlMilli })),
    };
    const b = rechnungBerechnen(original);
    expect(m.summen.bruttoCent).toBe(b.summe);
    expect(m.positionen.every((p) => p.mengeMilli > 0 && p.nettoCent > 0)).toBe(true);
  });

  it('Empfänger ohne PLZ wird ohne PLZ geschrieben', () => {
    const { m, xml } = lesen('ohnePlz');
    expect(xml.match(/<ram:PostcodeCode>/g)).toHaveLength(1);
    expect(m.kaeufer.anschrift.plz).toBeNull();
    expect(m.kaeufer.anschrift.zeile1).toBe('Musterstraße 5');
    expect(m.kaeufer.anschrift.zeile2).toBe('Hinterhaus');
  });

  it('maskiert Sonderzeichen und entfernt Steuerzeichen', () => {
    const { m, xml } = lesen('sonderzeichen');
    expect(m.kaeufer.name).toBe('Müller & "Töchter" <GbR>');
    expect(m.positionen[0]!.text).toBe('Äpfel "Elstar" <10 kg> & Co.');
    expect(xml).not.toContain('\u0001');
  });

  it('Verkäuferdaten: IBAN ohne Leerzeichen, Kontakt, E-Mail', () => {
    const { m, xml } = lesen('netto');
    expect(m.zahlung[0]).toMatchObject({
      mittelCode: '58',
      iban: 'DE02120300000000202051',
      bic: 'BYLADEM1001',
    });
    expect(xml).toContain('<ram:URIID schemeID="EM">rechnung@beispiel.example</ram:URIID>');
    expect(m.zahlungsbedingungen).toBe('Zahlbar ohne Abzug bis 17.12.2026.');
  });
});
