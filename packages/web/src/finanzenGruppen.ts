import type { Permission } from '@c4/shared';
import {
  IconAddressBook,
  IconArrowsExchange,
  IconBook2,
  IconBuildingStore,
  IconCash,
  IconCategory,
  IconChartBar,
  IconCoins,
  IconCreditCard,
  IconFileExport,
  IconFileInvoice,
  IconFileText,
  IconGlassFull,
  IconInbox,
  IconListDetails,
  IconLock,
  IconNotebook,
  IconPackage,
  IconPencilPlus,
  IconPercentage,
  IconReceiptRefund,
  IconReportMoney,
  IconShieldCheck,
  type Icon,
} from '@tabler/icons-react';

export interface FinanzEintrag {
  titel: string;
  to: string;
  icon: Icon;
  /** Short text of the tile on the Finanzen entry page. */
  text: string;
  /** Any of these rights; without it `finanzen:lesen`. */
  recht?: readonly Permission[];
  /** Further paths (with their sub pages) that belong to this entry. */
  auch?: readonly string[];
}

export interface FinanzGruppe {
  label: string;
  /** Page a click on the group name leads to; without it the name only opens and closes the group. */
  ziel?: string;
  eintraege: readonly FinanzEintrag[];
}

/** The Finanzen pages in groups, used by the tiles on `/finanzen` and by the desktop sub menu. */
export const FINANZ_GRUPPEN: readonly FinanzGruppe[] = [
  {
    label: 'Täglich',
    eintraege: [
      {
        titel: 'Buchen',
        to: '/finanzen/buchen',
        icon: IconPencilPlus,
        text: 'Umbuchung oder freie Buchung anlegen.',
        recht: ['finanzen:buchen'],
      },
      {
        titel: 'Journal',
        to: '/finanzen/journal',
        icon: IconBook2,
        text: 'Alle Buchungen, lückenlos nummeriert.',
      },
      {
        titel: 'Belege',
        to: '/finanzen/belege',
        icon: IconFileInvoice,
        text: 'Rechnungen und Bons erfassen, buchen und ablegen.',
      },
      {
        titel: 'Posteingang',
        to: '/finanzen/belege?reiter=posteingang',
        icon: IconInbox,
        text: 'Rechnungen, die per Mail gekommen sind.',
        auch: ['/finanzen/posteingang'],
      },
      {
        titel: 'SumUp',
        to: '/finanzen/sumup',
        icon: IconCreditCard,
        text: 'Kartenzahlungen prüfen, je Tag oder Event buchen, Auszahlungen.',
      },
      {
        titel: 'Offene Auslagen',
        to: '/finanzen/auslagen',
        icon: IconReceiptRefund,
        text: 'Was Mitglieder vorgestreckt haben, und die Sammelerstattung.',
      },
      {
        titel: 'Lager-Beleg-Abgleich',
        to: '/finanzen/lager-abgleich',
        icon: IconArrowsExchange,
        text: 'Gekaufte Waren mit dem Lager vergleichen.',
      },
    ],
  },
  {
    label: 'Bargeld und Kassen',
    ziel: '/finanzen/kassen',
    eintraege: [
      {
        titel: 'Bargeld',
        to: '/finanzen/bargeld',
        icon: IconCoins,
        text: 'Safe mit Fächern, Bestand je Münze und Schein, Umbuchen und Wechseln.',
      },
      {
        titel: 'Kassen',
        to: '/finanzen/kassen',
        icon: IconCash,
        text: 'Barkassen: Grundbestand, Dienst-Zählungen der Events und Abrechnung.',
      },
      {
        titel: 'Zählungen',
        to: '/finanzen/bargeld/zaehlungen',
        icon: IconReportMoney,
        text: 'Protokoll aller Zählungen mit Soll, Ist und Differenz.',
      },
    ],
  },
  {
    label: 'Buch und Kontingente',
    ziel: '/finanzen/buch',
    eintraege: [
      {
        titel: 'Buchseiten',
        to: '/finanzen/buch',
        icon: IconNotebook,
        text: 'Strichlisten aller Mitglieder: Seiten, Abrechnung und Tarife.',
      },
      {
        titel: 'Kontingente',
        to: '/finanzen/kontingente',
        icon: IconGlassFull,
        text: 'Getränke-Kontingente der Events: offene, per Rechnung und Rechnungsentwürfe.',
      },
    ],
  },
  {
    label: 'Rechnungen',
    ziel: '/finanzen/rechnungen',
    eintraege: [
      {
        titel: 'Rechnungen',
        to: '/finanzen/rechnungen',
        icon: IconFileText,
        text: 'Rechnungen an Mitglieder und Externe schreiben.',
      },
      {
        titel: 'Rechnungsempfänger',
        to: '/finanzen/rechnungsempfaenger',
        icon: IconAddressBook,
        text: 'Externe, an die du Rechnungen schreibst.',
      },
    ],
  },
  {
    label: 'Abschluss',
    eintraege: [
      {
        titel: 'Festschreibung',
        to: '/finanzen/festschreibung',
        icon: IconLock,
        text: 'Monate abschließen: danach ist darin nichts mehr buchbar.',
      },
      {
        titel: 'Kette prüfen',
        to: '/finanzen/kette',
        icon: IconShieldCheck,
        text: 'Prüft, ob das Journal unverändert ist.',
        recht: ['finanzen:pruefen'],
      },
      {
        titel: 'Datenexport',
        to: '/finanzen/datenexport',
        icon: IconFileExport,
        text: 'Buchführung als ZIP für das Finanzamt.',
        recht: ['finanzen:pruefen', 'finanzen:verwalten'],
      },
    ],
  },
  {
    label: 'Auswertungen',
    eintraege: [
      {
        titel: 'Auswertungen',
        to: '/finanzen/auswertungen',
        icon: IconChartBar,
        text: 'Events, Umsatzsteuer, G+V, EÜR und Einkauf.',
      },
    ],
  },
  {
    label: 'Stammdaten',
    eintraege: [
      {
        titel: 'Kontenplan',
        to: '/finanzen/konten',
        icon: IconListDetails,
        text: 'Alle Konten mit ihrem aktuellen Saldo.',
      },
      {
        titel: 'Steuersätze',
        to: '/finanzen/steuersaetze',
        icon: IconPercentage,
        text: 'Steuersätze für Belege und Rechnungen.',
      },
      {
        titel: 'Rechnungssteller',
        to: '/finanzen/rechnungssteller',
        icon: IconBuildingStore,
        text: 'Von wem die Belege stammen.',
      },
      {
        titel: 'Artikel',
        to: '/finanzen/artikel',
        icon: IconPackage,
        text: 'Artikel, die auf Belegen vorkommen.',
      },
      {
        titel: 'Warengruppen und Kategorien',
        to: '/finanzen/warengruppen-kategorien',
        icon: IconCategory,
        text: 'Waren den Kategorien zuordnen.',
      },
    ],
  },
];

/** The groups with the entries the user may open; empty groups are dropped. */
export const sichtbareGruppen = (can: (recht: Permission) => boolean): FinanzGruppe[] =>
  FINANZ_GRUPPEN.map((g) => ({
    ...g,
    eintraege: g.eintraege.filter((e) => (e.recht ?? ['finanzen:lesen' as const]).some(can)),
  })).filter((g) => g.eintraege.length > 0);
