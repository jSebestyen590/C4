import type {
  RechnungsMail,
  RechnungsMailEingang,
  RechnungsMailVersand,
} from './rechnungsmailTypen';

/** In-memory Rechnungs-Mail for tests: `eingang` is the inbox, `verschoben` the UIDs moved to `Verarbeitet`. */
export function createFakeRechnungsMail(eingerichtet = true) {
  const zustand = {
    eingerichtet,
    eingang: [] as RechnungsMailEingang[],
    verschoben: [] as number[],
    /** Mails lying in the folder "Fehlerhaft". */
    fehlerhaft: 0,
    /** Unreadable mails that could not be moved. */
    uebersprungen: 0,
    /** Makes the next `abrufen` fail. */
    fehler: null as string | null,
    /** Makes `verschieben` fail. */
    verschiebenFehler: false,
    /** Mails "sent" by `senden`. */
    gesendet: [] as (RechnungsMailVersand & { messageId: string })[],
    /** Makes `senden` fail with this text. */
    sendenFehler: null as string | null,
    adresse: 'rechnungen@example.org',
  };
  const mail: RechnungsMail = {
    async eingerichtet() {
      return zustand.eingerichtet;
    },
    async abrufen(max) {
      if (zustand.fehler) throw new Error(zustand.fehler);
      return {
        mails: [...zustand.eingang].sort((a, b) => a.uid - b.uid).slice(0, max),
        uebersprungen: zustand.uebersprungen,
        fehlerhaft: zustand.fehlerhaft,
        ordnerFehlerhaft: 'Fehlerhaft',
      };
    },
    async absenderAdresse() {
      return zustand.eingerichtet ? zustand.adresse : null;
    },
    async senden(mail) {
      if (zustand.sendenFehler) throw new Error(zustand.sendenFehler);
      const messageId = `<fake-${zustand.gesendet.length + 1}@example.org>`;
      zustand.gesendet.push({ ...mail, messageId });
      return { messageId };
    },
    async verschieben(uids) {
      if (zustand.verschiebenFehler) throw new Error('IMAP down');
      zustand.verschoben.push(...uids);
      zustand.eingang = zustand.eingang.filter((m) => !uids.includes(m.uid));
    },
  };
  return { mail, zustand };
}
