// Types of the Rechnungs-Mail (see docs/finanzen.md, "Posteingang"), apart from the IMAP implementation so that
// the job and the routes do not depend on it.

/** An attachment as parsed from a mail. */
export interface RechnungsMailAnhang {
  /** File name, `Anhang` when the mail has none. */
  name: string;
  /** Content type as sent (lowercase), may be `application/octet-stream`. */
  typ: string;
  inhalt: Buffer;
  /** `attachment` | `inline` | null. */
  disposition: string | null;
}

/** A mail fetched from the inbox with its raw bytes (archived as `.eml`). */
export interface RechnungsMailEingang {
  uid: number;
  roh: Buffer;
  messageId: string;
  vonAdresse: string | null;
  vonName: string | null;
  betreff: string | null;
  text: string;
  zeitpunkt: Date;
  anhaenge: RechnungsMailAnhang[];
}

export interface RechnungsMailAbruf {
  mails: RechnungsMailEingang[];
  /** Messages that were too large or could not be parsed; they stay in the inbox. */
  uebersprungen: number;
}

export interface RechnungsMail {
  /** False when the secret section `rechnungsmail` is missing or unusable. */
  eingerichtet(): Promise<boolean>;
  /**
   * The oldest mails of the inbox (at most `max`, the folder is emptied by `verschieben`), stops fetching after
   * `fristMs`. Throws a German error text on connection problems.
   */
  abrufen(max: number, fristMs: number): Promise<RechnungsMailAbruf>;
  /** Moves processed mails (by UID) into the folder `ordnerVerarbeitet`, which is created when missing. */
  verschieben(uids: number[]): Promise<void>;
}
