// Project size metrics. `pnpm stats` prints them, `pnpm stats --speichern` records them in docs/statistik.md.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import console from 'node:console';
import process from 'node:process';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const files = git('ls-files').split('\n');
const read = (f) => readFileSync(f, 'utf8');
const lines = (list) => list.reduce((n, f) => n + read(f).split('\n').length, 0);
const count = (list, re) => list.reduce((n, f) => n + (read(f).match(re)?.length ?? 0), 0);

const ts = files.filter((f) => /\.tsx?$/.test(f));
const isE2e = (f) => f.startsWith('packages/e2e/');
const isTest = (f) => /\.(test|spec)\.tsx?$/.test(f) && !isE2e(f);
const e2e = ts.filter(isE2e);
const testCase = /^\s*(it|test)(\.each|\.skip|\.only)?[(`]/gm;
const code = (pkg) => lines(ts.filter((f) => f.startsWith(`packages/${pkg}/`) && !isTest(f)));
const upMigrations = files.filter(
  (f) =>
    f.startsWith('packages/api/src/db/migrations/') &&
    f.endsWith('.sql') &&
    !f.endsWith('.down.sql'),
);

const s = {
  web: code('web'),
  api: code('api'),
  shared: code('shared'),
  unitTests: lines(ts.filter(isTest)),
  e2eTests: lines(e2e),
  endpunkte: count(
    ts.filter((f) => f.startsWith('packages/api/src/routes/') && !isTest(f)),
    /\.(get|post|put|patch|delete)\(\s*['"`]\//g,
  ),
  seiten: count(
    ts.filter((f) => f.startsWith('packages/web/src/') && !isTest(f)),
    /<Route\s+path="(?!\*)/g,
  ),
  tabellen: count(upMigrations, /create table/gi) - count(upMigrations, /drop table/gi),
  migrationen: upMigrations.length,
  unitFaelle: count(ts.filter(isTest), testCase),
  e2eFaelle: count(e2e, testCase),
  doku: lines(files.filter((f) => f.startsWith('docs/') && f.endsWith('.md'))),
};
s.code = s.web + s.api + s.shared;

const spalten = [
  ['Datum', () => new Date().toISOString().slice(0, 10)],
  ['Commit', () => git('rev-parse', '--short', 'HEAD')],
  ['Code', () => s.code],
  ['web', () => s.web],
  ['api', () => s.api],
  ['shared', () => s.shared],
  ['Unit-Tests', () => s.unitTests],
  ['Unit-Testfälle', () => s.unitFaelle],
  ['E2E-Tests', () => s.e2eTests],
  ['E2E-Testfälle', () => s.e2eFaelle],
  ['API-Endpunkte', () => s.endpunkte],
  ['Seiten-Routen', () => s.seiten],
  ['Tabellen', () => s.tabellen],
  ['Migrationen', () => s.migrationen],
  ['Doku-Zeilen', () => s.doku],
];
const zeile = `| ${spalten.map(([, v]) => v()).join(' | ')} |`;

if (!process.argv.includes('--speichern')) {
  console.table(Object.fromEntries(spalten.map(([k, v]) => [k, v()])));
  process.exit(0);
}

const datei = 'docs/statistik.md';
const inhalt = read(datei).trimEnd().split('\n');
const datum = zeile.split(' | ')[0];
// One row per day: a later run on the same day replaces it.
const ohneHeute = inhalt.filter((l) => !l.startsWith(datum + ' |'));
writeFileSync(datei, [...ohneHeute, zeile].join('\n') + '\n');
execFileSync('pnpm', ['exec', 'prettier', '--write', datei], { stdio: 'ignore' });
console.log(`${datei}: ${zeile}`);
