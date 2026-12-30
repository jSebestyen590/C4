import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ImapFlow } from 'imapflow';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import type { APIRequestContext } from '@playwright/test';
import { zugangstoken, type Api } from './api';
import { grosshandelXml, zugferdPdf, type Kennung, type TestDatei } from './eRechnung';
import { minimalPdf } from './protokollArchiv';

/**
 * Testmails für den Posteingang (`/finanzen/posteingang`): Die Mails werden per IMAP APPEND direkt in die INBOX des
 * dev-Rechnungspostfachs gelegt (kein SMTP-Versand). Die Zugangsdaten stehen im Secret `c4-dev-secrets`, Abschnitt
 * `rechnungsmail`, und werden zur Laufzeit mit der AWS-CLI (`AWS_PROFILE=C4`) gelesen, nie geloggt und nie gespeichert.
 * Nur dev. Danach löst `posteingangAbrufen` den Abruf aus (der dev-Job läuft zusätzlich alle 5 Minuten).
 *
 * Der Abruf überspringt Dateien, deren SHA-256 schon als Entwurf oder Beleg existiert: Jede Datei muss je Lauf
 * eindeutig sein (Lauf-Kennung im PDF-Text bzw. in Rechnungssteller und Rechnungsnummer des XML).
 */

const execFileAsync = promisify(execFile);

interface PostfachZugang {
  benutzer: string;
  passwort: string;
  imapHost: string;
  imapPort: number;
  imapTls: boolean;
  ordnerEingang: string;
}

let zugangCache: Promise<PostfachZugang> | undefined;

function zugangLesen(): Promise<PostfachZugang> {
  zugangCache ??= (async () => {
    const { stdout } = await execFileAsync(
      'aws',
      [
        'secretsmanager',
        'get-secret-value',
        '--secret-id',
        'c4-dev-secrets',
        '--region',
        'eu-central-1',
        '--query',
        'SecretString',
        '--output',
        'text',
      ],
      { env: { ...process.env, AWS_PROFILE: 'C4' } },
    );
    const abschnitt = (JSON.parse(stdout) as { rechnungsmail?: Partial<PostfachZugang> })
      .rechnungsmail;
    if (!abschnitt?.benutzer || !abschnitt.passwort || !abschnitt.imapHost)
      throw new Error(
        'Abschnitt `rechnungsmail` im Secret c4-dev-secrets fehlt oder ist unvollständig',
      );
    return {
      benutzer: abschnitt.benutzer,
      passwort: abschnitt.passwort,
      imapHost: abschnitt.imapHost,
      imapPort: abschnitt.imapPort ?? 993,
      imapTls: abschnitt.imapTls ?? true,
      ordnerEingang: abschnitt.ordnerEingang ?? 'INBOX',
    };
  })();
  return zugangCache;
}

export interface RechnungsmailEingabe {
  betreff: string;
  text: string;
  anhaenge: TestDatei[];
}

/** Legt eine Mail mit Anhängen per IMAP APPEND in die INBOX des dev-Postfachs. */
export async function rechnungsmailEinlegen(mail: RechnungsmailEingabe): Promise<void> {
  const z = await zugangLesen();
  const roh = await new MailComposer({
    from: { name: 'E2E Lieferant', address: 'e2e-lieferant@example.org' },
    to: z.benutzer.includes('@') ? z.benutzer : 'rechnungen@example.org',
    subject: mail.betreff,
    text: mail.text,
    date: new Date(),
    attachments: mail.anhaenge.map((a) => ({
      filename: a.name,
      content: a.buffer,
      contentType: a.mimeType,
      contentDisposition: 'attachment' as const,
      encoding: 'base64',
    })),
  })
    .compile()
    .build();
  const client = new ImapFlow({
    host: z.imapHost,
    port: z.imapPort,
    secure: z.imapTls,
    auth: { user: z.benutzer, pass: z.passwort },
    logger: false,
  });
  await client.connect();
  try {
    await client.append(z.ordnerEingang, roh);
  } finally {
    await client.logout();
  }
}

/** Eintrag der Liste `GET /finanzen/posteingang` (nur die Felder, die die Specs brauchen). */
export interface PosteingangZeile {
  id: string;
  status: string;
  betreff: string | null;
  dateiName: string | null;
  hatDatei: boolean;
  anhangNr: number | null;
  anhaengeGesamt: number | null;
  doppelteNummer: unknown;
  beleg: { id: string; nummer: string } | null;
}

export type PosteingangAnsichtApi = 'offen' | 'uebernommen' | 'gebucht' | 'verworfen';

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Löst den Abruf aus und wartet, bis er durch ist: „läuft schon“ (409, z. B. vom 5-Minuten-Job) wird nach einer
 * Pause wiederholt. Andere Fehler (kein Postfach, 502) brechen ab. Der Abruf kann auch schon vom Job erledigt sein;
 * die Specs warten deshalb zusätzlich auf den Eintrag selbst (`eingangFinden`).
 */
export async function posteingangAbrufen(
  request: APIRequestContext,
  fristMs = 90_000,
): Promise<void> {
  const ende = Date.now() + fristMs;
  for (;;) {
    const antwort = await request.post('/api/finanzen/posteingang/abrufen', {
      headers: { authorization: `Bearer ${zugangstoken()}` },
    });
    if (antwort.ok()) return;
    const text = await antwort.text();
    if (antwort.status() !== 409 || !text.includes('läuft') || Date.now() > ende)
      throw new Error(`Abruf fehlgeschlagen: ${antwort.status()} ${text}`);
    await warte(5000);
  }
}

/**
 * Wartet, bis die Ansicht Einträge zum Betreff hat (`anzahl` Stück), und liefert sie nach Anhang-Nummer sortiert.
 * Stößt zwischendurch den Abruf erneut an, falls der erste zu früh kam.
 */
export async function eingangFinden(
  a: Api,
  request: APIRequestContext,
  betreff: string,
  opts: { ansicht?: PosteingangAnsichtApi; anzahl?: number; fristMs?: number } = {},
): Promise<PosteingangZeile[]> {
  const { ansicht = 'offen', anzahl = 1, fristMs = 120_000 } = opts;
  const ende = Date.now() + fristMs;
  let letzterAbruf = 0;
  for (;;) {
    const liste = await a.get<{ eintraege: PosteingangZeile[] }>('/api/finanzen/posteingang', {
      ansicht,
    });
    const treffer = liste.eintraege
      .filter((e) => e.betreff === betreff)
      .sort((x, y) => (x.anhangNr ?? 0) - (y.anhangNr ?? 0));
    if (treffer.length >= anzahl) return treffer;
    if (Date.now() > ende)
      throw new Error(`Eingang „${betreff}“ (${anzahl}×) nicht in „${ansicht}“ gefunden`);
    if (Date.now() - letzterAbruf > 15_000) {
      letzterAbruf = Date.now();
      await posteingangAbrufen(request).catch(() => undefined);
    }
    await warte(3000);
  }
}

/** Legt die Mail ein, löst den Abruf aus und wartet auf die Einträge. */
export async function mailEinlegenUndAbrufen(
  a: Api,
  request: APIRequestContext,
  mail: RechnungsmailEingabe,
  anzahl = 1,
): Promise<PosteingangZeile[]> {
  await rechnungsmailEinlegen(mail);
  await posteingangAbrufen(request);
  return eingangFinden(a, request, mail.betreff, { anzahl });
}

/** Einseitiges PDF; Text und Lauf-Kennung machen die Datei je Lauf eindeutig. */
export const einfachesPdf = (name: string, text: string, kennung: string): TestDatei => ({
  name,
  mimeType: 'application/pdf',
  buffer: minimalPdf(`${text} ${kennung}`, kennung),
});

/** Mail mit ZUGFeRD-PDF, derselben E-Rechnung als XML und einem weiteren PDF (zwei Einträge, XML nicht verwertet). */
export async function mailMitZugferdUndBeilage(
  betreff: string,
  k: Kennung,
  kennung: string,
): Promise<RechnungsmailEingabe> {
  const zugferd = await zugferdPdf(k);
  return {
    betreff,
    text: `E2E Testmail ${kennung}: Rechnung als ZUGFeRD-PDF und XML, dazu eine Beilage.`,
    anhaenge: [
      { ...zugferd, name: `zugferd-${kennung}.pdf` },
      { ...grosshandelXml(k), name: `rechnung-${kennung}.xml` },
      einfachesPdf(`beilage-${kennung}.pdf`, 'E2E Beilage', kennung),
    ],
  };
}

/** Mail mit einem einzelnen PDF. */
export const mailMitPdf = (
  betreff: string,
  kennung: string,
  art: string,
): RechnungsmailEingabe => ({
  betreff,
  text: `E2E Testmail ${kennung} (${art}).`,
  anhaenge: [einfachesPdf(`${art}-${kennung}.pdf`, `E2E ${art}`, kennung)],
});

/** Mail ohne Anhang. */
export const mailOhneAnhang = (betreff: string, kennung: string): RechnungsmailEingabe => ({
  betreff,
  text: `E2E Testmail ${kennung} ohne Anhang.`,
  anhaenge: [],
});

/**
 * Mail mit derselben Rechnungsnummer und demselben Rechnungssteller wie `grosshandelXml(k)`, aber anderen Bytes
 * (XML-Kommentar), damit der Dateihash neu ist und nur die Nummern-Dublette greift.
 */
export function mailMitDoppelterNummer(
  betreff: string,
  k: Kennung,
  kennung: string,
): RechnungsmailEingabe {
  const xml = grosshandelXml(k);
  const text = xml.buffer.toString('utf8').replace('?>', `?><!-- E2E ${kennung} -->`);
  return {
    betreff,
    text: `E2E Testmail ${kennung}: gleiche Rechnungsnummer noch einmal.`,
    anhaenge: [{ ...xml, name: `nochmal-${kennung}.xml`, buffer: Buffer.from(text, 'utf8') }],
  };
}

/** Gefundene Rechnungs-Mail im dev-Postfach (Kopf und Text, ohne Anhänge zu zerlegen). */
export interface GefundeneRechnungsmail {
  ordner: string;
  quelle: string;
}

/**
 * Sucht die von der App versendete Mail zur Rechnung (Header `X-C4-Rechnungsversand` = Rechnungs-Id) in `Sent`,
 * `INBOX` und `Verarbeitet`. Wartet bis `fristMs`, weil die Kopie in `Sent` nach dem Senden asynchron entsteht;
 * liefert `null`, wenn sie nicht auftaucht.
 */
export async function rechnungsmailFinden(
  rechnungId: string,
  fristMs = 60_000,
): Promise<GefundeneRechnungsmail | null> {
  const z = await zugangLesen();
  const ende = Date.now() + fristMs;
  for (;;) {
    const client = new ImapFlow({
      host: z.imapHost,
      port: z.imapPort,
      secure: z.imapTls,
      auth: { user: z.benutzer, pass: z.passwort },
      logger: false,
    });
    await client.connect();
    try {
      for (const ordner of ['Sent', z.ordnerEingang, 'Verarbeitet']) {
        const lock = await client.getMailboxLock(ordner).catch(() => null);
        if (!lock) continue;
        try {
          const treffer = await client.search({ header: { 'X-C4-Rechnungsversand': rechnungId } });
          if (treffer && treffer.length > 0) {
            const mail = await client.fetchOne(
              String(treffer[treffer.length - 1]),
              {
                source: true,
              },
              { uid: false },
            );
            if (mail && mail.source) return { ordner, quelle: mail.source.toString('utf8') };
          }
        } finally {
          lock.release();
        }
      }
    } finally {
      await client.logout();
    }
    if (Date.now() > ende) return null;
    await warte(3000);
  }
}
