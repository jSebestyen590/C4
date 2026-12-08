import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import * as webpush from 'web-push';
import { z } from 'zod';
import {
  benachrichtigungsArt,
  BENACHRICHTIGUNGS_ARTEN,
  VERLAUF_AUFBEWAHRUNG_TAGE,
  type VerlaufFilter,
  effektiveEinstellung,
  istAbschaltbar,
  type EinstellungDto,
  type GespeicherteEinstellung,
  type MitgliedStatus,
  type PushAboEingabe,
  type PushNachricht,
} from '@c4/shared';
import type { Db } from './db/client';
import { createSecretLeser } from './secrets';
import {
  benachrichtigungEinstellungen,
  benachrichtigungVerlauf,
  mitglieder,
  pushAbos,
  pushVersand,
} from './db/schema';

// Generic notification module: nothing in here knows about a feature area (see
// docs/benachrichtigungen.md). Features define their types in the shared registry and register
// job tasks via `registriereAufgabe`.

export interface Vapid {
  publicKey: string;
  privateKey: string;
}

export interface PushAbo {
  id: string;
  mitgliedSub: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** A member with the stored setting of one type (null = default applies). */
export interface Empfaenger {
  sub: string;
  status: MitgliedStatus;
  gespeichert: GespeicherteEinstellung | null;
}

/** A history entry to write; `schluessel` makes it unique per member (null = no dedupe). */
export interface VerlaufNeu {
  sub: string;
  art: string;
  titel: string;
  text: string;
  url: string;
  schluessel: string | null;
}

export interface VerlaufZeile {
  id: string;
  art: string;
  titel: string;
  text: string;
  url: string;
  erstellt: Date;
  gelesen: Date | null;
}

/** Position after which the next history page starts (newest first). */
export interface VerlaufCursor {
  erstellt: Date;
  id: string;
}

export interface VerlaufAbfrage {
  /** Only these types (resolved from the `art`/`bereich` filter). */
  arten?: readonly string[];
  nurUngelesen?: boolean;
  vor?: VerlaufCursor;
  limit: number;
}

export interface BenachrichtigungenStore {
  /** The VAPID key pair; undefined while push is not set up (see `createVapidLeser`). */
  vapid(): Promise<Vapid | undefined>;
  /** Stores the device's subscription for the member (an existing endpoint is taken over). */
  aboSpeichern(sub: string, abo: PushAboEingabe): Promise<void>;
  /** Removes one of the member's own subscriptions. */
  aboLoeschen(sub: string, endpoint: string): Promise<void>;
  /** Removes a subscription the push service reported as gone. */
  aboEntfernen(endpoint: string): Promise<void>;
  abosVon(subs: readonly string[]): Promise<PushAbo[]>;
  /** Number of push devices per member (members without a device are missing). */
  geraeteAnzahl(sub?: string): Promise<Map<string, number>>;
  /** Whether the member has a subscription with this endpoint. */
  aboVorhanden(sub: string, endpoint: string): Promise<boolean>;
  /** Members (all when `subs` is undefined) with their status and stored setting of `art`. */
  empfaenger(art: string, subs?: readonly string[]): Promise<Empfaenger[]>;
  /** Status and all stored settings of one member; undefined without profile. */
  mitgliedEinstellungen(
    sub: string,
  ): Promise<
    { status: MitgliedStatus; gespeichert: Map<string, GespeicherteEinstellung> } | undefined
  >;
  einstellungSetzen(
    sub: string,
    art: string,
    aktiv: boolean,
    minuten: number | null,
  ): Promise<void>;
  /** Claims a dedupe key; false when it was already claimed. */
  versandBelegen(schluessel: string): Promise<boolean>;
  versandFreigeben(schluessel: string): Promise<void>;
  /** Claims several dedupe keys at once (already claimed ones stay as they are). */
  versandBelegenAlle(schluessel: readonly string[]): Promise<void>;
  /** True when the dedupe key is claimed (read only). */
  versandVorhanden(schluessel: string): Promise<boolean>;
  /** The claimed ones among the dedupe keys (read only, one query). */
  versandVorhandenAlle(schluessel: readonly string[]): Promise<Set<string>>;
  /** Deletes dedupe keys claimed before `vor`; returns how many. */
  versandAufraeumen(vor: Date): Promise<number>;
  /**
   * Writes history entries; an entry whose (member, schluessel) exists is kept. Returns the id of
   * each entry in input order (also of already existing ones). With `ohneIds` the ids of existing
   * entries are not read back (the returned ids may then be wrong for those).
   */
  verlaufEintragen(
    eintraege: readonly VerlaufNeu[],
    optionen?: { ohneIds?: boolean },
  ): Promise<string[]>;
  verlaufSeite(sub: string, abfrage: VerlaufAbfrage): Promise<VerlaufZeile[]>;
  verlaufUngelesen(sub: string): Promise<number>;
  /** Marks one of the member's entries as read; false when it does not exist (or is not theirs). */
  verlaufGelesen(sub: string, id: string): Promise<boolean>;
  /** Marks all unread entries (of the given types) as read. */
  verlaufAlleGelesen(sub: string, arten?: readonly string[]): Promise<void>;
  /** Deletes entries created before `vor`; returns how many. */
  verlaufAufraeumen(vor: Date): Promise<number>;
}

/** Result of one delivery: `gone` = subscription expired (404/410), `fehler` = try again later. */
export type PushErgebnis = 'ok' | 'gone' | 'fehler';
export type PushSender = (abo: PushAbo, nachricht: PushNachricht) => Promise<PushErgebnis>;

export interface Sendung {
  /** Recipients; `'alle'` = every member. Each one is filtered by their own setting of `art`. */
  subs: readonly string[] | 'alle';
  art: string;
  titel: string;
  text: string;
  /** App-relative path opened when the notification is clicked. */
  url: string;
  /** Sends at most once per key (e.g. `kalender.erinnerung:<dienst>:<beginn>`). */
  dedupeSchluessel?: string;
  /** Sends regardless of the recipients' settings of `art` (a device is still required). */
  ohneEinstellung?: boolean;
  /** Members left out, e.g. because they get an own message. */
  ausser?: readonly string[];
}

export interface Benachrichtigungen {
  /** The VAPID public key; undefined while push is not set up. */
  publicKey(): Promise<string | undefined>;
  aboSpeichern(sub: string, abo: PushAboEingabe): Promise<void>;
  aboLoeschen(sub: string, endpoint: string): Promise<void>;
  aboRegistriert(sub: string, endpoint: string): Promise<boolean>;
  /** Number of push devices per member (members without a device are missing). */
  geraeteAnzahl(sub?: string): Promise<Map<string, number>>;
  /** All types with the member's effective values; undefined without profile. */
  einstellungen(sub: string): Promise<EinstellungDto[] | undefined>;
  einstellungSetzen(sub: string, art: string, aktiv: boolean, minuten?: number): Promise<boolean>;
  /** Effective settings of `art` for jobs that need per-member values (e.g. minutes). */
  empfaengerEinstellungen(
    art: string,
    subs?: readonly string[],
  ): Promise<{ sub: string; aktiv: boolean; minuten: number | null }[]>;
  /** Sends to the devices of every recipient whose setting is active; returns the number of recipients. */
  senden(sendung: Sendung): Promise<number>;
  /** Like `senden` for many messages with a constant number of statements; one count each. */
  sendenAlle(sendungen: readonly Sendung[]): Promise<number[]>;
  /** Sends a test message to all of the member's own devices (no dedupe, no setting filter). */
  testSenden(sub: string): Promise<{ geraete: number; ok: number; fehler: number }>;
  /** Claims a once-only marker (e.g. a job that runs once per day); false when already claimed. */
  einmalBelegen(schluessel: string): Promise<boolean>;
  einmalFreigeben(schluessel: string): Promise<void>;
  /** True when a once-only marker is claimed (read only). */
  einmalGesetzt(schluessel: string): Promise<boolean>;
  /** History page (newest first); `weiter` is the cursor of the next page. */
  verlaufSeite(
    sub: string,
    abfrage: VerlaufFilter & { nurUngelesen?: boolean; vor?: VerlaufCursor; limit: number },
  ): Promise<{ eintraege: VerlaufZeile[]; weiter: VerlaufCursor | null }>;
  verlaufUngelesen(sub: string): Promise<number>;
  verlaufGelesen(sub: string, id: string): Promise<boolean>;
  verlaufAlleGelesen(sub: string, filter: VerlaufFilter): Promise<void>;
  /** Deletes history entries older than the retention period. */
  verlaufAufraeumen(jetzt: Date): Promise<number>;
  /** Deletes dedupe keys older than the retention period. */
  versandAufraeumen(jetzt: Date): Promise<number>;
  /** Registers a task that runs on every `pushJob`. */
  registriereAufgabe(name: string, aufgabe: (jetzt: Date) => Promise<void>): void;
  /** Runs all registered tasks; one failing task does not stop the others. `nachAufgabe` is called
   * after each task (e.g. to count statements per task, `db/statements-cli.ts`). */
  pushJob(jetzt: Date, nachAufgabe?: (name: string) => void): Promise<void>;
}

/** Type keys matching a history filter; undefined = all types. */
function verlaufArten(art?: string, bereich?: string): string[] | undefined {
  if (art) return [art];
  if (bereich)
    return BENACHRICHTIGUNGS_ARTEN.filter((a) => a.bereich === bereich).map((a) => a.key);
  return undefined;
}

/** Dedupe keys are kept this long; the longest dedupe window of any type is far shorter. */
export const VERSAND_AUFBEWAHRUNG_TAGE = 90;

/** Registers the daily clean-up of old history entries and old dedupe keys (`push_versand`). */
export function registriereVerlaufAufraeumen(
  benachrichtigungen: Pick<
    Benachrichtigungen,
    | 'registriereAufgabe'
    | 'einmalBelegen'
    | 'einmalFreigeben'
    | 'verlaufAufraeumen'
    | 'versandAufraeumen'
  >,
): void {
  const taeglich = (
    name: string,
    arbeit: (jetzt: Date) => Promise<number>,
    beschreibung: string,
  ): void =>
    benachrichtigungen.registriereAufgabe(name, async (jetzt) => {
      const schluessel = `${name}:${jetzt.toISOString().slice(0, 10)}`;
      if (!(await benachrichtigungen.einmalBelegen(schluessel))) return;
      try {
        const n = await arbeit(jetzt);
        if (n > 0) console.log(`${beschreibung}: deleted ${n} old entries`);
      } catch (err) {
        await benachrichtigungen.einmalFreigeben(schluessel).catch(() => {});
        throw err;
      }
    });
  taeglich(
    'verlauf-aufraeumen',
    (jetzt) => benachrichtigungen.verlaufAufraeumen(jetzt),
    'Notification history',
  );
  taeglich(
    'versand-aufraeumen',
    (jetzt) => benachrichtigungen.versandAufraeumen(jetzt),
    'Push dedupe keys',
  );
}

export function createBenachrichtigungen(deps: {
  store: BenachrichtigungenStore;
  sender: PushSender;
}): Benachrichtigungen {
  const { store, sender } = deps;
  const aufgaben = new Map<string, (jetzt: Date) => Promise<void>>();
  const einmalMerker = new Set<string>();

  const artOderFehler = (key: string) => {
    const art = benachrichtigungsArt(key);
    if (!art) throw new Error(`Unknown notification type ${key}`);
    return art;
  };

  const liefern = (abos: PushAbo[], nachricht: PushNachricht) =>
    Promise.all(
      abos.map(async (abo) => {
        let ergebnis: PushErgebnis;
        try {
          ergebnis = await sender(abo, nachricht);
        } catch (err) {
          console.error('Push delivery failed', err);
          ergebnis = 'fehler';
        }
        if (ergebnis === 'gone') await store.aboEntfernen(abo.endpoint).catch(() => {});
        return ergebnis;
      }),
    );

  const api: Benachrichtigungen = {
    async publicKey() {
      return (await store.vapid())?.publicKey;
    },
    aboSpeichern: (sub, abo) => store.aboSpeichern(sub, abo),
    aboLoeschen: (sub, endpoint) => store.aboLoeschen(sub, endpoint),
    aboRegistriert: (sub, endpoint) => store.aboVorhanden(sub, endpoint),
    geraeteAnzahl: (sub) => store.geraeteAnzahl(sub),

    async einstellungen(sub) {
      const m = await store.mitgliedEinstellungen(sub);
      if (!m) return undefined;
      return BENACHRICHTIGUNGS_ARTEN.map((art) => {
        const e = effektiveEinstellung(art, m.status, m.gespeichert.get(art.key));
        return {
          art: art.key,
          bereich: art.bereich,
          aktiv: e.aktiv,
          abschaltbar: istAbschaltbar(art),
          minuten: e.minuten,
          minutenOptionen: art.minuten?.optionen ?? null,
        };
      });
    },

    async einstellungSetzen(sub, key, aktiv, minuten) {
      const art = artOderFehler(key);
      const m = await store.mitgliedEinstellungen(sub);
      if (!m) return false;
      const aktuell = effektiveEinstellung(art, m.status, m.gespeichert.get(key));
      await store.einstellungSetzen(
        sub,
        key,
        aktiv,
        art.minuten ? (minuten ?? aktuell.minuten) : null,
      );
      return true;
    },

    async empfaengerEinstellungen(key, subs) {
      const art = artOderFehler(key);
      return (await store.empfaenger(key, subs)).map((e) => {
        const eff = effektiveEinstellung(art, e.status, e.gespeichert);
        return { sub: e.sub, ...eff };
      });
    },

    async senden(sendung) {
      return (await api.sendenAlle([sendung]))[0] ?? 0;
    },

    async sendenAlle(sendungen) {
      const ergebnis = sendungen.map(() => 0);
      const arten = sendungen.map((s) => artOderFehler(s.art));
      const subsVon = (s: Sendung) => (s.subs === 'alle' ? undefined : [...new Set(s.subs)]);
      let offen = sendungen.map((_, i) => i).filter((i) => subsVon(sendungen[i]!)?.length !== 0);

      // Dedupe first: one query for all keys. Of equal keys within the batch only the first counts.
      const schluesselAlle = [
        ...new Set(offen.map((i) => sendungen[i]!.dedupeSchluessel).filter((k) => !!k)),
      ] as string[];
      if (schluesselAlle.length > 0) {
        const belegt = await store.versandVorhandenAlle(schluesselAlle);
        const gesehen = new Set<string>();
        offen = offen.filter((i) => {
          const k = sendungen[i]!.dedupeSchluessel;
          if (!k) return true;
          if (belegt.has(k) || gesehen.has(k)) return false;
          gesehen.add(k);
          return true;
        });
      }
      if (offen.length === 0) return ergebnis;

      // One recipient query per type for the union of its recipients.
      const proArt = new Map<string, Map<string, Empfaenger>>();
      for (const key of new Set(offen.map((i) => sendungen[i]!.art))) {
        const meine = offen
          .filter((i) => sendungen[i]!.art === key)
          .map((i) => subsVon(sendungen[i]!));
        const subs = meine.some((m) => m === undefined) ? undefined : [...new Set(meine.flat())];
        const liste = await store.empfaenger(key, subs as string[] | undefined);
        proArt.set(key, new Map(liste.map((e) => [e.sub, e])));
      }
      const mitEmpfaengern: { i: number; empfaenger: Empfaenger[] }[] = [];
      for (const i of offen) {
        const sendung = sendungen[i]!;
        const subs = subsVon(sendung);
        const ausgenommen = new Set(sendung.ausser ?? []);
        const alle = proArt.get(sendung.art)!;
        const kandidaten = subs ? subs.map((s) => alle.get(s)) : [...alle.values()];
        const empfaenger = kandidaten.filter(
          (e): e is Empfaenger =>
            !!e &&
            !ausgenommen.has(e.sub) &&
            (sendung.ohneEinstellung === true ||
              effektiveEinstellung(arten[i]!, e.status, e.gespeichert).aktiv),
        );
        if (empfaenger.length > 0) mitEmpfaengern.push({ i, empfaenger });
      }
      if (mitEmpfaengern.length === 0) return ergebnis;

      const abos = await store.abosVon([
        ...new Set(mitEmpfaengern.flatMap((m) => m.empfaenger.map((e) => e.sub))),
      ]);
      const abosProMitglied = new Map<string, PushAbo[]>();
      for (const abo of abos) {
        const liste = abosProMitglied.get(abo.mitgliedSub) ?? [];
        liste.push(abo);
        abosProMitglied.set(abo.mitgliedSub, liste);
      }
      const planung = mitEmpfaengern.map((m) => ({
        ...m,
        sendung: sendungen[m.i]!,
        abos: m.empfaenger.flatMap((e) => abosProMitglied.get(e.sub) ?? []),
      }));

      // History for everybody (also members without a device), one call for the whole batch.
      let ids: string[] = [];
      try {
        ids = await store.verlaufEintragen(
          planung.flatMap((p) =>
            p.empfaenger.map((e) => ({
              sub: e.sub,
              art: p.sendung.art,
              titel: p.sendung.titel,
              text: p.sendung.text,
              url: p.sendung.url,
              schluessel: p.sendung.dedupeSchluessel ?? null,
            })),
          ),
          { ohneIds: planung.every((p) => p.abos.length === 0) },
        );
      } catch (err) {
        console.error('Notification history could not be written', err);
      }
      let position = 0;
      const idsJe = planung.map((p) => {
        const meine = new Map<string, string>();
        for (const e of p.empfaenger) {
          const id = ids[position++];
          if (id) meine.set(e.sub, id);
        }
        return meine;
      });

      // Without a device nothing can be delivered: only the history is written and the key stays
      // unclaimed, so a later run still sends once the member has activated push.
      const zuBelegen: string[] = [];
      await Promise.all(
        planung.map(async (p, n) => {
          if (p.abos.length === 0) return;
          const proMitglied = new Map<string, PushAbo[]>();
          for (const abo of p.abos) {
            const liste = proMitglied.get(abo.mitgliedSub) ?? [];
            liste.push(abo);
            proMitglied.set(abo.mitgliedSub, liste);
          }
          const ergebnisse = (
            await Promise.all(
              [...proMitglied].map(([sub, meine]) =>
                liefern(meine, {
                  titel: p.sendung.titel,
                  text: p.sendung.text,
                  url: p.sendung.url,
                  ...(idsJe[n]!.has(sub) ? { id: idsJe[n]!.get(sub) } : {}),
                }),
              ),
            )
          ).flat();
          ergebnis[p.i] = p.empfaenger.length;
          // The key is only claimed after delivery: an abort (e.g. Lambda timeout) in between leads
          // to at most a duplicate push in the next run, never to a lost one. Nobody reached because
          // of a transient error: leave the key free for a retry in the next run.
          const k = p.sendung.dedupeSchluessel;
          if (k && !(ergebnisse.includes('fehler') && !ergebnisse.includes('ok')))
            zuBelegen.push(k);
        }),
      );
      if (zuBelegen.length > 0) await store.versandBelegenAlle(zuBelegen);
      return ergebnis;
    },

    async testSenden(sub) {
      const abos = await store.abosVon([sub]);
      const ergebnisse = await liefern(abos, {
        titel: 'Test',
        text: 'Push funktioniert auf diesem Gerät.',
        url: '/app/benachrichtigungen',
      });
      return {
        geraete: abos.length,
        ok: ergebnisse.filter((e) => e === 'ok').length,
        fehler: ergebnisse.filter((e) => e !== 'ok').length,
      };
    },

    // Claimed keys are remembered in the process to save the round trip on the next job run. A
    // release in another process (after a failed daily task) is then retried by that process only.
    async einmalBelegen(schluessel) {
      if (einmalMerker.has(schluessel)) return false;
      const belegt = await store.versandBelegen(schluessel);
      // Claimed now, by this process or another one.
      einmalMerker.add(schluessel);
      return belegt;
    },
    async einmalFreigeben(schluessel) {
      einmalMerker.delete(schluessel);
      await store.versandFreigeben(schluessel);
    },
    async einmalGesetzt(schluessel) {
      if (einmalMerker.has(schluessel)) return true;
      const gesetzt = await store.versandVorhanden(schluessel);
      if (gesetzt) einmalMerker.add(schluessel);
      return gesetzt;
    },

    async verlaufSeite(sub, { art, bereich, nurUngelesen, vor, limit }) {
      const arten = verlaufArten(art, bereich);
      const zeilen = await store.verlaufSeite(sub, { arten, nurUngelesen, vor, limit: limit + 1 });
      const seite = zeilen.slice(0, limit);
      const letzte = seite.at(-1);
      return {
        eintraege: seite,
        weiter:
          zeilen.length > seite.length && letzte
            ? { erstellt: letzte.erstellt, id: letzte.id }
            : null,
      };
    },
    verlaufUngelesen: (sub) => store.verlaufUngelesen(sub),
    verlaufGelesen: (sub, id) => store.verlaufGelesen(sub, id),
    verlaufAlleGelesen: (sub, { art, bereich }) =>
      store.verlaufAlleGelesen(sub, verlaufArten(art, bereich)),
    versandAufraeumen: (jetzt) =>
      store.versandAufraeumen(new Date(jetzt.getTime() - VERSAND_AUFBEWAHRUNG_TAGE * 86_400_000)),
    verlaufAufraeumen: (jetzt) =>
      store.verlaufAufraeumen(new Date(jetzt.getTime() - VERLAUF_AUFBEWAHRUNG_TAGE * 86_400_000)),

    registriereAufgabe(name, aufgabe) {
      aufgaben.set(name, aufgabe);
    },

    async pushJob(jetzt, nachAufgabe) {
      for (const [name, aufgabe] of aufgaben) {
        try {
          await aufgabe(jetzt);
        } catch (err) {
          console.error(`Push job task ${name} failed`, err);
        }
        nachAufgabe?.(name);
      }
    },
  };
  return api;
}

// ---------------------------------------------------------------------------------------------
// Drizzle store
// ---------------------------------------------------------------------------------------------

/** Rows per statement for history writes (Aurora DSQL limits rows per transaction). */
const VERLAUF_STAPEL = 500;

export const vapidSchema = z.object({
  publicKey: z.string().min(1),
  privateKey: z.string().min(1),
});

/**
 * The VAPID pair is entered by hand in the shared secret (section `vapid`, see docs/datenbank.md).
 * Without a `secretsArn` (local development) an in-memory pair is generated; with an ARN but without
 * a (valid) section push is off: the reader returns undefined.
 */
export function createVapidLeser(
  secretsArn: string | undefined,
  region: string,
): () => Promise<Vapid | undefined> {
  if (!secretsArn) {
    let lokal: Vapid | undefined;
    return async () => (lokal ??= webpush.generateVAPIDKeys());
  }
  return createSecretLeser<Vapid>(secretsArn, region, vapidSchema, 'VAPID', 'vapid');
}

export function createBenachrichtigungenStore(
  db: Db,
  vapid: () => Promise<Vapid | undefined>,
): BenachrichtigungenStore {
  return {
    vapid,

    async aboSpeichern(sub, abo) {
      const werte = { mitgliedSub: sub, p256dh: abo.keys.p256dh, auth: abo.keys.auth };
      await db
        .insert(pushAbos)
        .values({ id: randomUUID(), endpoint: abo.endpoint, ...werte })
        .onConflictDoUpdate({ target: pushAbos.endpoint, set: werte });
    },

    async aboLoeschen(sub, endpoint) {
      await db
        .delete(pushAbos)
        .where(and(eq(pushAbos.mitgliedSub, sub), eq(pushAbos.endpoint, endpoint)));
    },

    async aboEntfernen(endpoint) {
      await db.delete(pushAbos).where(eq(pushAbos.endpoint, endpoint));
    },

    async aboVorhanden(sub, endpoint) {
      const zeilen = await db
        .select({ id: pushAbos.id })
        .from(pushAbos)
        .where(and(eq(pushAbos.mitgliedSub, sub), eq(pushAbos.endpoint, endpoint)))
        .limit(1);
      return zeilen.length > 0;
    },

    async abosVon(subs) {
      if (subs.length === 0) return [];
      return db
        .select()
        .from(pushAbos)
        .where(inArray(pushAbos.mitgliedSub, [...subs]));
    },

    async geraeteAnzahl(sub) {
      const zeilen = await db
        .select({ sub: pushAbos.mitgliedSub, n: sql<number>`count(*)::int` })
        .from(pushAbos)
        .where(sub === undefined ? undefined : eq(pushAbos.mitgliedSub, sub))
        .groupBy(pushAbos.mitgliedSub);
      return new Map(zeilen.map((z) => [z.sub, z.n]));
    },

    async empfaenger(art, subs) {
      if (subs && subs.length === 0) return [];
      const rows = await db
        .select({
          sub: mitglieder.sub,
          status: mitglieder.status,
          aktiv: benachrichtigungEinstellungen.aktiv,
          minuten: benachrichtigungEinstellungen.minuten,
        })
        .from(mitglieder)
        .leftJoin(
          benachrichtigungEinstellungen,
          and(
            eq(benachrichtigungEinstellungen.mitgliedSub, mitglieder.sub),
            eq(benachrichtigungEinstellungen.art, art),
          ),
        )
        .where(
          and(
            // Subscriptions of deactivated members stay stored but are never served.
            isNull(mitglieder.deaktiviertAm),
            subs ? inArray(mitglieder.sub, [...subs]) : undefined,
          ),
        );
      return rows.map((r) => ({
        sub: r.sub,
        status: r.status,
        gespeichert: r.aktiv === null ? null : { aktiv: r.aktiv, minuten: r.minuten },
      }));
    },

    async mitgliedEinstellungen(sub) {
      const [m] = await db.select().from(mitglieder).where(eq(mitglieder.sub, sub));
      if (!m) return undefined;
      const rows = await db
        .select()
        .from(benachrichtigungEinstellungen)
        .where(eq(benachrichtigungEinstellungen.mitgliedSub, sub));
      return {
        status: m.status,
        gespeichert: new Map(rows.map((r) => [r.art, { aktiv: r.aktiv, minuten: r.minuten }])),
      };
    },

    async einstellungSetzen(sub, art, aktiv, minuten) {
      await db
        .insert(benachrichtigungEinstellungen)
        .values({ mitgliedSub: sub, art, aktiv, minuten })
        .onConflictDoUpdate({
          target: [benachrichtigungEinstellungen.mitgliedSub, benachrichtigungEinstellungen.art],
          set: { aktiv, minuten },
        });
    },

    async versandBelegen(schluessel) {
      const rows = await db
        .insert(pushVersand)
        .values({ schluessel })
        .onConflictDoNothing()
        .returning({ schluessel: pushVersand.schluessel });
      return rows.length > 0;
    },

    async versandBelegenAlle(schluessel) {
      const eindeutig = [...new Set(schluessel)];
      for (let i = 0; i < eindeutig.length; i += VERLAUF_STAPEL) {
        await db
          .insert(pushVersand)
          .values(eindeutig.slice(i, i + VERLAUF_STAPEL).map((k) => ({ schluessel: k })))
          .onConflictDoNothing();
      }
    },

    async versandVorhandenAlle(schluessel) {
      const gefunden = new Set<string>();
      const eindeutig = [...new Set(schluessel)];
      for (let i = 0; i < eindeutig.length; i += VERLAUF_STAPEL) {
        const rows = await db
          .select({ schluessel: pushVersand.schluessel })
          .from(pushVersand)
          .where(inArray(pushVersand.schluessel, eindeutig.slice(i, i + VERLAUF_STAPEL)));
        for (const r of rows) gefunden.add(r.schluessel);
      }
      return gefunden;
    },

    async versandFreigeben(schluessel) {
      await db.delete(pushVersand).where(eq(pushVersand.schluessel, schluessel));
    },

    async versandVorhanden(schluessel) {
      const rows = await db
        .select({ schluessel: pushVersand.schluessel })
        .from(pushVersand)
        .where(eq(pushVersand.schluessel, schluessel));
      return rows.length > 0;
    },

    async versandAufraeumen(vor) {
      let gesamt = 0;
      for (;;) {
        const alt = await db
          .select({ schluessel: pushVersand.schluessel })
          .from(pushVersand)
          .where(lt(pushVersand.gesendet, vor))
          .limit(VERLAUF_STAPEL);
        if (alt.length === 0) return gesamt;
        await db.delete(pushVersand).where(
          inArray(
            pushVersand.schluessel,
            alt.map((a) => a.schluessel),
          ),
        );
        gesamt += alt.length;
      }
    },

    async verlaufEintragen(eintraege, optionen) {
      const ids: string[] = [];
      for (let i = 0; i < eintraege.length; i += VERLAUF_STAPEL) {
        const stapel = eintraege.slice(i, i + VERLAUF_STAPEL);
        const neu = stapel.map((e) => ({ e, id: randomUUID() }));
        await db
          .insert(benachrichtigungVerlauf)
          .values(
            neu.map(({ e, id }) => ({
              id,
              mitgliedSub: e.sub,
              art: e.art,
              titel: e.titel,
              text: e.text,
              url: e.url,
              schluessel: e.schluessel,
            })),
          )
          .onConflictDoNothing();
        // Entries with a key may already exist: they keep their id, so read those back.
        const vorhandene = new Map<string, string>();
        const mitSchluessel = stapel.filter((e) => e.schluessel !== null);
        if (mitSchluessel.length > 0 && !optionen?.ohneIds) {
          const zeilen = await db
            .select({
              id: benachrichtigungVerlauf.id,
              sub: benachrichtigungVerlauf.mitgliedSub,
              schluessel: benachrichtigungVerlauf.schluessel,
            })
            .from(benachrichtigungVerlauf)
            .where(
              and(
                inArray(benachrichtigungVerlauf.mitgliedSub, [
                  ...new Set(mitSchluessel.map((e) => e.sub)),
                ]),
                inArray(benachrichtigungVerlauf.schluessel, [
                  ...new Set(mitSchluessel.map((e) => e.schluessel!)),
                ]),
              ),
            );
          for (const z of zeilen) vorhandene.set(`${z.sub}|${z.schluessel}`, z.id);
        }
        for (const { e, id } of neu) {
          ids.push((e.schluessel && vorhandene.get(`${e.sub}|${e.schluessel}`)) || id);
        }
      }
      return ids;
    },

    async verlaufSeite(sub, { arten, nurUngelesen, vor, limit }) {
      if (arten && arten.length === 0) return [];
      const t = benachrichtigungVerlauf;
      return db
        .select({
          id: t.id,
          art: t.art,
          titel: t.titel,
          text: t.text,
          url: t.url,
          erstellt: t.erstellt,
          gelesen: t.gelesen,
        })
        .from(t)
        .where(
          and(
            eq(t.mitgliedSub, sub),
            arten ? inArray(t.art, [...arten]) : undefined,
            nurUngelesen ? isNull(t.gelesen) : undefined,
            vor
              ? or(
                  lt(t.erstellt, vor.erstellt),
                  and(eq(t.erstellt, vor.erstellt), lt(t.id, vor.id)),
                )
              : undefined,
          ),
        )
        .orderBy(desc(t.erstellt), desc(t.id))
        .limit(limit);
    },

    async verlaufUngelesen(sub) {
      const t = benachrichtigungVerlauf;
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(t)
        .where(and(eq(t.mitgliedSub, sub), isNull(t.gelesen)));
      return row?.n ?? 0;
    },

    async verlaufGelesen(sub, id) {
      const t = benachrichtigungVerlauf;
      const vorhanden = await db
        .select({ id: t.id })
        .from(t)
        .where(and(eq(t.id, id), eq(t.mitgliedSub, sub)));
      if (vorhanden.length === 0) return false;
      await db
        .update(t)
        .set({ gelesen: new Date() })
        .where(and(eq(t.id, id), eq(t.mitgliedSub, sub), isNull(t.gelesen)));
      return true;
    },

    async verlaufAlleGelesen(sub, arten) {
      if (arten && arten.length === 0) return;
      const t = benachrichtigungVerlauf;
      const jetzt = new Date();
      // Batches stay below the per-transaction row limit of Aurora DSQL.
      for (;;) {
        const offen = await db
          .select({ id: t.id })
          .from(t)
          .where(
            and(
              eq(t.mitgliedSub, sub),
              isNull(t.gelesen),
              arten ? inArray(t.art, [...arten]) : undefined,
            ),
          )
          .limit(VERLAUF_STAPEL);
        if (offen.length === 0) return;
        await db
          .update(t)
          .set({ gelesen: jetzt })
          .where(
            inArray(
              t.id,
              offen.map((o) => o.id),
            ),
          );
        if (offen.length < VERLAUF_STAPEL) return;
      }
    },

    async verlaufAufraeumen(vor) {
      const t = benachrichtigungVerlauf;
      let gesamt = 0;
      for (;;) {
        const alt = await db
          .select({ id: t.id })
          .from(t)
          .where(lt(t.erstellt, vor))
          .limit(VERLAUF_STAPEL);
        if (alt.length === 0) return gesamt;
        await db.delete(t).where(
          inArray(
            t.id,
            alt.map((a) => a.id),
          ),
        );
        gesamt += alt.length;
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Web Push sender
// ---------------------------------------------------------------------------------------------

/** Sends through the browsers' push services with the stored VAPID keys. */
export function createWebPushSender(store: BenachrichtigungenStore, subject: string): PushSender {
  return async (abo, nachricht) => {
    const vapid = await store.vapid();
    // Push is not set up: skip the delivery (neither a failure nor a dead subscription).
    if (!vapid) return 'fehler';
    try {
      await webpush.sendNotification(
        { endpoint: abo.endpoint, keys: { p256dh: abo.p256dh, auth: abo.auth } },
        JSON.stringify(nachricht),
        {
          vapidDetails: { subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
          TTL: 60 * 60,
          urgency: 'high',
        },
      );
      return 'ok';
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return 'gone';
      const body = (err as { body?: string }).body;
      console.error('Web push failed', { status, body, endpointHost: new URL(abo.endpoint).host });
      if (status === undefined) console.error(err);
      return 'fehler';
    }
  };
}

/**
 * Runs a notification step without ever failing the caller: errors are logged and the wait is
 * capped, because the Lambda may be frozen once the response is sent.
 */
export async function bestEffort(aufgabe: () => Promise<unknown>, maxMs = 5000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      aufgabe(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, maxMs);
      }),
    ]);
  } catch (err) {
    console.error('Notification failed', err);
  } finally {
    clearTimeout(timer);
  }
}
