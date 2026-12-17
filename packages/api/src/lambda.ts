import { handle } from '@hono/aws-lambda';
import type { DatenexportAuftrag } from '@c4/shared';
import { createProduction } from './bootstrap';

const {
  app,
  pushJob,
  mailJob,
  rechnungsmailJob,
  finanzExportJob,
  datenexportJob,
  suchindexJob,
  sumupJob,
  angeboteJob,
  pingDb,
} = createProduction();
const httpHandler = handle(app);

/**
 * Invoked by API Gateway (HTTP) and by the EventBridge schedule (`{ "c4": "push-job" }`, every
 * 5 minutes, see docs/benachrichtigungen.md) and `{ "c4": "mail-job" }` (every 2 minutes, Party-Mail) and `{ "c4": "rechnungsmail-job" }` (every 5 minutes, Rechnungs-Mail inbox into the Posteingang of the Belege) and `{ "c4": "finanz-export" }` (daily, Finanzarchiv and Schulungen archive, two independent steps; the result lists both) and `{ "c4": "sumup-job" }` (hourly, SumUp transactions and payouts).
 * `{ "c4": "datenexport", id, von, bis, sub }` is the asynchronous Datenexport with Beleg files (self-invoke from the API).
 * `{ "c4": "suchindex" }` rebuilds the minutes search index (nightly at 03:30, and as self-invoke after changes to closed minutes).
 * `{ "c4": "angebote-job" }` fetches the market offers (daily at 06:00 Berlin, and as self-invoke from the "Jetzt abrufen" button, see docs/angebote.md).
 * `{ "c4": "health" }` checks the database (deploy smoke test, `aws lambda invoke`); it throws when the DB is down.
 */
export const handler = async (event: unknown, context: unknown): Promise<unknown> => {
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'push-job'
  ) {
    await pushJob(new Date());
    return { ok: true };
  }
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'mail-job'
  ) {
    return { ok: true, ...(await mailJob(new Date())) };
  }
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'rechnungsmail-job'
  ) {
    return { ok: true, ...(await rechnungsmailJob(new Date())) };
  }
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'finanz-export'
  ) {
    return await finanzExportJob(new Date());
  }
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'sumup-job'
  ) {
    return { ok: true, ...(await sumupJob(new Date())) };
  }
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'datenexport'
  ) {
    return await datenexportJob(event as DatenexportAuftrag);
  }
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'suchindex'
  ) {
    return await suchindexJob(new Date());
  }
  if (
    typeof event === 'object' &&
    event !== null &&
    (event as { c4?: unknown }).c4 === 'angebote-job'
  ) {
    return await angeboteJob();
  }
  if (typeof event === 'object' && event !== null && (event as { c4?: unknown }).c4 === 'health') {
    await pingDb();
    return { ok: true };
  }
  return (httpHandler as (e: unknown, c: unknown) => Promise<unknown>)(event, context);
};
