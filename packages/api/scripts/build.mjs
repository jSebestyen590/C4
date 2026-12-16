import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

await build({
  entryPoints: ['src/lambda.ts'],
  outfile: 'dist/lambda/index.mjs',
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  sourcemap: true,
  minify: true,
  // ESM bundle needs a require shim for CJS deps (pg).
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  // saxon-js breaks when bundled (`abstractNode is not defined`, minified or not): it stays a file next to the bundle.
  external: ['@aws-sdk/*', 'saxon-js'],
});

// E-invoice Schematron (src/eRechnung/schematron.ts): the SEF stylesheets and saxon-js lie next to the bundle.
cpSync('src/eRechnung/schematron', 'dist/lambda/schematron', {
  recursive: true,
  filter: (quelle) => !quelle.endsWith('.md'),
});
const saxonDir = path.dirname(createRequire(import.meta.url).resolve('saxon-js/package.json'));
const saxonZiel = 'dist/lambda/node_modules/saxon-js';
mkdirSync(saxonZiel, { recursive: true });
for (const datei of ['package.json', 'SaxonJS2N.js', 'LICENSE.txt'])
  cpSync(path.join(saxonDir, datei), path.join(saxonZiel, datei));
// SaxonJS2N.js requires axios at load time, only to fetch documents over HTTP, which we never do: a stub does.
const saxonPackage = JSON.parse(readFileSync(path.join(saxonDir, 'package.json'), 'utf8'));
saxonPackage.dependencies = {};
writeFileSync(path.join(saxonZiel, 'package.json'), JSON.stringify(saxonPackage, null, 2));
mkdirSync('dist/lambda/node_modules/axios', { recursive: true });
writeFileSync(
  'dist/lambda/node_modules/axios/package.json',
  JSON.stringify({ name: 'axios', version: '0.0.0-stub', main: 'index.js' }),
);
writeFileSync(
  'dist/lambda/node_modules/axios/index.js',
  '// Stub: saxon-js loads axios for HTTP document access only, which this app does not use.\nmodule.exports = {};\n',
);

// Terraform zips dist/lambda itself (archive_file).
console.log('Built dist/lambda/index.mjs');
