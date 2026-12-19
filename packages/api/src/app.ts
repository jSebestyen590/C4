import { Hono } from 'hono';
import type { DatenexportAuftrag, SumupAbrufErgebnis } from '@c4/shared';
import { istDatenAbweichung, istKonflikt } from './db/wiederholung';
import { HTTPException } from 'hono/http-exception';
import { type UserAdmin } from './admin';
import { type EmailAenderung } from './emailaenderung';
import { type Passwortaenderung } from './passwortaenderung';
import { type Passkeys } from './passkeys';
import { type PostenStore } from './posten';
import { type RechteUeberlassungenStore } from './rechteUeberlassungen';
import { rechteUeberlassungenRoutes } from './routes/rechteUeberlassungen';
import { type KalenderStore } from './kalender';
import { type Benachrichtigungen } from './benachrichtigungen';
import { type PartyMail } from './partymailTypen';
import type { MailAbrufStore } from './mailAbrufStand';
import type { RechnungsMail } from './rechnungsmailTypen';
import type { RechnungsmailJobErgebnis } from './rechnungsmailJob';
import { type PrivatpartysStore } from './privatpartys';
import { type AbschlussErgebnis, type SchulungenStore } from './schulungen';
import { type FreigabenStore, type OneDrive, type OrdnerCacheStore } from './onedrive';
import { type WarenStore } from './waren';
import { type InventarStore } from './inventar';
import { type ThemenStore } from './themen';
import { type TodosStore } from './todos';
import { type AnleitungenStore } from './anleitungen';
import { type Anleitungsbilder } from './anleitungsbilder';
import { type FeedbackStore } from './feedback';
import { type MonitorStore } from './monitor';
import { type Monitorbilder } from './monitorBilder';
import { type Feedbackbilder } from './feedbackBilder';
import { type SchluesselStore } from './schluessel';
import { type SchluesselAnfragenStore } from './schluesselAnfragen';
import { type TrichterStore } from './trichter';
import { type LagerAbgleichStore } from './lagerAbgleich';
import { type FinanzenStore } from './finanzen';
import { type BuchStore } from './buch';
import { type KontingentStore } from './kontingente';
import { type AngebotStore } from './angebote';
import { type ProtokollStore } from './protokolle';
import { type UmfragenStore } from './umfragen';
import { type MitgliederStore } from './mitglieder';
import { type Profilbilder } from './profilbilder';
import { type Finanzarchiv } from './finanzarchiv';
import { type Protokollbilder } from './protokollbilder';
import { type ProtokollArchivStore, type ProtokollArchivDateien } from './protokollArchiv';
import { type ProtokollSuche } from './protokollSuche';
import { DEAKTIVIERT, type AuthEnv, type TokenVerifier } from './auth';
import { baueKontext } from './routes/kontext';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';
import { mitgliederRoutes } from './routes/mitglieder';
import { adminRoutes } from './routes/admin';
import { postenRoutes } from './routes/posten';
import { schluesselRoutes } from './routes/schluessel';
import { privatpartysRoutes } from './routes/privatpartys';
import { schulungenRoutes } from './routes/schulungen';
import { themenRoutes } from './routes/themen';
import { todosRoutes } from './routes/todos';
import { anleitungenRoutes } from './routes/anleitungen';
import { feedbackRoutes } from './routes/feedback';
import { monitorRoutes } from './routes/monitor';
import { protokolleRoutes } from './routes/protokolle';
import { trichterRoutes } from './routes/trichter';
import { finanzenRoutes } from './routes/finanzen';
import { finanzenRechnungenRoutes } from './routes/finanzenRechnungen';
import { finanzenAuswertungenRoutes } from './routes/finanzenAuswertungen';
import { finanzenSumupRoutes } from './routes/finanzenSumup';
import { lagerAbgleichRoutes } from './routes/lagerAbgleich';
import { buchRoutes } from './routes/buch';
import { kontingenteRoutes } from './routes/kontingente';
import { angeboteRoutes } from './routes/angebote';
import { umfragenRoutes } from './routes/umfragen';
import { warenRoutes } from './routes/waren';
import { inventarRoutes } from './routes/inventar';
import { kalenderRoutes } from './routes/kalender';
import { bilderRoutes } from './routes/bilder';
import { vcardRoutes } from './routes/vcard';
import { pushRoutes } from './routes/push';
import { benachrichtigungenRoutes } from './routes/benachrichtigungen';

export interface AppDeps {
  verifyToken: TokenVerifier;
  userAdmin: UserAdmin;
  emailAenderung: EmailAenderung;
  passwortaenderung: Passwortaenderung;
  passkeys: Passkeys;
  mitglieder: MitgliederStore;
  posten: PostenStore;
  /** Rights passed on between members; part of the effective permissions. */
  rechteUeberlassungen: RechteUeberlassungenStore;
  waren: WarenStore;
  inventar: InventarStore;
  kalender: KalenderStore;
  schluessel: SchluesselStore;
  schluesselAnfragen: SchluesselAnfragenStore;
  themen: ThemenStore;
  todos: TodosStore;
  anleitungen: AnleitungenStore;
  anleitungsbilder: Anleitungsbilder;
  feedback: FeedbackStore;
  feedbackbilder: Feedbackbilder;
  monitor: MonitorStore;
  monitorbilder: Monitorbilder;
  umfragen: UmfragenStore;
  trichter: TrichterStore;
  lagerAbgleich: LagerAbgleichStore;
  finanzen: FinanzenStore;
  buch: BuchStore;
  kontingente: KontingentStore;
  protokolle: ProtokollStore;
  privatpartys: PrivatpartysStore;
  schulungen: SchulungenStore;
  /**
   * Called (best effort) after an Abschluss or Nachtrag of a Schulung-Termin, e.g. to push the
   * participants the request to confirm. Left out = nothing happens.
   */
  schulungNachAbschluss?: (ergebnis: AbschlussErgebnis) => Promise<void>;
  /** The Party-Mail mailbox (IMAP/SMTP); `eingerichtet()` is false without the secret. */
  partymail: PartyMail;
  /** The Rechnungs-Mail mailbox (IMAP); `eingerichtet()` is false without the secret. */
  rechnungsmail: RechnungsMail;
  /** Status and lease of the Rechnungs-Mail job (table `mail_abruf`, row `rechnungsmail`). */
  rechnungsmailStand: MailAbrufStore;
  /** Fetches the Rechnungs-Mail inbox now (the same job the schedule runs). */
  rechnungsmailAbrufen: (jetzt: Date) => Promise<RechnungsmailJobErgebnis>;
  benachrichtigungen: Benachrichtigungen;
  onedrive: OneDrive;
  /** Cache of the anonymous sharing links of the photo folders. */
  freigaben: FreigabenStore;
  /** Last snapshot of the folder list, shown at once while the live list loads. */
  ordnerCache: OrdnerCacheStore;
  /** Public origin of the web app (`https://c4.example`) for links in the calendar feed; none = no links. */
  appUrl?: string;
  /** Deployment environment (`dev` | `prod`); unset = local. Only `prod` sends Rechnungs-Mails to real addresses. */
  umgebung?: string;
  profilbilder: Profilbilder;
  protokollbilder: Protokollbilder;
  protokollArchiv: ProtokollArchivStore;
  protokollArchivDateien: ProtokollArchivDateien;
  protokollSuche: ProtokollSuche;
  /** Archive bucket of the Finanzen (Beleg files, exports). */
  finanzarchiv: Finanzarchiv;
  /**
   * Starts the asynchronous Datenexport with Beleg files (Lambda self-invoke; locally the job runs
   * in the background of the same process). Rejects when it cannot be started.
   */
  datenexportStarten: (auftrag: DatenexportAuftrag) => Promise<void>;
  /** Fetches the new SumUp transactions and payouts (the same job the schedule runs). */
  sumupAbrufen: (jetzt: Date) => Promise<SumupAbrufErgebnis>;
  /** Angebote der Märkte (docs/plans/angebote.md). */
  angebote: AngebotStore;
  /** Starts the offer fetch asynchronously (Lambda self-invoke; locally in the background). */
  angeboteAbrufStarten: () => Promise<void>;
  /** Resolves when the database answers `select 1`. */
  pingDb: () => Promise<void>;
  /** TTL of the auth cache in ms (default 30 s; 0 = off). */
  authCacheTtlMs?: number;
}

/** Routes without a login: health, calendar feed, vCard and the monitor display (the token is part of the path). */
export const OEFFENTLICH = [
  '/api/health',
  '/api/kalender/feed/',
  '/api/vcard/',
  '/api/monitor/anzeige/',
];

export function createApp(deps: AppDeps) {
  const ctx = baueKontext(deps);
  return (
    new Hono<AuthEnv>()
      .basePath('/api')
      // Default deny: every route needs a valid token unless it is on `OEFFENTLICH`. The per-route `auth`
      // stays in place for the typed client and skips itself once this guard has authenticated the request.
      .use('*', async (c, next) => {
        const pfad = c.req.path;
        if (OEFFENTLICH.some((p) => pfad === p || (p.endsWith('/') && pfad.startsWith(p)))) {
          return next();
        }
        return ctx.auth(c, next);
      })
      // Rights, Posten, status and deactivation only change through writing requests: drop the cached
      // profiles and rights afterwards (also when the request failed half-way).
      .use('*', async (c, next) => {
        try {
          await next();
        } finally {
          if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) ctx.authCacheLeeren();
        }
      })
      .route('/', healthRoutes())
      .route('/', meRoutes(ctx))
      .route('/', mitgliederRoutes(ctx))
      .route('/', adminRoutes(ctx))
      .route('/', postenRoutes(ctx))
      .route('/', rechteUeberlassungenRoutes(ctx))
      .route('/', schluesselRoutes(ctx))
      .route('/', privatpartysRoutes(ctx))
      .route('/', schulungenRoutes(ctx))
      .route('/', todosRoutes(ctx))
      .route('/', anleitungenRoutes(ctx))
      .route('/', themenRoutes(ctx))
      .route('/', feedbackRoutes(ctx))
      .route('/', monitorRoutes(ctx))
      .route('/', protokolleRoutes(ctx))
      .route('/', trichterRoutes(ctx))
      .route('/', finanzenRoutes(ctx))
      .route('/', finanzenRechnungenRoutes(ctx))
      .route('/', finanzenSumupRoutes(ctx))
      .route('/', finanzenAuswertungenRoutes(ctx))
      .route('/', lagerAbgleichRoutes(ctx))
      .route('/', buchRoutes(ctx))
      .route('/', kontingenteRoutes(ctx))
      .route('/', angeboteRoutes(ctx))
      .route('/', umfragenRoutes(ctx))
      .route('/', warenRoutes(ctx))
      .route('/', inventarRoutes(ctx))
      .route('/', kalenderRoutes(ctx))
      .route('/', bilderRoutes(ctx))
      .route('/', vcardRoutes(ctx))
      .route('/', pushRoutes(ctx))
      .route('/', benachrichtigungenRoutes(ctx))
      .onError((err, c) => {
        if (err instanceof HTTPException) {
          if (err.cause === DEAKTIVIERT) {
            return c.json({ error: err.message, deaktiviert: true }, err.status);
          }
          const feld = (err.cause as { feld?: unknown } | undefined)?.feld;
          if (typeof feld === 'string') return c.json({ error: err.message, feld }, err.status);
          return c.json({ error: err.message }, err.status);
        }
        console.error(err);
        if (istKonflikt(err)) {
          return c.json(
            { error: 'Jemand anderes hat gerade dasselbe geändert. Bitte versuch es noch einmal.' },
            409,
          );
        }
        if (istDatenAbweichung(err)) {
          return c.json(
            {
              error:
                'Das passt nicht mehr zum aktuellen Stand. Bitte lade die Seite neu und versuch es noch einmal.',
            },
            409,
          );
        }
        return c.json({ error: 'Internal server error' }, 500);
      })
  );
}
export type AppType = ReturnType<typeof createApp>;
