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
  /** True for the mails this app sent itself (header `X-C4-Rechnungsversand`); the job does not file them. */
  eigenerVersand?: boolean;
}

export interface RechnungsMailAbruf {
  mails: RechnungsMailEingang[];
  /** Unreadable messages that could not be moved away; they stay in the inbox. */
  uebersprungen: number;
  /** Messages currently in the folder for unreadable mails. */
  fehlerhaft: number;
  /** Name of that folder. */
  ordnerFehlerhaft: string;
}

/** One outgoing invoice mail. */
export interface RechnungsMailVersand {
  rechnungId: string;
  an: string[];
  cc: string[];
  betreff: string;
  text: string;
  anhang: { name: string; inhalt: Buffer };
  /** Name in `From` when the secret has no `absenderName`. */
  absenderNameStandard: string;
  replyTo?: string;
}

export interface RechnungsMail {
  /** False when the secret section `rechnungsmail` is missing or unusable. */
  eingerichtet(): Promise<boolean>;
  /**
   * The oldest mails of the inbox (at most `max`, the folder is emptied by `verschieben`), stops fetching after
   * `fristMs` (returning what is loaded). Mails that cannot be read are moved into `ordnerFehlerhaft`. Throws a
   * German error text on connection problems.
   */
  abrufen(max: number, fristMs: number): Promise<RechnungsMailAbruf>;
  /** Moves processed mails (by UID) into the folder `ordnerVerarbeitet`, which is created when missing. */
  verschieben(uids: number[]): Promise<void>;
  /** The mailbox address, or null when not set up. */
  absenderAdresse(): Promise<string | null>;
  /**
   * Sends the mail via SMTP (From = mailbox address) and files a copy into `ordnerGesendet` (best effort, within
   * `fristMs`; a failure there is only logged). Throws a German error text when SMTP fails.
   */
  senden(mail: RechnungsMailVersand): Promise<{ messageId: string }>;
}
