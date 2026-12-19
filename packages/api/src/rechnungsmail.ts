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
  absenderName: z.string().default(''),
  smtpHost: z.string().min(1).optional(),
  smtpPort: z.number().int().default(465),
  smtpSecure: z.boolean().default(true),
  ordnerGesendet: z.string().default('Sent'),
});
export type RechnungsMailKonfig = z.output<typeof konfigSchema>;

/** Messages above this size are skipped without downloading them. */
const MAIL_MAX_BYTES = 30 * 1024 * 1024;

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
          client.close();
          reject(new Error('Zeitüberschreitung beim Abruf der Rechnungs-Mail.'));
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

/**
 * The path of the target folder: an existing one, else a new one (top level, or below INBOX for servers whose
 * namespace requires that).
 */
async function zielOrdner(client: ImapFlow, name: string): Promise<string> {
  const liste = await client.list();
  const trenner = liste.find((o) => o.path.toUpperCase() === 'INBOX')?.delimiter ?? '.';
  const vorhanden = liste.find((o) => o.path === name || o.path === `INBOX${trenner}${name}`);
  if (vorhanden) return vorhanden.path;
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
      return mitFrist(client, fristMs, async () => {
        await verbinden(client);
        try {
          const lock = await eingangSperren(client, k.ordnerEingang);
          try {
            const gefunden = (await client.search({ all: true }, { uid: true })) || [];
            const mails: RechnungsMailEingang[] = [];
            let uebersprungen = 0;
            for (const uid of gefunden.sort((a, b) => a - b)) {
              if (mails.length >= max) break;
              // A message that is too large or cannot be parsed is skipped and stays in the inbox; it must not
              // block the others. Connection errors still abort the run.
              const kopf = await client.fetchOne(String(uid), { size: true }, { uid: true });
              if (kopf && kopf.size !== undefined && kopf.size > MAIL_MAX_BYTES) {
                console.error(`Rechnungs-Mail: UID ${uid} skipped, ${kopf.size} bytes`);
                uebersprungen++;
                continue;
              }
              const nachricht = await client.fetchOne(String(uid), { source: true }, { uid: true });
              if (!nachricht || !nachricht.source) continue;
              try {
                mails.push(await rechnungsmailParsen(nachricht.source, uid));
              } catch (err) {
                console.error(`Rechnungs-Mail: UID ${uid} could not be parsed, skipped`, err);
                uebersprungen++;
              }
            }
            return { mails, uebersprungen };
          } finally {
            lock.release();
          }
        } finally {
          await client.logout().catch(() => client.close());
        }
      });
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
          ...(mail.umgeleitetAn && { 'X-C4-Umgeleitet-An': mail.umgeleitetAn.join(', ') }),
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
            await client.messageMove(uids.join(','), ziel, { uid: true });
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
