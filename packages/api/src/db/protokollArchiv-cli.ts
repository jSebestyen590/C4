/**
 * Import of the old minutes PDFs into the archive (see docs/plans/protokoll-suche.md, docs/protokolle.md).
 * Environment from `.env.local` (`pnpm dev:env` for dev). Relative paths refer to the directory the
 * command was started in.
 *
 *   pnpm protokolle:archiv lesen <ordner> [--manifest archiv.csv]
 *     Reads all *.pdf below <ordner> (SHA-256, pages, text per page), writes the manifest CSV
 *     (`;`-separated, UTF-8 with BOM) and the text cache `<manifest>.texte/<sha256>.json`. Suggests
 *     date, kind and title. The comparison with the database is skipped when it is not reachable
 *     or the table is missing.
 *
 *   (check and correct the CSV, delete rows that must not be imported; `datei` is relative to the CSV)
 *
 *   pnpm protokolle:archiv importieren --manifest archiv.csv [--trockenlauf] [--ohne-text]
 *     Validates ALL rows first (nothing is written on an error). Then, per file: upload to S3, then
 *     store entry plus page texts. Known SHA-256 values are skipped, so it can be interrupted and
 *     repeated. At the end the search index is rebuilt. Asks "Nach <env> importieren? (j/N)" first
 *     (not with --trockenlauf).
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { loadConfig, type Config } from '../config';
import {
  createProtokollArchivDateien,
  createProtokollArchivStore,
  protokollArchivSchluessel,
  ProtokollArchivExistiert,
  type ProtokollArchivStore,
} from '../protokollArchiv';
import {
  artVorschlag,
  csvLesen,
  csvSchreiben,
  datumVorschlag,
  titelVorschlag,
  zeilenPruefen,
  type ManifestZeile,
} from '../protokollArchivImport';
import { createSuchindexDatei } from '../protokollSuche';
import { createDb, createPool } from './client';

const basisVerzeichnis = process.env['INIT_CWD'] ?? process.cwd();
const pfad = (p: string): string => resolve(basisVerzeichnis, p);
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

function fehlerUndEnde(meldung: string): never {
  console.error(meldung);
  process.exit(1);
}

// ---------------------------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------------------------

const [befehl, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--') && !a.startsWith('--manifest')));
const manifestIndex = rest.findIndex((a) => a === '--manifest' || a.startsWith('--manifest='));
let manifestArg = 'archiv.csv';
if (manifestIndex >= 0) {
  const a = rest[manifestIndex]!;
  const wert = a.includes('=') ? a.slice(a.indexOf('=') + 1) : rest[manifestIndex + 1];
  if (!wert) fehlerUndEnde('--manifest braucht einen Dateinamen.');
  manifestArg = wert;
}
const positional = rest.filter(
  (a, i) =>
    !a.startsWith('--') &&
    !(manifestIndex >= 0 && i === manifestIndex + 1 && !rest[manifestIndex]!.includes('=')),
);
const manifestPfad = pfad(manifestArg);
const cacheVerzeichnis = `${manifestPfad}.texte`;

// ---------------------------------------------------------------------------------------------
// Database / S3 (optional for `lesen` and `--trockenlauf`)
// ---------------------------------------------------------------------------------------------

interface Umgebung {
  config: Config;
  pool: ReturnType<typeof createPool>;
  store: ProtokollArchivStore;
}

function umgebungOeffnen(): Umgebung | undefined {
  let config: Config;
  try {
    config = loadConfig();
  } catch {
    return undefined;
  }
  const pool = createPool(config);
  return { config, pool, store: createProtokollArchivStore(createDb(pool)) };
}

const tabelleFehlt = (err: unknown): boolean => {
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === '42P01' || e.cause?.code === '42P01';
};

/** SHA-256 -> file name of the entry already in the database; `undefined` when it cannot be read. */
async function bekannteShas(
  umgebung: Umgebung | undefined,
): Promise<{ shas?: Map<string, string>; grund?: string }> {
  if (!umgebung) {
    return { grund: 'Keine Datenbank-Konfiguration (.env.local fehlt, `pnpm dev:env`).' };
  }
  try {
    const alle = await umgebung.store.alle();
    return { shas: new Map(alle.map((e) => [e.sha256, e.dateiname])) };
  } catch (err) {
    if (tabelleFehlt(err)) {
      return { grund: 'Die Tabelle protokoll_archiv fehlt (Migration noch nicht ausgeführt).' };
    }
    return { grund: `Datenbank nicht erreichbar: ${(err as Error).message}` };
  }
}

async function umgebungsName(umgebung: Umgebung): Promise<string> {
  try {
    const { rows } = await umgebung.pool.query<{ value: string }>(
      "SELECT value FROM app_info WHERE key = 'env'",
    );
    if (rows[0]) return rows[0].value;
  } catch {
    // not marked
  }
  return process.env['C4_ENV'] ?? 'unbekannte Umgebung';
}

// ---------------------------------------------------------------------------------------------
// lesen
// ---------------------------------------------------------------------------------------------

async function pdfDateien(ordner: string): Promise<string[]> {
  const eintraege = await readdir(ordner, { withFileTypes: true, recursive: true });
  return eintraege
    .filter((e) => e.isFile() && /\.pdf$/i.test(e.name))
    .map((e) => join(e.parentPath, e.name))
    .sort((a, b) => a.localeCompare(b, 'de'));
}

/** The text of every page (`[0]` = page 1). */
async function seitenTexte(bytes: Buffer): Promise<string[]> {
  const aufgabe = getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: true });
  const doc = await aufgabe.promise;
  try {
    const texte: string[] = [];
    for (let nr = 1; nr <= doc.numPages; nr++) {
      const seite = await doc.getPage(nr);
      const inhalt = await seite.getTextContent();
      let text = '';
      for (const teil of inhalt.items) {
        if (!('str' in teil)) continue;
        text += teil.str + (teil.hasEOL ? '\n' : ' ');
      }
      texte.push(
        text
          .replaceAll('\u0000', '')
          .replace(/[ \t]+/g, ' ')
          .replace(/ ?\n ?/g, '\n')
          .trim(),
      );
      seite.cleanup();
    }
    return texte;
  } finally {
    await aufgabe.destroy();
  }
}

const textzeichen = (texte: string[]): number => texte.join('').replace(/\s/g, '').length;

async function lesen(ordnerArg: string | undefined): Promise<void> {
  if (!ordnerArg) fehlerUndEnde('Aufruf: lesen <ordner> [--manifest archiv.csv]');
  const ordner = pfad(ordnerArg);
  if (!existsSync(ordner)) fehlerUndEnde(`Ordner nicht gefunden: ${ordner}`);

  const umgebung = umgebungOeffnen();
  const { shas: bekannt, grund } = await bekannteShas(umgebung);
  if (!bekannt) console.warn(`Hinweis: Abgleich mit der Datenbank übersprungen. ${grund}`);

  const dateien = await pdfDateien(ordner);
  console.log(`${dateien.length} PDF-Dateien gefunden in ${ordner}`);
  await mkdir(cacheVerzeichnis, { recursive: true });

  const zeilen: ManifestZeile[] = [];
  const ersteDatei = new Map<string, string>();
  let gesamtZeichen = 0;
  let ohneText = 0;
  let ohneDatum = 0;
  let doppelt = 0;
  let schonImportiert = 0;
  let fehlerhaft = 0;

  for (const [i, datei] of dateien.entries()) {
    const relativ = relative(dirname(manifestPfad), datei);
    const name = basename(datei);
    const hinweise: string[] = [];
    try {
      const bytes = await readFile(datei);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const texte = await seitenTexte(bytes);
      await writeFile(
        join(cacheVerzeichnis, `${sha256}.json`),
        JSON.stringify({ sha256, seiten: texte }),
      );
      const zeichen = textzeichen(texte);
      gesamtZeichen += zeichen;

      const art = artVorschlag(name, texte[0] ?? '');
      const datum = datumVorschlag(name, texte[0] ?? '');
      if (zeichen === 0) {
        hinweise.push('kein Text');
        ohneText++;
      }
      if (!datum) {
        hinweise.push('Datum fehlt');
        ohneDatum++;
      }
      const erste = ersteDatei.get(sha256);
      if (erste) {
        hinweise.push(`Duplikat von ${erste}`);
        doppelt++;
      } else ersteDatei.set(sha256, relativ);
      if (bekannt?.has(sha256)) {
        hinweise.push('schon importiert');
        schonImportiert++;
      }
      zeilen.push({
        datei: relativ,
        sha256,
        datum: datum?.datum ?? '',
        art,
        titel: titelVorschlag(art, datum),
        seiten: String(texte.length),
        textzeichen: String(zeichen),
        datum_quelle: datum?.quelle ?? '',
        hinweis: hinweise.join('; '),
      });
    } catch (err) {
      fehlerhaft++;
      console.error(`\nFehler bei ${relativ}: ${(err as Error).message}`);
    }
    process.stdout.write(`\r${i + 1}/${dateien.length} gelesen`);
  }
  process.stdout.write('\n');

  await mkdir(dirname(manifestPfad), { recursive: true });
  await writeFile(manifestPfad, csvSchreiben(zeilen), 'utf8');

  console.log(`\nManifest: ${manifestPfad}`);
  console.log(`Text-Cache: ${cacheVerzeichnis}`);
  console.log(`Zusammenfassung:`);
  console.log(
    `  Dateien:            ${zeilen.length}${fehlerhaft ? ` (${fehlerhaft} nicht lesbar)` : ''}`,
  );
  console.log(`  ohne Text:          ${ohneText}`);
  console.log(`  ohne Datum:         ${ohneDatum}`);
  console.log(`  Duplikate:          ${doppelt}`);
  console.log(`  schon importiert:   ${bekannt ? schonImportiert : 'unbekannt'}`);
  console.log(`  Text gesamt:        ${mb(gesamtZeichen)}`);
  await umgebung?.pool.end();
}

// ---------------------------------------------------------------------------------------------
// importieren
// ---------------------------------------------------------------------------------------------

async function frage(text: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(text)).trim().toLowerCase() === 'j';
  } finally {
    rl.close();
  }
}

async function importieren(): Promise<void> {
  const trockenlauf = flags.has('--trockenlauf');
  const ohneText = flags.has('--ohne-text');
  if (!existsSync(manifestPfad)) {
    fehlerUndEnde(`Manifest nicht gefunden: ${manifestPfad} (--manifest angeben).`);
  }
  const zeilen = csvLesen(await readFile(manifestPfad, 'utf8'));
  if (zeilen.length === 0) fehlerUndEnde('Das Manifest enthält keine Zeilen.');

  // 1. Validate everything before the first write.
  const fehler = zeilenPruefen(zeilen, { ohneText }).map((f) => `  Zeile ${f.zeile}: ${f.meldung}`);
  const texte = new Map<string, string[]>();
  zeilen.forEach((z, i) => {
    const datei = resolve(dirname(manifestPfad), z.datei);
    if (z.datei && !existsSync(datei))
      fehler.push(`  Zeile ${i + 2}: Datei nicht gefunden: ${datei}`);
    const cache = join(cacheVerzeichnis, `${z.sha256}.json`);
    if (/^[0-9a-f]{64}$/.test(z.sha256) && !existsSync(cache)) {
      fehler.push(`  Zeile ${i + 2}: Text-Cache fehlt (${cache}), bitte erneut lesen.`);
    }
  });
  if (fehler.length > 0) {
    fehlerUndEnde(
      `Das Manifest hat ${fehler.length} Fehler, es wurde nichts importiert:\n${fehler.join('\n')}`,
    );
  }
  for (const z of zeilen) {
    const cache = JSON.parse(
      await readFile(join(cacheVerzeichnis, `${z.sha256}.json`), 'utf8'),
    ) as {
      seiten: string[];
    };
    texte.set(z.sha256, cache.seiten);
  }

  // 2. Compare with the database.
  const umgebung = umgebungOeffnen();
  const { shas: bekannt, grund } = await bekannteShas(umgebung);
  if (!umgebung || !bekannt) {
    if (!trockenlauf) fehlerUndEnde(`Import nicht möglich. ${grund}`);
    console.warn(`Hinweis: Abgleich mit der Datenbank übersprungen. ${grund}`);
  }
  const neu = zeilen.filter((z) => !bekannt?.has(z.sha256));
  console.log(
    `${zeilen.length} Zeilen, ${neu.length} zu importieren` +
      (bekannt ? `, ${zeilen.length - neu.length} schon importiert (werden übersprungen).` : '.'),
  );

  if (trockenlauf) {
    console.log('Trockenlauf: nichts geschrieben.');
    await umgebung?.pool.end();
    return;
  }
  if (!umgebung) return;
  if (neu.length === 0) {
    console.log('Nichts zu tun.');
  } else {
    const env = await umgebungsName(umgebung);
    console.log(`Umgebung: ${env}`);
    if (!(await frage(`Nach ${env} importieren? (j/N) `))) {
      console.log('Abgebrochen.');
      await umgebung.pool.end();
      return;
    }
    const dateien = createProtokollArchivDateien(
      umgebung.config.profilbildBucket,
      umgebung.config.region,
    );
    let nr = 0;
    let uebersprungen = 0;
    for (const z of neu) {
      nr++;
      const bytes = await readFile(resolve(dirname(manifestPfad), z.datei));
      if (createHash('sha256').update(bytes).digest('hex') !== z.sha256) {
        fehlerUndEnde(
          `\n${z.datei} hat sich seit dem Einlesen geändert (sha256), bitte erneut lesen.`,
        );
      }
      const key = protokollArchivSchluessel(z.sha256);
      await dateien.hochladen(key, bytes);
      try {
        await umgebung.store.anlegen(
          {
            sha256: z.sha256,
            datum: z.datum,
            art: z.art as 'sitzung' | 'mitgliederversammlung',
            titel: z.titel,
            dateiname: basename(z.datei),
            s3Key: key,
            groesse: bytes.length,
          },
          texte.get(z.sha256)!,
        );
      } catch (err) {
        if (!(err instanceof ProtokollArchivExistiert)) throw err;
        uebersprungen++;
      }
      process.stdout.write(`\r${nr}/${neu.length} importiert`);
    }
    process.stdout.write('\n');
    if (uebersprungen) console.log(`${uebersprungen} waren inzwischen schon vorhanden.`);
  }

  // 3. Rebuild the search index (first measurement of size and duration).
  console.log('Baue den Suchindex neu auf ...');
  const { createProduction } = await import('../bootstrap');
  const t0 = performance.now();
  const geschrieben = await createProduction().protokollSuche.neuAufbauen(new Date());
  const sekunden = ((performance.now() - t0) / 1000).toFixed(1);
  if (!geschrieben) console.log(`Ein neuerer Index existiert bereits (${sekunden} s).`);
  else {
    const datei = await createSuchindexDatei(
      umgebung.config.profilbildBucket,
      umgebung.config.region,
    ).lesen();
    console.log(`Suchindex geschrieben: ${datei ? mb(datei.bytes) : '?'}, ${sekunden} s.`);
  }
  await umgebung.pool.end();
}

// ---------------------------------------------------------------------------------------------

try {
  if (befehl === 'lesen') await lesen(positional[0]);
  else if (befehl === 'importieren') await importieren();
  else
    fehlerUndEnde(
      'Aufruf: lesen <ordner> [--manifest archiv.csv] | importieren --manifest archiv.csv [--trockenlauf] [--ohne-text]',
    );
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
// The pools and the AWS clients keep the process alive.
process.exit();
