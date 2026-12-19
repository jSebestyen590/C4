import { createCognitoUserAdmin } from './admin';
import { createApp } from './app';
import { createCognitoEmailAenderung } from './emailaenderung';
import { createCognitoPasswortaenderung } from './passwortaenderung';
import { createCognitoPasskeys } from './passkeys';
import { createCognitoVerifier, type TokenVerifier } from './auth';
import { loadConfig } from './config';
import { createDb, createPool } from './db/client';
import { createMitgliederStore } from './mitglieder';
import { createPostenStore } from './posten';
import { createRechteUeberlassungenStore } from './rechteUeberlassungen';
import { createInventarStore } from './inventar';
import {
  createBenachrichtigungen,
  createBenachrichtigungenStore,
  createVapidLeser,
  createWebPushSender,
  registriereVerlaufAufraeumen,
} from './benachrichtigungen';
import { createKalenderStore } from './kalender';
import {
  createFreigabenStore,
  createOneDrive,
  createOneDriveStore,
  OneDriveZugangSchema,
  type OneDriveZugang,
  createOrdnerCacheStore,
  registriereOneDriveAufgaben,
} from './onedrive';
import { registriereKalenderAufgaben } from './kalenderBenachrichtigungen';
import { registriereGeburtstagAufgaben } from './geburtstagBenachrichtigungen';
import { registriereKontingentAufgaben } from './kontingentBenachrichtigungen';
import { registriereKalenderSerien } from './kalenderSerien';
import { createSecretLeser } from './secrets';
import { createPartyMail } from './partymail';
import { createRechnungsMail } from './rechnungsmail';
import { rechnungsmailJob } from './rechnungsmailJob';
import { createMailAbrufStore, RECHNUNGSMAIL_ABRUF_ID } from './mailAbrufStand';
import { mailJob as mailJobAusfuehren } from './privatpartyMail';
import { createPrivatpartysStore } from './privatpartys';
import { createSchulungenStore } from './schulungen';
import { createSchluesselStore } from './schluessel';
import { createSchluesselAnfragenStore } from './schluesselAnfragen';
import { registriereSchluesselAufgaben } from './schluesselBenachrichtigungen';
import { createThemenStore } from './themen';
import { createTodosStore } from './todos';
import { createAnleitungenStore } from './anleitungen';
import { createAnleitungsbilder } from './anleitungsbilder';
import { createFeedbackStore } from './feedback';
import { createFeedbackbilder } from './feedbackBilder';
import { createMonitorStore } from './monitor';
import { createMonitorbilder } from './monitorBilder';
import { registriereTodoAufgaben } from './todoBenachrichtigungen';
import { ladeKontext } from './umfrageAnsicht';
import { registriereUmfrageAufgaben } from './umfrageBenachrichtigungen';
import { createProtokolleStore } from './protokolle';
import { createTrichterStore } from './trichter';
import { createLagerAbgleichStore } from './lagerAbgleich';
import { finanzExport } from './finanzExport';
import { exporteAusfuehren, schulungExport } from './schulungExport';
import { registriereSchulungAufgaben, schulungSofortPush } from './schulungBenachrichtigungen';
import { datenexportMitBelegdateien } from './finanzenDatenexportJob';
import { sumupAbrufen } from './finanzenSumupJob';
import { createSumup, createSumupSecretLeser } from './sumup';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import type { DatenexportAuftrag } from '@c4/shared';
import { createFinanzenStore } from './finanzen';
import { createBuchStore } from './buch';
import { createKontingentStore } from './kontingente';
import { createUmfragenStore } from './umfragen';
import { createWarenStore } from './waren';
import { createProfilbilder } from './profilbilder';
import { createFinanzarchiv, finanzarchivNichtEingerichtet } from './finanzarchiv';
import { createProtokollbilder } from './protokollbilder';
import { createProtokollArchivStore, createProtokollArchivDateien } from './protokollArchiv';
import { createProtokollSuche, createSuchindexDatei } from './protokollSuche';
import { createAngebotStore } from './angebote';
import { angeboteAbrufen } from './angeboteJob';
import { createGlobus } from './angebote/globus';
import { createHit } from './angebote/hit';
import { createKaufland } from './angebote/kaufland';
import { createSelgros } from './angebote/selgros';

/**
 * Wires the real AWS-backed dependencies. Shared by the Lambda and the local server; `verifyToken`
 * only replaces the token check for the statement measurement (`db/statements-cli.ts`).
 */
export function createProduction(optionen: { verifyToken?: TokenVerifier } = {}) {
  const config = loadConfig();
  const pool = createPool(config);
  const db = createDb(pool);
  const kalender = createKalenderStore(db);
  const pushStore = createBenachrichtigungenStore(
    db,
    createVapidLeser(config.secretsArn, config.region),
  );
  const benachrichtigungen = createBenachrichtigungen({
    store: pushStore,
    // VAPID subject: the app's address (a mailto: or https: URL is required by the push services).
    sender: createWebPushSender(pushStore, config.appUrl ?? 'https://www.c4-leipzig.de'),
  });
  // Features register their job tasks here (see docs/benachrichtigungen.md).
  registriereVerlaufAufraeumen(benachrichtigungen);
  registriereKalenderAufgaben(benachrichtigungen, kalender);
  registriereKalenderSerien(benachrichtigungen, kalender);
  const userAdmin = createCognitoUserAdmin(config.userPoolId, config.region);
  const mitglieder = createMitgliederStore(db);
  registriereGeburtstagAufgaben(benachrichtigungen, mitglieder, userAdmin);
  const schluessel = createSchluesselStore(db);
  const schluesselAnfragen = createSchluesselAnfragenStore(db);
  registriereSchluesselAufgaben(benachrichtigungen, {
    schluessel,
    anfragen: schluesselAnfragen,
    mitglieder,
    userAdmin,
  });
  const posten = createPostenStore(db);
  const rechteUeberlassungen = createRechteUeberlassungenStore(db);
  const kontingente = createKontingentStore(db);
  registriereKontingentAufgaben(benachrichtigungen, {
    kalender,
    kontingente,
    posten,
    rechteUeberlassungen,
    userAdmin,
    namen: async (subs) => {
      const [rows, konten] = await Promise.all([mitglieder.alle(), userAdmin.konten()]);
      return new Map(
        subs.map((sub) => {
          const zeile = rows.find((r) => r.sub === sub);
          return [
            sub,
            konten.get(sub)?.username || `${zeile?.vorname ?? ''} ${zeile?.nachname ?? ''}`.trim(),
          ];
        }),
      );
    },
  });
  const themen = createThemenStore(db);
  const todos = createTodosStore(db);
  registriereTodoAufgaben(benachrichtigungen, todos);
  const umfragen = createUmfragenStore(db);
  registriereUmfrageAufgaben(benachrichtigungen, umfragen, (jetzt) =>
    ladeKontext({ mitglieder, userAdmin, posten }, jetzt),
  );
  const onedrive = createOneDrive({
    store: createOneDriveStore(db),
    zugang: createSecretLeser<OneDriveZugang>(
      config.secretsArn,
      config.region,
      OneDriveZugangSchema,
      'OneDrive',
      'onedrive',
    ),
  });
  const freigaben = createFreigabenStore(db);
  const ordnerCache = createOrdnerCacheStore(db);
  registriereOneDriveAufgaben(benachrichtigungen, onedrive, { onedrive, ordnerCache, freigaben });
  const partymail = createPartyMail({
    region: config.region,
    ...(config.secretsArn && { secretArn: config.secretsArn }),
  });
  const rechnungsmail = createRechnungsMail({
    region: config.region,
    ...(config.secretsArn && { secretArn: config.secretsArn }),
  });
  const rechnungsmailStand = createMailAbrufStore(db, RECHNUNGSMAIL_ABRUF_ID);
  const privatpartys = createPrivatpartysStore(db);
  const schulungen = createSchulungenStore(db);
  registriereSchulungAufgaben(benachrichtigungen, {
    benachrichtigungen,
    store: schulungen,
    namen: async (subs) => {
      const [rows, konten] = await Promise.all([mitglieder.alle(), userAdmin.konten()]);
      return new Map(
        subs.map((sub) => {
          const zeile = rows.find((r) => r.sub === sub);
          return [
            sub,
            konten.get(sub)?.username ?? (zeile ? `${zeile.vorname} ${zeile.nachname}` : sub),
          ];
        }),
      );
    },
    posten,
    rechteUeberlassungen,
    userAdmin,
  });
  const pingDb = async () => {
    await pool.query('select 1');
  };
  const finanzen = createFinanzenStore(db);
  const sumupSecret = createSumupSecretLeser(config.secretsArn, config.region);
  const sumupJob = sumupAbrufen({
    secret: sumupSecret,
    api: (secret) => createSumup(secret),
    store: finanzen,
  });
  const finanzarchiv = config.finanzarchivBucket
    ? createFinanzarchiv(config.finanzarchivBucket, config.region)
    : finanzarchivNichtEingerichtet;
  /** Display name of a member for texts in exports. */
  const erstellerName = async (sub: string) => {
    const [rows, konten] = await Promise.all([mitglieder.alle(), userAdmin.konten()]);
    const zeile = rows.find((r) => r.sub === sub);
    return konten.get(sub)?.username ?? (zeile ? `${zeile.vorname} ${zeile.nachname}` : sub);
  };
  const rechnungsmailAbrufen = (jetzt: Date) =>
    rechnungsmailJob(
      {
        rechnungsmail,
        belege: finanzen,
        finanzarchiv,
        abrufStand: rechnungsmailStand,
        benachrichtigungen,
        posten,
        rechteUeberlassungen,
        userAdmin,
      },
      jetzt,
    );
  const datenexportJob = (auftrag: DatenexportAuftrag) =>
    datenexportMitBelegdateien(
      { store: finanzen, archiv: finanzarchiv, benachrichtigungen, erstellerName },
      auftrag,
      new Date(),
    );
  const lambdaName = process.env.AWS_LAMBDA_FUNCTION_NAME;
  const lambdaClient = lambdaName ? new LambdaClient({ region: config.region }) : undefined;
  /**
   * In Lambda: asynchronous self-invoke (`Event`, no retries), the job runs in its own invocation
   * (see `lambda.ts`). Locally (no Lambda environment): the job runs in the background of this process.
   */
  const datenexportStarten = async (auftrag: DatenexportAuftrag) => {
    if (!lambdaClient) {
      void datenexportJob(auftrag);
      return;
    }
    await lambdaClient.send(
      new InvokeCommand({
        FunctionName: lambdaName,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify(auftrag)),
      }),
    );
  };
  const protokolleStore = createProtokolleStore(db);
  const protokollArchiv = createProtokollArchivStore(db);
  /** Asynchronous self-invoke (`{ c4: 'suchindex' }`, see `lambda.ts`); locally the default runs it in the background of this process. */
  const protokollSuche = createProtokollSuche({
    protokolle: protokolleStore,
    archiv: protokollArchiv,
    kalender,
    namen: async () => {
      const [rows, konten] = await Promise.all([mitglieder.alle(), userAdmin.konten()]);
      return Object.fromEntries(
        rows.map((r) => [
          r.sub,
          konten.get(r.sub)?.username ?? `${r.vorname} ${r.nachname}`.trim(),
        ]),
      );
    },
    indexDatei: createSuchindexDatei(config.profilbildBucket, config.region),
    ...(lambdaClient && {
      anstossen: async () => {
        await lambdaClient.send(
          new InvokeCommand({
            FunctionName: lambdaName,
            InvocationType: 'Event',
            Payload: Buffer.from(JSON.stringify({ c4: 'suchindex' })),
          }),
        );
      },
    }),
  });
  const angebote = createAngebotStore(db);
  const angeboteJob = angeboteAbrufen({
    clients: {
      selgros: createSelgros(),
      globus: createGlobus(),
      kaufland: createKaufland(),
      hit: createHit(),
    },
    store: angebote,
  });
  /**
   * Starts the offer fetch asynchronously (`{ c4: 'angebote-job' }`, see `lambda.ts`); locally the job runs
   * in the background of this process.
   */
  const angeboteAbrufStarten = async () => {
    if (!lambdaClient) {
      void angeboteJob();
      return;
    }
    await lambdaClient.send(
      new InvokeCommand({
        FunctionName: lambdaName,
        InvocationType: 'Event',
        Payload: Buffer.from(JSON.stringify({ c4: 'angebote-job' })),
      }),
    );
  };
  const app = createApp({
    verifyToken: optionen.verifyToken ?? createCognitoVerifier(config),
    userAdmin,
    emailAenderung: createCognitoEmailAenderung(config.region),
    passwortaenderung: createCognitoPasswortaenderung(config.region),
    passkeys: createCognitoPasskeys(config.region),
    mitglieder,
    posten,
    rechteUeberlassungen,
    waren: createWarenStore(db),
    inventar: createInventarStore(db),
    kalender,
    schluessel,
    schluesselAnfragen,
    themen,
    todos,
    anleitungen: createAnleitungenStore(db),
    anleitungsbilder: createAnleitungsbilder(config.profilbildBucket, config.region),
    feedback: createFeedbackStore(db),
    feedbackbilder: createFeedbackbilder(config.profilbildBucket, config.region),
    monitor: createMonitorStore(db),
    monitorbilder: createMonitorbilder(config.profilbildBucket, config.region),
    umfragen,
    trichter: createTrichterStore(db),
    lagerAbgleich: createLagerAbgleichStore(db),
    finanzen,
    buch: createBuchStore(db),
    kontingente,
    protokolle: protokolleStore,
    privatpartys,
    schulungen,
    schulungNachAbschluss: (e) => schulungSofortPush(benachrichtigungen, e),
    partymail,
    rechnungsmail,
    rechnungsmailStand,
    rechnungsmailAbrufen,
    benachrichtigungen,
    onedrive,
    freigaben,
    ordnerCache,
    ...(config.appUrl && { appUrl: config.appUrl }),
    ...(config.umgebung && { umgebung: config.umgebung }),
    profilbilder: createProfilbilder(config.profilbildBucket, config.region),
    protokollbilder: createProtokollbilder(config.profilbildBucket, config.region),
    protokollArchiv,
    protokollArchivDateien: createProtokollArchivDateien(config.profilbildBucket, config.region),
    protokollSuche,
    finanzarchiv,
    datenexportStarten,
    sumupAbrufen: sumupJob,
    angebote,
    angeboteAbrufStarten,
    pingDb,
  });
  return {
    app,
    pingDb,
    /** Daily archive export: Finanzen and Schulungen as two independent steps. */
    finanzExportJob: (jetzt: Date) =>
      exporteAusfuehren({
        finanzen: () =>
          finanzExport(
            {
              store: finanzen,
              archiv: finanzarchiv,
              benachrichtigungen,
              posten,
              rechteUeberlassungen,
              userAdmin,
            },
            jetzt,
          ),
        schulungen: () => schulungExport({ store: schulungen, archiv: finanzarchiv }, jetzt),
      }),
    datenexportJob,
    /** Full rebuild of the minutes search index (nightly schedule and self-invoke). */
    suchindexJob: async (jetzt: Date) => ({
      ok: true,
      geschrieben: await protokollSuche.neuAufbauen(jetzt),
    }),
    protokollSuche,
    sumupJob,
    angeboteJob,
    pushJob: (jetzt: Date, nachAufgabe?: (name: string) => void) =>
      benachrichtigungen.pushJob(jetzt, nachAufgabe),
    rechnungsmailJob: rechnungsmailAbrufen,
    mailJob: (jetzt: Date) =>
      mailJobAusfuehren(
        { partymail, privatpartys, benachrichtigungen, posten, rechteUeberlassungen, userAdmin },
        jetzt,
      ),
  };
}

export const createProductionApp = () => createProduction().app;
