/**
 * German short texts for the most common rule IDs of the EN 16931 Schematron (CEN rule set). The stored findings keep
 * the English original text; the UI shows this text first and the original below it.
 */
export const ERECHNUNG_REGEL_TEXTE: Record<string, string> = {
  'BR-01': 'Die Rechnung enthält keine Spezifikationskennung (Profil).',
  'BR-02': 'Die Rechnung hat keine Rechnungsnummer.',
  'BR-03': 'Die Rechnung hat kein Rechnungsdatum.',
  'BR-04': 'Die Rechnung hat keinen Rechnungstyp-Code (z. B. 380 für Rechnung).',
  'BR-05': 'Die Rechnung hat keine Währung.',
  'BR-06': 'Der Name des Verkäufers fehlt.',
  'BR-07': 'Der Name des Käufers fehlt.',
  'BR-08': 'Die Anschrift des Verkäufers fehlt.',
  'BR-09': 'In der Anschrift des Verkäufers fehlt das Land.',
  'BR-10': 'Die Anschrift des Käufers fehlt.',
  'BR-11': 'In der Anschrift des Käufers fehlt das Land.',
  'BR-12': 'Die Summe der Positionsbeträge fehlt.',
  'BR-13': 'Der Gesamtbetrag ohne Umsatzsteuer fehlt.',
  'BR-14': 'Der Gesamtbetrag mit Umsatzsteuer fehlt.',
  'BR-15': 'Der fällige Zahlbetrag fehlt.',
  'BR-16': 'Die Rechnung hat keine Position.',
  'BR-24': 'Bei einer Position fehlt der Nettobetrag.',
  'BR-25': 'Bei einer Position fehlt die Bezeichnung.',
  'BR-26': 'Bei einer Position fehlt der Netto-Einzelpreis.',
  'BR-27': 'Ein Netto-Einzelpreis ist negativ.',
  'BR-CO-03':
    'Steuerzeitpunkt (Datum) und Steuerzeitpunkt-Code dürfen nicht gleichzeitig angegeben sein.',
  'BR-CO-04': 'Bei einer Position fehlt die Umsatzsteuer-Kategorie.',
  'BR-CO-09':
    'Eine Umsatzsteuer-ID hat kein Länderpräfix (z. B. „DE“ bei einer deutschen USt-IdNr.).',
  'BR-CO-10': 'Die Summe der Positionsbeträge stimmt nicht mit den einzelnen Positionen überein.',
  'BR-CO-11':
    'Die Summe der Nachlässe auf Rechnungsebene stimmt nicht mit den einzelnen Nachlässen überein.',
  'BR-CO-12':
    'Die Summe der Zuschläge auf Rechnungsebene stimmt nicht mit den einzelnen Zuschlägen überein.',
  'BR-CO-13':
    'Der Gesamtbetrag ohne Umsatzsteuer stimmt nicht mit der Summe der Positionen abzüglich Nachlässen und zuzüglich Zuschlägen überein.',
  'BR-CO-14':
    'Der Umsatzsteuer-Gesamtbetrag stimmt nicht mit der Summe der Steuerbeträge je Steuerkategorie überein.',
  'BR-CO-15':
    'Der Gesamtbetrag mit Umsatzsteuer ist nicht Gesamtbetrag ohne Umsatzsteuer plus Umsatzsteuer.',
  'BR-CO-16':
    'Der Zahlbetrag stimmt nicht: Gesamtbetrag mit Umsatzsteuer minus bereits gezahlt plus Rundung.',
  'BR-CO-17':
    'Der Steuerbetrag einer Steuerkategorie ist nicht Bemessungsgrundlage mal Steuersatz (auf zwei Nachkommastellen gerundet).',
  'BR-CO-18': 'Die Rechnung enthält keine Aufschlüsselung der Umsatzsteuer.',
  'BR-CO-25':
    'Bei einem positiven Zahlbetrag fehlt das Fälligkeitsdatum oder eine Zahlungsbedingung.',
  'BR-CO-26':
    'Der Verkäufer ist nicht eindeutig identifizierbar: Es fehlt eine Verkäufer-Kennung, eine Registernummer oder eine Umsatzsteuer-ID.',
  'BR-S-01':
    'Bei Positionen mit Regelsteuersatz fehlt in der Steueraufschlüsselung die passende Gruppe „Standardsatz“.',
  'BR-S-02':
    'Bei Positionen mit Regelsteuersatz fehlt die Umsatzsteuer-ID des Verkäufers (oder Steuernummer bzw. Vertreter).',
  'BR-S-05': 'Bei einer Position mit Regelsteuersatz ist der Steuersatz nicht größer als 0.',
  'BR-S-08':
    'Die Bemessungsgrundlage einer Steuerkategorie „Regelsteuersatz“ stimmt nicht mit der Summe der zugehörigen Positionen überein.',
  'BR-S-09': 'Der Steuerbetrag bei Regelsteuersatz ist nicht Bemessungsgrundlage mal Steuersatz.',
  'BR-Z-08':
    'Die Bemessungsgrundlage der Steuerkategorie „Nullsatz“ stimmt nicht mit der Summe der zugehörigen Positionen überein.',
  'BR-E-08':
    'Die Bemessungsgrundlage der Steuerkategorie „steuerbefreit“ stimmt nicht mit der Summe der zugehörigen Positionen überein.',
  'BR-E-10': 'Bei der Steuerkategorie „steuerbefreit“ fehlt der Befreiungsgrund (Text oder Code).',
  'BR-AE-10':
    'Bei der Steuerkategorie „Reverse Charge“ fehlt der Befreiungsgrund (Text oder Code).',
};

/** German short text of a Schematron rule ID; `null` for unknown rules. */
export function regelText(code?: string): string | null {
  if (!code) return null;
  return ERECHNUNG_REGEL_TEXTE[code] ?? null;
}
