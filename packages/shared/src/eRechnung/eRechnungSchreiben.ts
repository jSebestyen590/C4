import { rechnungBerechnen } from '../rechnungen';
import type { RechnungDetailDto } from '../rechnungen';

/**
 * The immutable snapshot of a stellte Rechnung that goes into the e-invoice. Everything that changes after
 * Stellen (payment, file, Stornorechnung, booking, Zustand) is deliberately not part of it, so the XML is
 * the same bytes whenever it is written.
 */
export type ERechnungQuelle = Pick<
  RechnungDetailDto,
  | 'nummer'
  | 'istStorno'
  | 'rechnungsdatum'
  | 'leistungVon'
  | 'leistungBis'
  | 'faelligAm'
  | 'empfaengerName'
  | 'empfaengerStrasse'
  | 'empfaengerPlz'
  | 'empfaengerOrt'
  | 'empfaengerLand'
  | 'empfaengerUstId'
  | 'empfaengerKaeuferreferenz'
  | 'verein'
  | 'modus'
  | 'betreff'
  | 'einleitung'
  | 'hinweis'
  | 'posten'
  | 'stornoBegruendung'
> & { stornoVon: { nummer: string; rechnungsdatum: string } | null };

/** Removes characters XML 1.0 cannot carry, normalises line breaks, escapes the markup characters. */
function xmlEscape(text: string): string {
  return (
    text
      .replace(/\r\n?/g, '\n')
      // eslint-disable-next-line no-control-regex -- stripping the control characters is the point
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  );
}

/** Integer in 1/`stellen` units as a plain decimal ("12.50"), no float arithmetic. */
function dezimal(wert: number, stellen: 2 | 3 | 4): string {
  const faktor = 10 ** stellen;
  const betrag = Math.abs(Math.round(wert));
  const ganz = Math.floor(betrag / faktor);
  const rest = String(betrag % faktor).padStart(stellen, '0');
  return `${wert < 0 && betrag !== 0 ? '-' : ''}${ganz}.${rest}`;
}

/** Quantity from thousandths: whole numbers without decimals, otherwise up to 3 places without trailing zeros. */
function menge(milli: number): string {
  const [ganz, rest] = dezimal(milli, 3).split('.') as [string, string];
  const nachkomma = rest.replace(/0+$/, '');
  return nachkomma === '' ? ganz : `${ganz}.${nachkomma}`;
}

/** BT-151 / BT-118: standard rated (S); a rate of 0 % is category Z (BR-S-05). */
const kategorie = (satz: number): 'S' | 'Z' => (satz === 0 ? 'Z' : 'S');
const datum = (iso: string): string => iso.slice(0, 10).replace(/-/g, '');
const datumDe = (iso: string): string =>
  `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const t = (tag: string, inhalt: string, attr = ''): string =>
  `<${tag}${attr}>${xmlEscape(inhalt)}</${tag}>`;
const datumElement = (iso: string, qdt = false): string =>
  `<${qdt ? 'qdt' : 'udt'}:DateTimeString format="102">${datum(iso)}</${qdt ? 'qdt' : 'udt'}:DateTimeString>`;
const leer = (s: string | null | undefined): s is null | undefined | '' => !s || s.trim() === '';
const zeilen = (s: string | null | undefined): string[] =>
  (s ?? '')
    .split(/\r\n?|\n/)
    .map((z) => z.trim())
    .filter((z) => z !== '');

/** Address lines BT-35/36/162 (seller) or BT-50/51/163 (buyer), at most three. */
function anschrift(
  plz: string | null,
  strasse: string | null,
  ort: string | null,
  land: string,
): string {
  const [z1, z2, ...rest] = zeilen(strasse);
  const z3 = rest.length > 0 ? rest.join(', ') : undefined;
  const teile = [
    leer(plz) ? '' : t('ram:PostcodeCode', plz.trim()),
    z1 ? t('ram:LineOne', z1) : '',
    z2 ? t('ram:LineTwo', z2) : '',
    z3 ? t('ram:LineThree', z3) : '',
    leer(ort) ? '' : t('ram:CityName', ort.trim()),
    leer(land) ? '' : t('ram:CountryID', land.trim().toUpperCase()),
  ];
  return `<ram:PostalTradeAddress>${teile.join('')}</ram:PostalTradeAddress>`;
}

interface Zeile {
  name: string;
  beschreibung: string | null;
  mengeMilli: number;
  einheitCode: string;
  satz: number;
  nettoCent: number;
}

/**
 * Unit price BT-146 so that quantity x price / basis quantity is exactly the line net BT-131. The price is
 * net / quantity when that has at most 4 decimals; otherwise BT-149 (basis quantity) = quantity and
 * BT-146 = line net.
 */
function preisElement(z: Zeile): string {
  // price in 1/10000 EUR = net(ct) * 10^5 / quantity(milli)
  const zaehler = z.nettoCent * 100000;
  const exakt = z.mengeMilli !== 0 && zaehler % z.mengeMilli === 0;
  const preis = exakt ? dezimal(zaehler / z.mengeMilli, 4) : dezimal(z.nettoCent * 100, 4);
  const basis = exakt
    ? ''
    : `<ram:BasisQuantity unitCode="${xmlEscape(z.einheitCode)}">${menge(z.mengeMilli)}</ram:BasisQuantity>`;
  return `<ram:NetPriceProductTradePrice><ram:ChargeAmount>${preis}</ram:ChargeAmount>${basis}</ram:NetPriceProductTradePrice>`;
}

/**
 * Writes the CII XML (ZUGFeRD 2.x / Factur-X, profile EN 16931) of a Rechnung or Stornorechnung.
 * Deterministic: the same input gives the same bytes (fixed element order of the CII schema sequence, no
 * timestamps). Missing mandatory data is left out, not thrown: the validator shows it.
 *
 * A Stornorechnung is a credit note (381) with the same positive amounts as the original: its stored
 * quantities are negative, they are negated here.
 */
export function eRechnungSchreiben(r: ERechnungQuelle): string {
  const v = r.verein;
  const vorzeichen = r.istStorno ? -1 : 1;
  const posten = r.posten.map((p) => ({
    art: p.art,
    anzahlMilli: vorzeichen * p.anzahlMilli,
    einzelpreisCent: p.einzelpreisCent,
    steuersatz: p.steuersatz,
    pfandCent: p.pfandCent,
  }));
  const b = rechnungBerechnen({ modus: r.modus, posten });

  // BG-25: one line per item, a deposit as its own line right after it.
  const positionen: Zeile[] = [];
  r.posten.forEach((p, i) => {
    positionen.push({
      name: p.text,
      beschreibung: p.art === 'ware' && !leer(p.einheit) ? p.einheit : null,
      mengeMilli: posten[i]!.anzahlMilli,
      // Quantity = number of Gebinde; the Gebinde designation is free text, so it is C62 ("piece") and the
      // designation goes to BT-154. XCS (UN/ECE "case") would need a mapping of the Gebinde.
      einheitCode: p.art === 'ware' ? 'C62' : p.einheitCode,
      satz: p.steuersatz,
      nettoCent: b.nettoCent[i]!,
    });
    const pfand = b.pfandNettoCent[i];
    if (pfand != null)
      positionen.push({
        name: `Pfand ${p.text}`,
        beschreibung: null,
        mengeMilli: posten[i]!.anzahlMilli,
        einheitCode: 'C62',
        satz: p.steuersatz,
        nettoCent: pfand,
      });
  });

  const zeilenXml = positionen.map((z, k) => {
    const produkt = `<ram:SpecifiedTradeProduct>${t('ram:Name', z.name)}${z.beschreibung ? t('ram:Description', z.beschreibung) : ''}</ram:SpecifiedTradeProduct>`;
    return (
      `<ram:IncludedSupplyChainTradeLineItem>` +
      `<ram:AssociatedDocumentLineDocument><ram:LineID>${k + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>` +
      produkt +
      `<ram:SpecifiedLineTradeAgreement>${preisElement(z)}</ram:SpecifiedLineTradeAgreement>` +
      `<ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${xmlEscape(z.einheitCode)}">${menge(z.mengeMilli)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>` +
      `<ram:SpecifiedLineTradeSettlement>` +
      `<ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${kategorie(z.satz)}</ram:CategoryCode><ram:RateApplicablePercent>${dezimal(z.satz, 2)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>` +
      `<ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${dezimal(z.nettoCent, 2)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>` +
      `</ram:SpecifiedLineTradeSettlement>` +
      `</ram:IncludedSupplyChainTradeLineItem>`
    );
  });

  // BT-22 notes
  const notizen: string[] = [];
  if (r.istStorno && r.stornoVon)
    notizen.push(
      `Storno zu Rechnung ${r.stornoVon.nummer}${leer(r.stornoBegruendung) ? '' : `: ${r.stornoBegruendung!.trim()}`}`,
    );
  for (const n of [r.einleitung, r.hinweis]) if (!leer(n)) notizen.push(n.trim());

  // BG-4 seller
  const verkaeufer =
    `<ram:SellerTradeParty>` +
    (leer(v.vereinsname) ? '' : t('ram:Name', v.vereinsname)) + // BT-27
    // BT-30: the register entry identifies the club (with the VAT id it satisfies BR-CO-26).
    (leer(v.register)
      ? ''
      : `<ram:SpecifiedLegalOrganization>${t('ram:ID', v.register)}</ram:SpecifiedLegalOrganization>`) +
    (leer(v.kontaktName) && leer(v.kontaktTelefon) && leer(v.kontaktEmail)
      ? ''
      : `<ram:DefinedTradeContact>` + // BG-6
        (leer(v.kontaktName) ? '' : t('ram:PersonName', v.kontaktName)) + // BT-41
        (leer(v.kontaktTelefon)
          ? ''
          : `<ram:TelephoneUniversalCommunication>${t('ram:CompleteNumber', v.kontaktTelefon)}</ram:TelephoneUniversalCommunication>`) + // BT-42
        (leer(v.kontaktEmail)
          ? ''
          : `<ram:EmailURIUniversalCommunication>${t('ram:URIID', v.kontaktEmail)}</ram:EmailURIUniversalCommunication>`) + // BT-43
        `</ram:DefinedTradeContact>`) +
    anschrift(v.plz, v.strasse, v.ort, v.land) + // BG-5: BT-38, BT-35/36/162, BT-37, BT-40
    (leer(v.rechnungEmail)
      ? ''
      : `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${xmlEscape(v.rechnungEmail.trim())}</ram:URIID></ram:URIUniversalCommunication>`) + // BT-34
    (leer(v.ustId)
      ? ''
      : `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${xmlEscape(v.ustId.replace(/\s+/g, ''))}</ram:ID></ram:SpecifiedTaxRegistration>`) + // BT-31
    (leer(v.steuernummer)
      ? ''
      : `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${xmlEscape(v.steuernummer.trim())}</ram:ID></ram:SpecifiedTaxRegistration>`) + // BT-32
    `</ram:SellerTradeParty>`;

  // BG-7 buyer
  const kaeufer =
    `<ram:BuyerTradeParty>` +
    (leer(r.empfaengerName) ? '' : t('ram:Name', r.empfaengerName)) + // BT-44
    anschrift(r.empfaengerPlz, r.empfaengerStrasse, r.empfaengerOrt, r.empfaengerLand || 'DE') + // BG-8
    (leer(r.empfaengerUstId)
      ? ''
      : `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${xmlEscape(r.empfaengerUstId.replace(/\s+/g, ''))}</ram:ID></ram:SpecifiedTaxRegistration>`) + // BT-48
    `</ram:BuyerTradeParty>`;

  // BG-16 payment: none on a Stornorechnung (nothing is requested; BR-CO-25 is met by BT-20).
  const iban = (v.iban ?? '').replace(/\s+/g, '');
  const zahlung =
    r.istStorno || leer(iban)
      ? ''
      : `<ram:SpecifiedTradeSettlementPaymentMeans>` +
        `<ram:TypeCode>58</ram:TypeCode>` + // BT-81 SEPA credit transfer
        `<ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${xmlEscape(iban)}</ram:IBANID>` + // BT-84
        (leer(v.vereinsname) ? '' : t('ram:AccountName', v.vereinsname)) + // BT-85
        `</ram:PayeePartyCreditorFinancialAccount>` +
        (leer(v.bic)
          ? ''
          : `<ram:PayeeSpecifiedCreditorFinancialInstitution>${t('ram:BICID', v.bic.replace(/\s+/g, ''))}</ram:PayeeSpecifiedCreditorFinancialInstitution>`) + // BT-86
        `</ram:SpecifiedTradeSettlementPaymentMeans>`;

  // BG-23 tax breakdown, in the order of `jeSteuersatz`
  const steuern = b.jeSteuersatz
    .map(
      (g) =>
        `<ram:ApplicableTradeTax><ram:CalculatedAmount>${dezimal(g.steuer, 2)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>${dezimal(g.netto, 2)}</ram:BasisAmount><ram:CategoryCode>${kategorie(g.satz)}</ram:CategoryCode><ram:RateApplicablePercent>${dezimal(g.satz, 2)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`,
    )
    .join('');

  const netto = b.jeSteuersatz.reduce((s, g) => s + g.netto, 0);
  const steuer = b.jeSteuersatz.reduce((s, g) => s + g.steuer, 0);
  const brutto = netto + steuer;

  const zeitraum =
    r.leistungBis && r.leistungBis !== r.leistungVon
      ? `<ram:BillingSpecifiedPeriod><ram:StartDateTime>${datumElement(r.leistungVon)}</ram:StartDateTime><ram:EndDateTime>${datumElement(r.leistungBis)}</ram:EndDateTime></ram:BillingSpecifiedPeriod>` // BG-14
      : '';
  const zahlungsbedingung = r.istStorno
    ? `<ram:SpecifiedTradePaymentTerms>${t('ram:Description', 'Gutschrift, es ist keine Zahlung fällig.')}</ram:SpecifiedTradePaymentTerms>`
    : `<ram:SpecifiedTradePaymentTerms>${t('ram:Description', `Zahlbar ohne Abzug bis ${datumDe(r.faelligAm)}.`)}<ram:DueDateDateTime>${datumElement(r.faelligAm)}</ram:DueDateDateTime></ram:SpecifiedTradePaymentTerms>`; // BT-20, BT-9

  const bezug =
    r.istStorno && r.stornoVon
      ? `<ram:InvoiceReferencedDocument>${t('ram:IssuerAssignedID', r.stornoVon.nummer)}<ram:FormattedIssueDateTime>${datumElement(r.stornoVon.rechnungsdatum, true)}</ram:FormattedIssueDateTime></ram:InvoiceReferencedDocument>` // BT-25, BT-26
      : '';

  const teile = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">`,
    `<rsm:ExchangedDocumentContext><ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter></rsm:ExchangedDocumentContext>`, // BT-24
    `<rsm:ExchangedDocument>` +
      t('ram:ID', r.nummer) + // BT-1
      `<ram:TypeCode>${r.istStorno ? 381 : 380}</ram:TypeCode>` + // BT-3
      `<ram:IssueDateTime>${datumElement(r.rechnungsdatum)}</ram:IssueDateTime>` + // BT-2
      notizen.map((n) => `<ram:IncludedNote>${t('ram:Content', n)}</ram:IncludedNote>`).join('') +
      `</rsm:ExchangedDocument>`,
    `<rsm:SupplyChainTradeTransaction>`,
    ...zeilenXml,
    `<ram:ApplicableHeaderTradeAgreement>` +
      (leer(r.empfaengerKaeuferreferenz)
        ? ''
        : t('ram:BuyerReference', r.empfaengerKaeuferreferenz)) + // BT-10
      verkaeufer +
      kaeufer +
      `</ram:ApplicableHeaderTradeAgreement>`,
    `<ram:ApplicableHeaderTradeDelivery>` +
      // BT-72: the delivery date; with a period the end of it (completion of the service). The element must never
      // be empty (PEPPOL-EN16931-R008), BG-14 above only carries the period itself.
      `<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime>${datumElement(zeitraum === '' ? r.leistungVon : r.leistungBis!)}</ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent>` +
      `</ram:ApplicableHeaderTradeDelivery>`,
    `<ram:ApplicableHeaderTradeSettlement>` +
      `<ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>` + // BT-5
      zahlung +
      steuern +
      zeitraum +
      zahlungsbedingung +
      `<ram:SpecifiedTradeSettlementHeaderMonetarySummation>` +
      `<ram:LineTotalAmount>${dezimal(netto, 2)}</ram:LineTotalAmount>` + // BT-106
      `<ram:TaxBasisTotalAmount>${dezimal(netto, 2)}</ram:TaxBasisTotalAmount>` + // BT-109
      `<ram:TaxTotalAmount currencyID="EUR">${dezimal(steuer, 2)}</ram:TaxTotalAmount>` + // BT-110
      `<ram:GrandTotalAmount>${dezimal(brutto, 2)}</ram:GrandTotalAmount>` + // BT-112
      `<ram:DuePayableAmount>${dezimal(brutto, 2)}</ram:DuePayableAmount>` + // BT-115
      `</ram:SpecifiedTradeSettlementHeaderMonetarySummation>` +
      bezug +
      `</ram:ApplicableHeaderTradeSettlement>`,
    `</rsm:SupplyChainTradeTransaction>`,
    `</rsm:CrossIndustryInvoice>`,
  ];
  return `${teile.join('\n')}\n`;
}
