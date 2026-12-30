import { randomUUID } from 'node:crypto';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer';
import { z } from 'zod';
import { imapFehlerText, ordnerHinweis, smtpFehlerText } from './partymailFehler';
import { rechnungsmailParsen } from './rechnungsmailParsen';
import { createSecretLeser } from './secrets';
import type { RechnungsMail, RechnungsMailEingang } from './rechnungsmailTypen';

export type { RechnungsMail } from './rechnungsmailTypen';

// Rechnungs-Mail over IMAP with the credentials from Secrets Manager, section `rechnungsmail` (see docs/finanzen.md).

const konfigSchema = z.object({
  adresse: z.string().min(3),
  benutzer: z.string().min(1),
  passwort: z.string().min(1),
  imapHost: z.string().min(1),
  imapPort: z.number().int().default(993),
  imapTls: z.boolean().default(true),
  ordnerEingang: z.string().default('INBOX'),
  ordnerVerarbeitet: z.string().default('Verarbeitet'),
  ordnerFehlerhaft: z.string().default('Fehlerhaft'),
  absenderName: z.string().default(''),
  smtpHost: z.string().min(1).optional(),
  smtpPort: z.number().int().default(465),
  smtpSecure: z.boolean().default(true),
  ordnerGesendet: z.string().default('Sent'),
});
export type RechnungsMailKonfig = z.output<typeof konfigSchema>;

/** Messages above this size are skipped without downloading them. */
const MAIL_MAX_BYTES = 30 * 1024 * 1024;
/** A hanging download above this size is blamed on the mail, below it on the connection. */
const MAIL_GROSS_BYTES = 1024 * 1024;
/** Time for the second connection that moves unreadable mails after a timeout. */
const NACHLAUF_FRIST_MS = 5_000;

class Zeitueberschreitung extends Error {}

/** Reads (and caches for 5 minutes) the `rechnungsmail` section of the secret; undefined when unset, empty or unusable. */
export const createRechnungsmailKonfigLeser = (secretArn: string | undefined, region: string) =>
  createSecretLeser<RechnungsMailKonfig>(
    secretArn,
    region,
    konfigSchema,
    'Rechnungs-Mail',
    'rechnungsmail',
  );

function imapClient(k: RechnungsMailKonfig): ImapFlow {
  return new ImapFlow({
    host: k.imapHost,
    port: k.imapPort,
    secure: k.imapTls,
    auth: { user: k.benutzer, pass: k.passwort },
    logger: false,
    connectionTimeout: 5000,
    greetingTimeout: 4000,
    socketTimeout: 8000,
  });
}

/** Rejects (and closes the client) after `ms`. */
async function mitFrist<T>(client: ImapFlow, ms: number, aufgabe: () => Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      aufgabe(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          // Reject first: closing makes the pending command fail, too.
          reject(new Zeitueberschreitung('Zeitüberschreitung beim Abruf der Rechnungs-Mail.'));
          client.close();
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function verbinden(client: ImapFlow): Promise<void> {
  try {
    await client.connect();
  } catch (err) {
    throw new Error(imapFehlerText(err), { cause: err });
  }
}

async function eingangSperren(client: ImapFlow, ordner: string) {
  return client.getMailboxLock(ordner).catch(async (err: unknown) => {
    let hinweis = '';
    if (imapFehlerText(err, ordner).startsWith('Ordner')) {
      const liste = await client.list().catch(() => []);
      hinweis = ordnerHinweis(liste.map((o) => o.path));
    }
    throw new Error(imapFehlerText(err, ordner) + hinweis, { cause: err });
  });
}

/** The path of the folder `name` (top level or below INBOX), or the separator to create it with. */
async function ordnerSuchen(client: ImapFlow, name: string) {
  const liste = await client.list();
  const trenner = liste.find((o) => o.path.toUpperCase() === 'INBOX')?.delimiter ?? '.';
  const vorhanden = liste.find((o) => o.path === name || o.path === `INBOX${trenner}${name}`);
  return { pfad: vorhanden?.path, trenner };
}

/** Number of messages in the folder `name`; 0 when it does not exist or cannot be read. */
async function ordnerAnzahl(client: ImapFlow, name: string): Promise<number> {
  try {
    const { pfad } = await ordnerSuchen(client, name);
    if (!pfad) return 0;
    const status = await client.status(pfad, { messages: true });
    return (status && status.messages) || 0;
  } catch (err) {
    console.error(`Rechnungs-Mail: folder ${name} could not be counted`, err);
    return 0;
  }
}

/** Moves unreadable mails out of the (locked) inbox. Best effort: returns how many were moved. */
async function fehlerhaftVerschieben(
  client: ImapFlow,
  name: string,
  uids: number[],
): Promise<number> {
  if (uids.length === 0) return 0;
  try {
    const ziel = await zielOrdner(client, name);
    // imapflow reports a failed MOVE as `false`.
    if ((await client.messageMove(uids.join(','), ziel, { uid: true })) !== false)
      return uids.length;
    console.error(`Rechnungs-Mail: UIDs ${uids.join(',')} could not be moved to ${ziel}`);
  } catch (err) {
    console.error(`Rechnungs-Mail: UIDs ${uids.join(',')} could not be moved to ${name}`, err);
  }
  return 0;
}

/**
 * The path of the target folder: an existing one, else a new one (top level, or below INBOX for servers whose
 * namespace requires that).
 */
async function zielOrdner(client: ImapFlow, name: string): Promise<string> {
  const { pfad: vorhanden, trenner } = await ordnerSuchen(client, name);
  if (vorhanden) return vorhanden;
  for (const pfad of [name, `INBOX${trenner}${name}`]) {
    try {
      await client.mailboxCreate(pfad);
      return pfad;
    } catch (err) {
      console.error(`Rechnungs-Mail: folder ${pfad} could not be created`, err);
    }
  }
  throw new Error(`Ordner „${name}“ konnte im Postfach nicht angelegt werden.`);
}

export function createRechnungsMail(opts: { secretArn?: string; region: string }): RechnungsMail {
  const konfigLesen = createRechnungsmailKonfigLeser(opts.secretArn, opts.region);
  const konfig = async () => {
    const k = await konfigLesen();
    if (!k) throw new Error('Die Rechnungs-Mail ist nicht eingerichtet.');
    return k;
  };
  return {
    async eingerichtet() {
      return (await konfigLesen()) !== undefined;
    },

    async abrufen(max, fristMs) {
      const k = await konfig();
      const client = imapClient(k);
      const mails: RechnungsMailEingang[] = [];
      /** Too large or not parsable: go to `ordnerFehlerhaft`. */
      const unlesbar: number[] = [];
      /** The mail being downloaded right now. */
      let laufend: { uid: number; groesse: number | undefined } | null = null;
      let abgebrochen = false;
      let fehlerhaft = 0;
      const ergebnis = (verschoben: number) => ({
        mails: [...mails],
        uebersprungen: unlesbar.length - verschoben,
        fehlerhaft: fehlerhaft + verschoben,
        ordnerFehlerhaft: k.ordnerFehlerhaft,
      });
      try {
        return await mitFrist(client, fristMs, async () => {
          await verbinden(client);
          try {
            const lock = await eingangSperren(client, k.ordnerEingang);
            try {
              // Counted up front, so that the number is known when a download hangs later.
              fehlerhaft = await ordnerAnzahl(client, k.ordnerFehlerhaft);
              const gefunden = (await client.search({ all: true }, { uid: true })) || [];
              for (const uid of gefunden.sort((a, b) => a - b)) {
                if (abgebrochen || mails.length >= max) break;
                // An unreadable message must not block the others. Connection errors still abort the run.
                const kopf = await client.fetchOne(String(uid), { size: true }, { uid: true });
                const groesse = kopf ? kopf.size : undefined;
                if (groesse !== undefined && groesse > MAIL_MAX_BYTES) {
                  console.error(`Rechnungs-Mail: UID ${uid} is too large, ${groesse} bytes`);
                  unlesbar.push(uid);
                  continue;
                }
                laufend = { uid, groesse };
                const nachricht = await client.fetchOne(
                  String(uid),
                  { source: true },
                  { uid: true },
                );
                if (nachricht && nachricht.source) {
                  try {
                    mails.push(await rechnungsmailParsen(nachricht.source, uid));
                  } catch (err) {
                    console.error(`Rechnungs-Mail: UID ${uid} could not be parsed`, err);
                    unlesbar.push(uid);
                  }
                }
                laufend = null;
              }
              return ergebnis(await fehlerhaftVerschieben(client, k.ordnerFehlerhaft, unlesbar));
            } finally {
              lock.release();
            }
          } finally {
            await client.logout().catch(() => client.close());
          }
        });
      } catch (err) {
        if (!(err instanceof Zeitueberschreitung)) throw err;
        abgebrochen = true;
        // Progress counts: the mail that was too slow is the first one of the next run.
        if (mails.length > 0) return ergebnis(0);
        // Nothing loaded. A large mail that hangs as the first one is itself the problem; a small one hangs
        // because of the connection and stays where it is.
        const haengt = laufend as { uid: number; groesse: number | undefined } | null;
        const zuGross =
          unlesbar.length === 0 && haengt !== null && (haengt.groesse ?? 0) > MAIL_GROSS_BYTES;
        const weg = zuGross ? [haengt.uid] : [...unlesbar];
        if (weg.length === 0) throw err;
        console.error(`Rechnungs-Mail: timeout, moving UIDs ${weg.join(',')} away`);
        const zweiter = imapClient(k);
        const verschoben = await mitFrist(zweiter, NACHLAUF_FRIST_MS, async () => {
          await verbinden(zweiter);
          try {
            const lock = await eingangSperren(zweiter, k.ordnerEingang);
            try {
              return await fehlerhaftVerschieben(zweiter, k.ordnerFehlerhaft, weg);
            } finally {
              lock.release();
            }
          } finally {
            await zweiter.logout().catch(() => zweiter.close());
          }
        }).catch((fehler: unknown) => {
          console.error('Rechnungs-Mail: moving after the timeout failed', fehler);
          return 0;
        });
        // Without progress, or when a small mail hung (connection trouble), it stays an error.
        const verbindungsProblem = haengt !== null && (haengt.groesse ?? 0) <= MAIL_GROSS_BYTES;
        if (verschoben === 0 || verbindungsProblem) throw err;
        return {
          mails: [],
          uebersprungen: 0,
          fehlerhaft: fehlerhaft + verschoben,
          ordnerFehlerhaft: k.ordnerFehlerhaft,
        };
      }
    },

    async absenderAdresse() {
      return (await konfigLesen())?.adresse ?? null;
    },

    async senden(mail) {
      const k = await konfig();
      const domain = k.adresse.split('@')[1] ?? 'localhost';
      const messageId = `<${randomUUID()}@${domain}>`;
      const komponist = new MailComposer({
        from: { name: k.absenderName || mail.absenderNameStandard, address: k.adresse },
        to: mail.an,
        ...(mail.cc.length > 0 && { cc: mail.cc }),
        ...(mail.replyTo && { replyTo: mail.replyTo }),
        subject: mail.betreff,
        text: mail.text,
        messageId,
        headers: {
          'X-C4-Rechnungsversand': mail.rechnungId,
        },
        attachments: [
          {
            filename: mail.anhang.name,
            content: mail.anhang.inhalt,
            contentType: 'application/pdf',
          },
        ],
      });
      const raw = await komponist.compile().build();
      const transport = nodemailer.createTransport({
        host: k.smtpHost ?? k.imapHost,
        port: k.smtpPort,
        secure: k.smtpSecure,
        auth: { user: k.benutzer, pass: k.passwort },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 12000,
      });
      await transport
        .sendMail({ envelope: { from: k.adresse, to: [...mail.an, ...mail.cc] }, raw })
        .catch((err: unknown) => {
          throw new Error(smtpFehlerText(err), { cause: err });
        });
      // Best effort: the mail is sent, a missing copy in "Sent" must not turn it into an error.
      const client = imapClient(k);
      await mitFrist(client, 5_000, async () => {
        await verbinden(client);
        try {
          const ziel = await zielOrdner(client, k.ordnerGesendet);
          await client.append(ziel, raw, ['\\Seen']);
        } finally {
          await client.logout().catch(() => client.close());
        }
      }).catch((err: unknown) => {
        console.error('Rechnungs-Mail: copy into the sent folder failed', err);
      });
      return { messageId };
    },

    async verschieben(uids) {
      if (uids.length === 0) return;
      const k = await konfig();
      const client = imapClient(k);
      return mitFrist(client, 8_000, async () => {
        await verbinden(client);
        try {
          const ziel = await zielOrdner(client, k.ordnerVerarbeitet);
          const lock = await eingangSperren(client, k.ordnerEingang);
          try {
            // imapflow reports a failed MOVE as `false`.
            if (!(await client.messageMove(uids.join(','), ziel, { uid: true })))
              throw new Error(`Mails konnten nicht nach „${ziel}“ verschoben werden.`);
          } finally {
            lock.release();
          }
        } finally {
          await client.logout().catch(() => client.close());
        }
      });
    },
  };
}
