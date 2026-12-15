// Builds the EN 16931 Schematron validation for e-invoices (CII and UBL) as SaxonJS stylesheets (SEF).
//
//   node scripts/schematron.mjs
//
// Downloads the official validation release of ConnectingEurope/eInvoicing-EN16931 (EUPL 1.2), compiles
// its XSLT with `xslt3` and writes `src/eRechnung/schematron/{cii,ubl}.sef.json`. The result is committed
// (see NOTICE.md there), so a normal build needs neither the network nor `xslt3`. Run this only to move
// to a newer release: change `RELEASE`, run the script, update NOTICE.md, commit the SEF files.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const RELEASE = '1.3.17';
const BASIS = `https://github.com/ConnectingEurope/eInvoicing-EN16931/releases/download/validation-${RELEASE}`;
const SYNTAXEN = [
  { name: 'cii', zip: `en16931-cii-${RELEASE}.zip`, xslt: 'xslt/EN16931-CII-validation.xslt' },
  { name: 'ubl', zip: `en16931-ubl-${RELEASE}.zip`, xslt: 'xslt/EN16931-UBL-validation.xslt' },
];

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ziel = path.join(apiDir, 'src/eRechnung/schematron');
const xslt3 = path.join(apiDir, 'node_modules/xslt3/xslt3.js');
const arbeit = mkdtempSync(path.join(tmpdir(), 'schematron-'));

try {
  mkdirSync(ziel, { recursive: true });
  for (const s of SYNTAXEN) {
    const res = await fetch(`${BASIS}/${s.zip}`);
    if (!res.ok) throw new Error(`${s.zip}: HTTP ${res.status}`);
    const dateien = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const roh = dateien[s.xslt];
    if (!roh) throw new Error(`${s.zip}: ${s.xslt} fehlt`);
    const xsltDatei = path.join(arbeit, `${s.name}.xslt`);
    writeFileSync(xsltDatei, roh);
    const sef = path.join(ziel, `${s.name}.sef.json`);
    execFileSync(
      process.execPath,
      [xslt3, `-xsl:${xsltDatei}`, `-export:${sef}`, '-nogo', '-relocate:on', '-ns:##html5'],
      { stdio: 'inherit' },
    );
    JSON.parse(readFileSync(sef, 'utf8'));
    console.log(`${s.name}.sef.json: ${(statSync(sef).size / 1e6).toFixed(1)} MB`);
  }
} finally {
  rmSync(arbeit, { recursive: true, force: true });
}
