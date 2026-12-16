import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type {
  ERechnung,
  ERechnungBezug,
  ERechnungLesenErgebnis,
  ERechnungNachlass,
  ERechnungPartei,
  ERechnungPosition,
  ERechnungProfil,
  ERechnungSteuer,
  ERechnungZahlung,
} from './eRechnungTypen';

// Reads CII (ZUGFeRD, Factur-X, XRechnung-CII) and UBL (Invoice, CreditNote) into the small `ERechnung`
// model. Numbers stay strings in the parser and are converted digit by digit, so there is no float error.

type Knoten = unknown;

const LISTEN = new Set([
  'IncludedSupplyChainTradeLineItem',
  'ApplicableTradeTax',
  'SpecifiedTradeAllowanceCharge',
  'SpecifiedTradeSettlementPaymentMeans',
  'SpecifiedTaxRegistration',
  'IncludedNote',
  'InvoiceLine',
  'CreditNoteLine',
  'TaxSubtotal',
  'TaxTotal',
  'AllowanceCharge',
  'PaymentMeans',
  'PartyTaxScheme',
  'Note',
  'InvoiceReferencedDocument',
  'BillingReference',
]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => LISTEN.has(name),
});

const istObjekt = (k: Knoten): k is Record<string, Knoten> =>
  typeof k === 'object' && k !== null && !Array.isArray(k);

/** Child by path (`'A.B.C'`); arrays on the way take their first entry. */
const kind = (k: Knoten, pfad: string): Knoten => {
  let aktuell: Knoten = k;
  for (const teil of pfad.split('.')) {
    if (Array.isArray(aktuell)) aktuell = aktuell[0];
    if (!istObjekt(aktuell)) return undefined;
    aktuell = aktuell[teil];
  }
  return aktuell;
};

const liste = (k: Knoten, pfad: string): Knoten[] => {
  const teile = pfad.split('.');
  const letzter = teile.pop()!;
  let eltern = teile.length ? kind(k, teile.join('.')) : k;
  if (Array.isArray(eltern)) eltern = eltern[0];
  const wert = istObjekt(eltern) ? eltern[letzter] : undefined;
  if (wert === undefined || wert === null || wert === '') return [];
  return Array.isArray(wert) ? wert : [wert];
};

/** Text of a node: plain string or the `#text` of a node with attributes. */
const txt = (k: Knoten): string | null => {
  if (Array.isArray(k)) return txt(k[0]);
  if (typeof k === 'string') return k.trim() === '' ? null : k.trim();
  if (typeof k === 'number') return String(k);
  if (istObjekt(k)) return txt(k['#text']);
  return null;
};

const attr = (k: Knoten, name: string): string | null => {
  if (Array.isArray(k)) return attr(k[0], name);
  return istObjekt(k) && typeof k[`@_${name}`] === 'string' ? (k[`@_${name}`] as string) : null;
};

/**
 * Decimal string -> integer with `stellen` decimals, rounded half away from zero by the next digit. No
 * float arithmetic. Null for anything that is not a plain decimal.
 */
export function dezimalSkaliert(wert: string | null, stellen: number): number | null {
  if (wert === null) return null;
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(wert.trim());
  if (!m || (m[2] === '' && (m[3] ?? '') === '')) return null;
  const vorzeichen = m[1] === '-' ? -1 : 1;
  const ganz = m[2] || '0';
  const nach = (m[3] ?? '').padEnd(stellen + 1, '0');
  let n = Number(ganz + nach.slice(0, stellen));
  if (Number(nach[stellen]) >= 5) n += 1;
  return n === 0 ? 0 : vorzeichen * n;
}

const centVon = (k: Knoten): number | null => dezimalSkaliert(txt(k), 2);
const milliVon = (k: Knoten): number | null => dezimalSkaliert(txt(k), 3);
const basispunkteVon = (k: Knoten): number | null => dezimalSkaliert(txt(k), 2);

/** `20261201` (CII format 102) or `2026-12-01` -> `2026-12-01`. */
const datumVon = (k: Knoten): string | null => {
  const t = txt(k);
  if (!t) return null;
  if (/^\d{8}$/.test(t)) return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(t);
  return m ? m[1]! : null;
};

/** Normalises the guideline id (BT-24) to a profile. */
export function eRechnungProfilErkennen(id: string | null): ERechnungProfil {
  const t = (id ?? '').toLowerCase();
  if (t.includes('xrechnung')) return 'XRECHNUNG';
  if (t.includes('minimum')) return 'MINIMUM';
  if (t.includes('basicwl')) return 'BASIC-WL';
  if (t.includes('extended')) return 'EXTENDED';
  if (/factur-x\.eu:1p0:basic/.test(t) || /zugferd:2\.\d:basic$/.test(t) || t.endsWith(':basic'))
    return 'BASIC';
  if (t.startsWith('urn:cen.eu:en16931:2017') || t.includes('peppol') || t.includes('en16931'))
    return 'EN16931';
  return 'UNBEKANNT';
}

const leerePartei = (): ERechnungPartei => ({
  name: null,
  ustIdNr: null,
  steuernummer: null,
  anschrift: { zeile1: null, zeile2: null, plz: null, ort: null, land: null },
  kontaktName: null,
  telefon: null,
  email: null,
});

const nachlassArt = (indikator: string | null): 'nachlass' | 'zuschlag' =>
  indikator?.toLowerCase() === 'true' ? 'zuschlag' : 'nachlass';

// ----- CII

function ciiPartei(p: Knoten): ERechnungPartei {
  const partei = leerePartei();
  partei.name =
    txt(kind(p, 'Name')) ?? txt(kind(p, 'SpecifiedLegalOrganization.TradingBusinessName'));
  for (const r of liste(p, 'SpecifiedTaxRegistration')) {
    const id = txt(kind(r, 'ID'));
    const schema = attr(kind(r, 'ID'), 'schemeID');
    if (!id) continue;
    if (schema === 'VA') partei.ustIdNr = id;
    else if (schema === 'FC') partei.steuernummer = id;
  }
  partei.anschrift = {
    zeile1: txt(kind(p, 'PostalTradeAddress.LineOne')),
    zeile2: txt(kind(p, 'PostalTradeAddress.LineTwo')),
    plz: txt(kind(p, 'PostalTradeAddress.PostcodeCode')),
    ort: txt(kind(p, 'PostalTradeAddress.CityName')),
    land: txt(kind(p, 'PostalTradeAddress.CountryID')),
  };
  partei.kontaktName = txt(kind(p, 'DefinedTradeContact.PersonName'));
  partei.telefon = txt(
    kind(p, 'DefinedTradeContact.TelephoneUniversalCommunication.CompleteNumber'),
  );
  partei.email =
    txt(kind(p, 'DefinedTradeContact.EmailURIUniversalCommunication.URIID')) ??
    txt(kind(p, 'URIUniversalCommunication.URIID'));
  return partei;
}

function ciiLesen(wurzel: Knoten): ERechnung | string {
  const geschaeft = kind(wurzel, 'SupplyChainTradeTransaction');
  if (!geschaeft)
    return 'Die E-Rechnung enthält keine Geschäftsdaten (SupplyChainTradeTransaction).';
  const profilId = txt(
    kind(wurzel, 'ExchangedDocumentContext.GuidelineSpecifiedDocumentContextParameter.ID'),
  );
  const abrechnung = kind(geschaeft, 'ApplicableHeaderTradeSettlement');
  const summe = kind(abrechnung, 'SpecifiedTradeSettlementHeaderMonetarySummation');

  const positionen: ERechnungPosition[] = liste(geschaeft, 'IncludedSupplyChainTradeLineItem').map(
    (z) => {
      const steuer = kind(z, 'SpecifiedLineTradeSettlement.ApplicableTradeTax');
      const mengeKnoten = kind(z, 'SpecifiedLineTradeDelivery.BilledQuantity');
      return {
        nummer: txt(kind(z, 'AssociatedDocumentLineDocument.LineID')),
        text: txt(kind(z, 'SpecifiedTradeProduct.Name')) ?? '',
        beschreibung: txt(kind(z, 'SpecifiedTradeProduct.Description')),
        artikelnummer: txt(kind(z, 'SpecifiedTradeProduct.SellerAssignedID')),
        gtin: txt(kind(z, 'SpecifiedTradeProduct.GlobalID')),
        mengeMilli: milliVon(mengeKnoten) ?? 0,
        einheit: attr(mengeKnoten, 'unitCode'),
        nettopreisCent:
          centVon(kind(z, 'SpecifiedLineTradeAgreement.NetPriceProductTradePrice.ChargeAmount')) ??
          0,
        bruttopreisCent: centVon(
          kind(z, 'SpecifiedLineTradeAgreement.GrossPriceProductTradePrice.ChargeAmount'),
        ),
        preisrabattCent: centVon(
          kind(
            z,
            'SpecifiedLineTradeAgreement.GrossPriceProductTradePrice.AppliedTradeAllowanceCharge.ActualAmount',
          ),
        ),
        nachlaesse: liste(z, 'SpecifiedLineTradeSettlement.SpecifiedTradeAllowanceCharge').map(
          (n) => ({
            art: nachlassArt(txt(kind(n, 'ChargeIndicator.Indicator'))),
            betragCent: centVon(kind(n, 'ActualAmount')) ?? 0,
            grund: txt(kind(n, 'Reason')),
          }),
        ),
        nettoCent:
          centVon(
            kind(
              z,
              'SpecifiedLineTradeSettlement.SpecifiedTradeSettlementLineMonetarySummation.LineTotalAmount',
            ),
          ) ?? 0,
        steuerKategorie: txt(kind(steuer, 'CategoryCode')),
        steuersatz: basispunkteVon(kind(steuer, 'RateApplicablePercent')) ?? 0,
      };
    },
  );

  const nachlaesse: ERechnungNachlass[] = liste(abrechnung, 'SpecifiedTradeAllowanceCharge').map(
    (n) => ({
      art: nachlassArt(txt(kind(n, 'ChargeIndicator.Indicator'))),
      betragCent: centVon(kind(n, 'ActualAmount')) ?? 0,
      grund: txt(kind(n, 'Reason')),
      steuerKategorie: txt(kind(n, 'CategoryTradeTax.CategoryCode')),
      steuersatz: basispunkteVon(kind(n, 'CategoryTradeTax.RateApplicablePercent')) ?? 0,
    }),
  );

  const steuern: ERechnungSteuer[] = liste(abrechnung, 'ApplicableTradeTax').map((s) => ({
    kategorie: txt(kind(s, 'CategoryCode')),
    steuersatz: basispunkteVon(kind(s, 'RateApplicablePercent')) ?? 0,
    grundlageCent: centVon(kind(s, 'BasisAmount')) ?? 0,
    steuerCent: centVon(kind(s, 'CalculatedAmount')) ?? 0,
    befreiungsgrund: txt(kind(s, 'ExemptionReason')),
  }));

  const zahlung: ERechnungZahlung[] = liste(abrechnung, 'SpecifiedTradeSettlementPaymentMeans').map(
    (m) => ({
      mittelCode: txt(kind(m, 'TypeCode')),
      iban: txt(kind(m, 'PayeePartyCreditorFinancialAccount.IBANID')),
      bic: txt(kind(m, 'PayeeSpecifiedCreditorFinancialInstitution.BICID')),
      kontoinhaber: txt(kind(m, 'PayeePartyCreditorFinancialAccount.AccountName')),
      verwendungszweck: txt(kind(abrechnung, 'PaymentReference')),
    }),
  );

  return {
    syntax: 'cii',
    profil: eRechnungProfilErkennen(profilId),
    profilId,
    nummer: txt(kind(wurzel, 'ExchangedDocument.ID')),
    datum: datumVon(kind(wurzel, 'ExchangedDocument.IssueDateTime.DateTimeString')),
    typ: txt(kind(wurzel, 'ExchangedDocument.TypeCode')),
    waehrung: txt(kind(abrechnung, 'InvoiceCurrencyCode')),
    leistungsdatum: datumVon(
      kind(
        geschaeft,
        'ApplicableHeaderTradeDelivery.ActualDeliverySupplyChainEvent.OccurrenceDateTime.DateTimeString',
      ),
    ),
    leistungVon: datumVon(kind(abrechnung, 'BillingSpecifiedPeriod.StartDateTime.DateTimeString')),
    leistungBis: datumVon(kind(abrechnung, 'BillingSpecifiedPeriod.EndDateTime.DateTimeString')),
    faelligkeit: datumVon(
      kind(abrechnung, 'SpecifiedTradePaymentTerms.DueDateDateTime.DateTimeString'),
    ),
    zahlungsbedingungen: txt(kind(abrechnung, 'SpecifiedTradePaymentTerms.Description')),
    kaeuferReferenz: txt(kind(geschaeft, 'ApplicableHeaderTradeAgreement.BuyerReference')),
    bestellnummer: txt(
      kind(
        geschaeft,
        'ApplicableHeaderTradeAgreement.BuyerOrderReferencedDocument.IssuerAssignedID',
      ),
    ),
    bezuege: liste(abrechnung, 'InvoiceReferencedDocument').flatMap((b): ERechnungBezug[] => {
      const nummer = txt(kind(b, 'IssuerAssignedID'));
      return nummer
        ? [{ nummer, datum: datumVon(kind(b, 'FormattedIssueDateTime.DateTimeString')) }]
        : [];
    }),
    verkaeufer: ciiPartei(kind(geschaeft, 'ApplicableHeaderTradeAgreement.SellerTradeParty')),
    kaeufer: ciiPartei(kind(geschaeft, 'ApplicableHeaderTradeAgreement.BuyerTradeParty')),
    zahlung,
    positionen,
    nachlaesse,
    steuern,
    summen: {
      positionenNettoCent: centVon(kind(summe, 'LineTotalAmount')),
      nachlaesseCent: centVon(kind(summe, 'AllowanceTotalAmount')),
      zuschlaegeCent: centVon(kind(summe, 'ChargeTotalAmount')),
      nettoCent: centVon(kind(summe, 'TaxBasisTotalAmount')),
      steuerCent: centVon(kind(summe, 'TaxTotalAmount')),
      bruttoCent: centVon(kind(summe, 'GrandTotalAmount')),
      anzahlungCent: centVon(kind(summe, 'TotalPrepaidAmount')),
      rundungCent: centVon(kind(summe, 'RoundingAmount')),
      zahlbetragCent: centVon(kind(summe, 'DuePayableAmount')),
    },
    freitexte: liste(wurzel, 'ExchangedDocument.IncludedNote')
      .map((n) => txt(kind(n, 'Content')))
      .filter((t): t is string => t !== null),
  };
}

// ----- UBL

function ublPartei(p: Knoten): ERechnungPartei {
  const partei = leerePartei();
  partei.name = txt(kind(p, 'PartyLegalEntity.RegistrationName')) ?? txt(kind(p, 'PartyName.Name'));
  for (const s of liste(p, 'PartyTaxScheme')) {
    const id = txt(kind(s, 'CompanyID'));
    if (!id) continue;
    if (txt(kind(s, 'TaxScheme.ID'))?.toUpperCase() === 'VAT') partei.ustIdNr = id;
    else partei.steuernummer = id;
  }
  partei.anschrift = {
    zeile1: txt(kind(p, 'PostalAddress.StreetName')),
    zeile2: txt(kind(p, 'PostalAddress.AdditionalStreetName')),
    plz: txt(kind(p, 'PostalAddress.PostalZone')),
    ort: txt(kind(p, 'PostalAddress.CityName')),
    land: txt(kind(p, 'PostalAddress.Country.IdentificationCode')),
  };
  partei.kontaktName = txt(kind(p, 'Contact.Name'));
  partei.telefon = txt(kind(p, 'Contact.Telephone'));
  partei.email = txt(kind(p, 'Contact.ElectronicMail')) ?? txt(kind(p, 'EndpointID'));
  return partei;
}

function ublLesen(wurzel: Knoten, gutschrift: boolean): ERechnung {
  const profilId = txt(kind(wurzel, 'CustomizationID'));
  const zeilenName = gutschrift ? 'CreditNoteLine' : 'InvoiceLine';
  const mengeName = gutschrift ? 'CreditedQuantity' : 'InvoicedQuantity';
  const summe = kind(wurzel, 'LegalMonetaryTotal');
  const steuerSumme = kind(wurzel, 'TaxTotal');

  const positionen: ERechnungPosition[] = liste(wurzel, zeilenName).map((z) => {
    const menge = kind(z, mengeName);
    const steuer = kind(z, 'Item.ClassifiedTaxCategory');
    return {
      nummer: txt(kind(z, 'ID')),
      text: txt(kind(z, 'Item.Name')) ?? '',
      beschreibung: txt(kind(z, 'Item.Description')),
      artikelnummer: txt(kind(z, 'Item.SellersItemIdentification.ID')),
      gtin: txt(kind(z, 'Item.StandardItemIdentification.ID')),
      mengeMilli: milliVon(menge) ?? 0,
      einheit: attr(menge, 'unitCode'),
      nettopreisCent: centVon(kind(z, 'Price.PriceAmount')) ?? 0,
      bruttopreisCent: centVon(kind(z, 'Price.AllowanceCharge.BaseAmount')),
      preisrabattCent: centVon(kind(z, 'Price.AllowanceCharge.Amount')),
      nachlaesse: liste(z, 'AllowanceCharge').map((n) => ({
        art: nachlassArt(txt(kind(n, 'ChargeIndicator'))),
        betragCent: centVon(kind(n, 'Amount')) ?? 0,
        grund: txt(kind(n, 'AllowanceChargeReason')),
      })),
      nettoCent: centVon(kind(z, 'LineExtensionAmount')) ?? 0,
      steuerKategorie: txt(kind(steuer, 'ID')),
      steuersatz: basispunkteVon(kind(steuer, 'Percent')) ?? 0,
    };
  });

  const nachlaesse: ERechnungNachlass[] = liste(wurzel, 'AllowanceCharge').map((n) => ({
    art: nachlassArt(txt(kind(n, 'ChargeIndicator'))),
    betragCent: centVon(kind(n, 'Amount')) ?? 0,
    grund: txt(kind(n, 'AllowanceChargeReason')),
    steuerKategorie: txt(kind(n, 'TaxCategory.ID')),
    steuersatz: basispunkteVon(kind(n, 'TaxCategory.Percent')) ?? 0,
  }));

  const steuern: ERechnungSteuer[] = liste(steuerSumme, 'TaxSubtotal').map((s) => ({
    kategorie: txt(kind(s, 'TaxCategory.ID')),
    steuersatz: basispunkteVon(kind(s, 'TaxCategory.Percent')) ?? 0,
    grundlageCent: centVon(kind(s, 'TaxableAmount')) ?? 0,
    steuerCent: centVon(kind(s, 'TaxAmount')) ?? 0,
    befreiungsgrund: txt(kind(s, 'TaxCategory.TaxExemptionReason')),
  }));

  const zahlung: ERechnungZahlung[] = liste(wurzel, 'PaymentMeans').map((m) => ({
    mittelCode: txt(kind(m, 'PaymentMeansCode')),
    iban: txt(kind(m, 'PayeeFinancialAccount.ID')),
    bic: txt(kind(m, 'PayeeFinancialAccount.FinancialInstitutionBranch.ID')),
    kontoinhaber: txt(kind(m, 'PayeeFinancialAccount.Name')),
    verwendungszweck: txt(kind(m, 'PaymentID')),
  }));

  return {
    syntax: 'ubl',
    profil: eRechnungProfilErkennen(profilId),
    profilId,
    nummer: txt(kind(wurzel, 'ID')),
    datum: datumVon(kind(wurzel, 'IssueDate')),
    typ:
      txt(kind(wurzel, gutschrift ? 'CreditNoteTypeCode' : 'InvoiceTypeCode')) ??
      (gutschrift ? '381' : null),
    waehrung: txt(kind(wurzel, 'DocumentCurrencyCode')),
    leistungsdatum: datumVon(kind(wurzel, 'Delivery.ActualDeliveryDate')),
    leistungVon: datumVon(kind(wurzel, 'InvoicePeriod.StartDate')),
    leistungBis: datumVon(kind(wurzel, 'InvoicePeriod.EndDate')),
    faelligkeit:
      datumVon(kind(wurzel, 'DueDate')) ?? datumVon(kind(wurzel, 'PaymentMeans.PaymentDueDate')),
    zahlungsbedingungen: txt(kind(wurzel, 'PaymentTerms.Note')),
    kaeuferReferenz: txt(kind(wurzel, 'BuyerReference')),
    bestellnummer: txt(kind(wurzel, 'OrderReference.ID')),
    bezuege: liste(wurzel, 'BillingReference').flatMap((b): ERechnungBezug[] => {
      const nummer = txt(kind(b, 'InvoiceDocumentReference.ID'));
      return nummer
        ? [{ nummer, datum: datumVon(kind(b, 'InvoiceDocumentReference.IssueDate')) }]
        : [];
    }),
    verkaeufer: ublPartei(kind(wurzel, 'AccountingSupplierParty.Party')),
    kaeufer: ublPartei(kind(wurzel, 'AccountingCustomerParty.Party')),
    zahlung,
    positionen,
    nachlaesse,
    steuern,
    summen: {
      positionenNettoCent: centVon(kind(summe, 'LineExtensionAmount')),
      nachlaesseCent: centVon(kind(summe, 'AllowanceTotalAmount')),
      zuschlaegeCent: centVon(kind(summe, 'ChargeTotalAmount')),
      nettoCent: centVon(kind(summe, 'TaxExclusiveAmount')),
      steuerCent: centVon(kind(steuerSumme, 'TaxAmount')),
      bruttoCent: centVon(kind(summe, 'TaxInclusiveAmount')),
      anzahlungCent: centVon(kind(summe, 'PrepaidAmount')),
      rundungCent: centVon(kind(summe, 'PayableRoundingAmount')),
      zahlbetragCent: centVon(kind(summe, 'PayableAmount')),
    },
    freitexte: liste(wurzel, 'Note')
      .map((n) => txt(n))
      .filter((t): t is string => t !== null),
  };
}

/** Reads an e-invoice XML (CII or UBL). German error texts, nothing throws. */
export function eRechnungLesen(xml: string): ERechnungLesenErgebnis {
  const KEINE = 'Die Datei ist keine E-Rechnung (weder CII noch UBL).';
  if (XMLValidator.validate(xml) !== true)
    return { ok: false, fehler: 'Die Datei ist kein gültiges XML.' };
  let baum: Record<string, Knoten>;
  try {
    baum = parser.parse(xml) as Record<string, Knoten>;
  } catch {
    return { ok: false, fehler: 'Die Datei ist kein gültiges XML.' };
  }
  const name = Object.keys(baum).find((k) => !k.startsWith('?') && k !== '#text');
  if (!name) return { ok: false, fehler: KEINE };
  const wurzel = baum[name];
  let modell: ERechnung | string;
  if (name === 'CrossIndustryInvoice') modell = ciiLesen(wurzel);
  else if (name === 'Invoice' || name === 'CreditNote')
    modell = ublLesen(wurzel, name === 'CreditNote');
  else return { ok: false, fehler: KEINE };
  if (typeof modell === 'string') return { ok: false, fehler: modell };
  return { ok: true, modell, profil: modell.profil, syntax: modell.syntax };
}
