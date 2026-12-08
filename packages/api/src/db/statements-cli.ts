/**
 * Counts the SQL statements (incl. BEGIN/COMMIT) of a push job run or of API requests against the
 * database in `.env.local` (usually dev, `pnpm dev:env`). Read-only apart from what the push job
 * itself writes; see docs/datenbank.md ("Statements messen").
 *
 *   pnpm db:statements push [--details]
 *   pnpm db:statements requests /api/me,/api/mitglieder [--benutzer Testuser2] [--details]
 */
import pg from 'pg';
import { createCognitoUserAdmin } from '../admin';
import { createProduction } from '../bootstrap';
import { loadConfig } from '../config';

const log: string[] = [];
let zaehlen = false;
const query = pg.Client.prototype.query;
// Every statement goes through a pooled client, also those of `pool.query` and transactions.
pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) {
  if (zaehlen) {
    const sql = args[0] as string | { text: string };
    log.push((typeof sql === 'string' ? sql : sql.text).replace(/\s+/g, ' ').slice(0, 140));
  }
  return (query as (...a: unknown[]) => unknown).apply(this, args);
} as typeof query;

const [modus, ...rest] = process.argv.slice(2);
const details = rest.includes('--details');
const option = (name: string) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};

/** Counts what `arbeit` runs; with `--details` the statements grouped by text, most frequent first. */
async function messen(titel: string, arbeit: () => Promise<unknown>): Promise<void> {
  log.length = 0;
  zaehlen = true;
  try {
    await arbeit();
  } finally {
    zaehlen = false;
  }
  console.log(`${titel}: ${log.length}`);
  if (!details) return;
  const gruppen = new Map<string, number>();
  for (const s of log) gruppen.set(s, (gruppen.get(s) ?? 0) + 1);
  for (const [s, n] of [...gruppen].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)} ${s}`);
  }
}

if (modus === 'push') {
  const p = createProduction();
  // Two runs: the second shows the idle state (dedupe keys claimed, in-process markers set).
  for (const lauf of [1, 2]) {
    const proAufgabe: string[] = [];
    let vorher = 0;
    await messen(`Push-Job-Lauf ${lauf}`, () =>
      p.pushJob(new Date(), (name) => {
        proAufgabe.push(`${name}=${log.length - vorher}`);
        vorher = log.length;
      }),
    );
    console.log(`  ${proAufgabe.join(' ')}`);
  }
} else if (modus === 'requests' && rest[0] && !rest[0].startsWith('--')) {
  const config = loadConfig();
  const userAdmin = createCognitoUserAdmin(config.userPoolId, config.region);
  const benutzer = option('--benutzer') ?? 'Testuser2';
  const konto = [...(await userAdmin.konten()).values()].find(
    (k) => k.username?.toLowerCase() === benutzer.toLowerCase(),
  );
  if (!konto) throw new Error(`Kein Konto mit Username ${benutzer}`);
  const groups = (await userAdmin.rollen()).get(konto.sub) ?? [];
  // The token check is skipped: every request acts as this member with their real groups.
  const { app } = createProduction({
    verifyToken: async () => ({ sub: konto.sub, username: konto.kontoName, groups }),
  });
  console.log('Der erste Request lädt Profil und Rechte (Auth), folgende nutzen den Cache.');
  for (const pfad of rest[0].split(',')) {
    let status = 0;
    await messen(pfad, async () => {
      status = (await app.request(pfad, { headers: { authorization: 'Bearer messung' } })).status;
    });
    if (status !== 200) console.log(`  Status ${status}`);
  }
} else {
  console.error(
    'Aufruf: db:statements push | requests <pfad,pfad,...> [--benutzer Name] [--details]',
  );
  process.exitCode = 1;
}
// The pool and the AWS clients keep the process alive.
process.exit();
