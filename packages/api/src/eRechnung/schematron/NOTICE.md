# EN 16931 Schematron (compiled)

`cii.sef.json` and `ubl.sef.json` are the XSLT validation stylesheets of the European e-invoice standard
EN 16931, compiled to SaxonJS format (SEF) with `xslt3`.

- Source: https://github.com/ConnectingEurope/eInvoicing-EN16931, release `validation-1.3.17`
  (`en16931-cii-1.3.17.zip`, `en16931-ubl-1.3.17.zip`, directory `xslt/`)
- License of the rules: European Union Public Licence (EUPL) v1.2, https://eupl.eu/1.2/en
  (Copyright European Union). The compiled files are a derivative of these rules and are passed on under the
  same licence.
- Rebuild: `node packages/api/scripts/schematron.mjs` (change the release in the script, then update this file).
- Run time: `saxon-js` (Saxonica, binary licence, see its `LICENSE.txt`, shipped in the Lambda package).
