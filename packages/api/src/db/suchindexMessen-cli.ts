/**
 * Measures the minutes search index with the real data of the database in `.env.local` (usually dev,
 * `pnpm dev:env`): build time, size uncompressed / gzip / Brotli, and the times to pack, unpack and
 * `MiniSearch.loadJSON`. Reads only, writes NOTHING (no S3, no database). Basis for the decision on the
 * compression, see docs/plans/protokoll-suche.md.
 *
 *   pnpm --filter @c4/api suchindex-messen
 */
import {
  brotliCompressSync,
  brotliDecompressSync,
  constants,
  gunzipSync,
  gzipSync,
} from 'node:zlib';
import MiniSearch from 'minisearch';
import { createProduction } from '../bootstrap';
import { SUCHINDEX_OPTIONEN_VERSION, SUCH_OPTIONEN } from '../protokollSuche';

const zeit = async <T>(arbeit: () => T | Promise<T>): Promise<[T, number]> => {
  const t0 = performance.now();
  const ergebnis = await arbeit();
  return [ergebnis, Math.round(performance.now() - t0)];
};
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

const { protokollSuche } = createProduction();

const [index, aufbau] = await zeit(() => protokollSuche.indexAusDatenbank());
console.log(`Aufbau aus der Datenbank: ${aufbau} ms, ${index.documentCount} Dokumente`);

const [json, serialisieren] = await zeit(() =>
  JSON.stringify({
    optionen: SUCHINDEX_OPTIONEN_VERSION,
    stand: new Date().toISOString(),
    index: index.toJSON(),
  }),
);
const roh = Buffer.from(json, 'utf8');
console.log(`Unkomprimiert: ${mb(roh.length)} (Serialisieren ${serialisieren} ms)`);

const [gz, gzPacken] = await zeit(() => gzipSync(roh));
const [, gzEntpacken] = await zeit(() => gunzipSync(gz));
console.log(`gzip:   ${mb(gz.length)}, Packen ${gzPacken} ms, Entpacken ${gzEntpacken} ms`);

const [br, brPacken] = await zeit(() =>
  brotliCompressSync(roh, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: 5,
      [constants.BROTLI_PARAM_SIZE_HINT]: roh.length,
    },
  }),
);
const [, brEntpacken] = await zeit(() => brotliDecompressSync(br));
console.log(
  `Brotli: ${mb(br.length)} (Qualität 5), Packen ${brPacken} ms, Entpacken ${brEntpacken} ms`,
);

const [, laden] = await zeit(() =>
  MiniSearch.loadJSON(
    JSON.stringify((JSON.parse(json) as { index: unknown }).index),
    SUCH_OPTIONEN,
  ),
);
console.log(`loadJSON (Index-Teil, inkl. Parsen): ${laden} ms`);
console.log(`Speicher (heapUsed): ${mb(process.memoryUsage().heapUsed)}`);

// The pool and the AWS clients keep the process alive.
process.exit();
