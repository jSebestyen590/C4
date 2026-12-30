import { createHash } from 'node:crypto';
import {
  belegDateiSchluessel,
  belegEntwurfDatenSchema,
  type BelegMail,
  type BelegMailAnhang,
} from '@c4/shared';
import type { UserAdmin } from './admin';
import type { Benachrichtigungen } from './benachrichtigungen';
import { bestEffort } from './benachrichtigungen';
import { eRechnungAusBytes } from './eRechnung/datei';
import { rechnungsnummerNormalisieren, verkaeuferGleich } from './eRechnung/rechnungssteller';
import type { Finanzarchiv } from './finanzarchiv';
import type { BelegeStore, ERechnungAnhang } from './finanzenBelege';
import type { MailAbrufStore } from './mailAbrufStand';
import type { PostenStore } from './posten';
import { mitgliederMitRecht } from './privatpartyBenachrichtigungen';
import type { RechteUeberlassungenStore } from './rechteUeberlassungen';
import { anhangTyp, verwertbareAnhaenge } from './rechnungsmailParsen';
import type { RechnungsMail, RechnungsMailAbruf, RechnungsMailEingang } from './rechnungsmailTypen';

// The Rechnungs-Mail job: files the mails of the Rechnungs-Mail inbox as drafts of status `eingegangen`
// (the Posteingang of the Belege, see docs/finanzen.md).

/** Most mails handled per run. */
export const RECHNUNGSMAIL_JOB_MAX = 5;
/** No new mail is started after this time (the API Lambda has 15 seconds). */
export const RECHNUNGSMAIL_JOB_BUDGET_MS = 10_000;
/** The IMAP fetch gets this much of the budget. */
const ABRUF_FRIST_MS = 6_000;
/** How long a run holds the lease; a crashed run blocks the next ones at most this long. */
export const RECHNUNGSMAIL_JOB_LEASE_MS = 60_000;
/** Longest stored mail text. */
const MAIL_TEXT_MAX = 20_000;

export interface RechnungsmailJobDeps {
  rechnungsmail: RechnungsMail;
  belege: Pick<
    BelegeStore,
    'eingangAnlegen' | 'dateiAlsEntwurfVorhanden' | 'dateiGebucht' | 'mailVerarbeitet'
  >;
  finanzarchiv: Pick<Finanzarchiv, 'dateiSchreiben'>;
  abrufStand: MailAbrufStore;
  benachrichtigungen: Pick<Benachrichtigungen, 'senden'>;
  posten: Pick<PostenStore, 'inhaberMitRecht'>;
  rechteUeberlassungen?: Pick<RechteUeberlassungenStore, 'empfaengerMitRecht'>;
  userAdmin: Pick<UserAdmin, 'rollen'>;
}

export interface RechnungsmailJobErgebnis {
  eingerichtet: boolean;
  /** New drafts (entries of the Posteingang). */
  neu: number;
  /** Attachments that were already known (same file) and made no draft. */
  doppelt: number;
  fehler: string | null;
  /** True when the run was skipped because another one holds the lease. */
  laeuftSchon?: boolean;
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** One run; errors land in `mail_abruf.fehler` and are not thrown. */
export async function rechnungsmailJob(
  deps: RechnungsmailJobDeps,
  jetzt = new Date(),
): Promise<RechnungsmailJobErgebnis> {
  if (!(await deps.rechnungsmail.eingerichtet()))
    return { eingerichtet: false, neu: 0, doppelt: 0, fehler: null };
  if (
    !(await deps.abrufStand.belegen(jetzt, new Date(jetzt.getTime() + RECHNUNGSMAIL_JOB_LEASE_MS)))
  )
    return { eingerichtet: true, neu: 0, doppelt: 0, fehler: null, laeuftSchon: true };
  try {
    return await ausfuehren(deps, jetzt);
  } finally {
    await deps.abrufStand.freigeben().catch(() => undefined);
  }
}

async function ausfuehren(
  deps: RechnungsmailJobDeps,
  jetzt: Date,
): Promise<RechnungsmailJobErgebnis> {
  const start = Date.now();
  let neu = 0;
  let doppelt = 0;
  const fertig: number[] = [];
  /** Sets the status line and moves what is done out of the inbox; a failure only counts as a hint. */
  const abschliessen = async (fehler: string | null, abruf: RechnungsMailAbruf) => {
    const { uebersprungen, fehlerhaft, ordnerFehlerhaft } = abruf;
    let hinweis = fehler;
    try {
      await deps.rechnungsmail.verschieben(fertig);
    } catch (err) {
      // The mails stay in the inbox and are recognised (same file, same mail) in the next run.
      console.error('Rechnungs-Mail: moving processed mails failed', err);
      hinweis ??= 'Verarbeitete Mails konnten nicht in den Ordner „Verarbeitet“ verschoben werden.';
    }
    if (!hinweis && uebersprungen > 0)
      hinweis = `${uebersprungen === 1 ? '1 Mail konnte' : `${uebersprungen} Mails konnten`} nicht verarbeitet werden und ${uebersprungen === 1 ? 'bleibt' : 'bleiben'} im Posteingang des Postfachs.`;
    // Written on every run, so it stays until somebody empties the folder.
    if (!hinweis && fehlerhaft > 0)
      hinweis = `${fehlerhaft === 1 ? '1 Mail konnte nicht gelesen werden und liegt' : `${fehlerhaft} Mails konnten nicht gelesen werden und liegen`} im Postfach im Ordner „${ordnerFehlerhaft}“. Bearbeite sie dort und lösche oder verschiebe sie, dann verschwindet dieser Hinweis.`;
    await deps.abrufStand
      .statusSetzen({ letzterAbruf: jetzt, fehler: hinweis?.slice(0, 500) ?? null })
      .catch(() => undefined);
    if (neu > 0) await pushSenden(deps, neu, jetzt);
  };
  try {
    const abruf = await deps.rechnungsmail.abrufen(RECHNUNGSMAIL_JOB_MAX, ABRUF_FRIST_MS);
    for (const mail of abruf.mails) {
      if (Date.now() - start > RECHNUNGSMAIL_JOB_BUDGET_MS) break;
      try {
        const e = await mailVerarbeiten(deps, mail, jetzt);
        neu += e.neu;
        doppelt += e.doppelt;
        fertig.push(mail.uid);
      } catch (err) {
        // A store or archive error may be transient: stop here, the mail stays in the inbox and is retried.
        console.error('Rechnungs-Mail: filing a mail failed', mail.messageId, err);
        await abschliessen(
          'Eine Mail konnte nicht gespeichert werden. Der Abruf versucht es beim nächsten Mal erneut.',
          abruf,
        );
        return { eingerichtet: true, neu, doppelt, fehler: null };
      }
    }
    await abschliessen(null, abruf);
    return { eingerichtet: true, neu, doppelt, fehler: null };
  } catch (err) {
    const meldung = err instanceof Error ? err.message : 'Unbekannter Fehler';
    console.error('Rechnungs-Mail job failed', err);
    await deps.abrufStand
      .statusSetzen({ letzterAbruf: jetzt, fehler: meldung.slice(0, 500) })
      .catch(() => undefined);
    if (neu > 0) await pushSenden(deps, neu, jetzt);
    return { eingerichtet: true, neu, doppelt, fehler: meldung };
  }
}

/** Files one mail: the raw mail into the archive, then a draft per usable attachment (or one without file). */
async function mailVerarbeiten(
  deps: RechnungsmailJobDeps,
  mail: RechnungsMailEingang,
  jetzt: Date,
): Promise<{ neu: number; doppelt: number }> {
  // Mails sent by this app (invoice dispatch, e.g. when this inbox is in CC) are only moved away.
  if (mail.eigenerVersand) return { neu: 0, doppelt: 0 };
  const mailSchluessel = `belege/eingang/${sha256(mail.roh)}.eml`;
  const dateien = verwertbareAnhaenge(mail.anhaenge);
  // A mail without file makes one entry; recognise it when a retry finds it filed already. Mails with files are
  // recognised by their files (a mail with several files may have been filed only in part).
  if (dateien.length === 0 && (await deps.belege.mailVerarbeitet(mailSchluessel)))
    return { neu: 0, doppelt: 0 };
  await deps.finanzarchiv.dateiSchreiben(mailSchluessel, mail.roh, 'message/rfc822');

  const verwertet = new Set(dateien.map((d) => d.inhalt));
  const kopf = (anhaenge: BelegMailAnhang[]): BelegMail => ({
    messageId: mail.messageId,
    von: mail.vonAdresse,
    vonName: mail.vonName,
    betreff: mail.betreff,
    // A Date header in the future would sort the entry to the top.
    eingang: (mail.zeitpunkt > jetzt ? jetzt : mail.zeitpunkt).toISOString(),
    text: mail.text.slice(0, MAIL_TEXT_MAX),
    anhaenge,
  });
  const anhangInfos = mail.anhaenge.map((a): BelegMailAnhang => ({
    name: a.name,
    typ: anhangTyp(a) ?? (a.typ || 'unbekannt'),
    groesse: a.inhalt.length,
    verwertet: verwertet.has(a.inhalt),
  }));

  if (dateien.length === 0) {
    await deps.belege.eingangAnlegen({
      daten: belegEntwurfDatenSchema.parse({}),
      mail: kopf(anhangInfos),
      mailSchluessel,
      eRechnung: null,
    });
    return { neu: 1, doppelt: 0 };
  }

  let doppelt = 0;
  // First pass: skip known files and read the e-invoices.
  const kandidaten: {
    d: (typeof dateien)[number];
    hash: string;
    eRechnung: ERechnungAnhang | null;
    infoIndex: number;
  }[] = [];
  const gesehen = new Set<string>();
  for (const d of dateien) {
    const hash = sha256(d.inhalt);
    const infoIndex = mail.anhaenge.findIndex((a) => a.inhalt === d.inhalt);
    // The same file attached twice: the first one counts.
    if (gesehen.has(hash)) {
      const info = anhangInfos[infoIndex];
      if (info) info.verwertet = false;
      console.log(
        `Rechnungs-Mail: ${d.name} of ${mail.messageId} is attached twice (${hash}), skipped`,
      );
      doppelt++;
      continue;
    }
    gesehen.add(hash);
    const vorhanden =
      (await deps.belege.dateiAlsEntwurfVorhanden(hash)) ?? (await deps.belege.dateiGebucht(hash));
    if (vorhanden) {
      console.log(
        `Rechnungs-Mail: ${d.name} of ${mail.messageId} is a duplicate (${hash}), skipped`,
      );
      doppelt++;
      continue;
    }
    let eRechnung: ERechnungAnhang | null = null;
    try {
      const gelesen = await eRechnungAusBytes(d.inhalt, d.typ);
      if (gelesen) eRechnung = { modell: gelesen.modell, pruefung: gelesen.pruefung };
    } catch (err) {
      // Like an upload: a file that cannot be read counts as no e-invoice, the entry is made anyway.
      console.error('Rechnungs-Mail: e-invoice could not be read', mail.messageId, err);
    }
    kandidaten.push({ d, hash, eRechnung, infoIndex });
  }
  // The same e-invoice twice in one mail (ZUGFeRD PDF plus XML): one draft, the PDF preferred.
  const weglassen = new Set<(typeof kandidaten)[number]>();
  for (const k of kandidaten) {
    const m = k.eRechnung?.modell;
    if (!m || weglassen.has(k)) continue;
    const nummer = rechnungsnummerNormalisieren(m.nummer);
    if (!nummer) continue;
    const gruppe = kandidaten.filter((x) => {
      const xm = x.eRechnung?.modell;
      return (
        !!xm &&
        !weglassen.has(x) &&
        rechnungsnummerNormalisieren(xm.nummer) === nummer &&
        verkaeuferGleich(m.verkaeufer, xm.verkaeufer)
      );
    });
    if (gruppe.length < 2) continue;
    const behalten = gruppe.find((x) => x.d.typ === 'application/pdf') ?? gruppe[0]!;
    for (const x of gruppe) {
      if (x === behalten) continue;
      weglassen.add(x);
      const info = anhangInfos[x.infoIndex];
      if (info) {
        info.verwertet = false;
        info.gleicheERechnungWie = behalten.d.name;
      }
      console.log(
        `Rechnungs-Mail: ${x.d.name} of ${mail.messageId} is the same e-invoice as ${behalten.d.name}, skipped`,
      );
    }
  }
  let neu = 0;
  for (const { d, hash, eRechnung } of kandidaten.filter((k) => !weglassen.has(k))) {
    const schluessel = belegDateiSchluessel(hash, d.typ);
    await deps.finanzarchiv.dateiSchreiben(schluessel, d.inhalt, d.typ);
    await deps.belege.eingangAnlegen({
      daten: belegEntwurfDatenSchema.parse({
        datei: { sha256: hash, schluessel, typ: d.typ, name: d.name.slice(0, 200) },
      }),
      mail: kopf(anhangInfos),
      mailSchluessel,
      eRechnung,
    });
    neu++;
  }
  return { neu, doppelt };
}

/** One push per run to everybody who may book. */
async function pushSenden(deps: RechnungsmailJobDeps, neu: number, jetzt: Date): Promise<void> {
  await bestEffort(async () => {
    await deps.benachrichtigungen.senden({
      subs: await mitgliederMitRecht(deps, 'finanzen:buchen'),
      art: 'belege.posteingang',
      titel: neu === 1 ? 'Neue Rechnung im Posteingang' : `${neu} neue Rechnungen im Posteingang`,
      text:
        neu === 1
          ? 'Eine neue Rechnung ist per Mail eingegangen und wartet auf die Prüfung.'
          : `${neu} neue Rechnungen sind per Mail eingegangen und warten auf die Prüfung.`,
      url: '/app/finanzen/belege?reiter=posteingang',
      dedupeSchluessel: `belege.posteingang:${jetzt.toISOString()}`,
    });
  });
}
