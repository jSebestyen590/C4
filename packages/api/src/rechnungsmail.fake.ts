import type { RechnungsMail, RechnungsMailEingang } from './rechnungsmailTypen';

/** In-memory Rechnungs-Mail for tests: `eingang` is the inbox, `verschoben` the UIDs moved to `Verarbeitet`. */
export function createFakeRechnungsMail(eingerichtet = true) {
  const zustand = {
    eingerichtet,
    eingang: [] as RechnungsMailEingang[],
    verschoben: [] as number[],
    /** Makes the next `abrufen` fail. */
    fehler: null as string | null,
    /** Makes `verschieben` fail. */
    verschiebenFehler: false,
  };
  const mail: RechnungsMail = {
    async eingerichtet() {
      return zustand.eingerichtet;
    },
    async abrufen(max) {
      if (zustand.fehler) throw new Error(zustand.fehler);
      return {
        mails: [...zustand.eingang].sort((a, b) => a.uid - b.uid).slice(0, max),
        uebersprungen: 0,
      };
    },
    async verschieben(uids) {
      if (zustand.verschiebenFehler) throw new Error('IMAP down');
      zustand.verschoben.push(...uids);
      zustand.eingang = zustand.eingang.filter((m) => !uids.includes(m.uid));
    },
  };
  return { mail, zustand };
}
