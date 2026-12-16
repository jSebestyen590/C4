import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { ERechnungMeldung, ERechnungSyntax } from '@c4/shared';

// EN 16931 Schematron (see `schematron/NOTICE.md`): the official rules compiled to SaxonJS stylesheets, run with
// `saxon-js`. Each syntax is loaded on first use and cached (a SEF is 5-7 MB and about 0.25 s to load; the
// memory of both is ~300 MB RSS, hence lazy). The SEF files lie next to this module in development and in
// `dist/lambda/schematron/` in the Lambda (copied by `scripts/build.mjs`); `saxon-js` must not be bundled
// (`dist/lambda/node_modules/saxon-js`, also copied by the build).

interface SaxonJS {
  transform(
    options: { stylesheetInternal: unknown; sourceText: string; destination: 'serialized' },
    mode: 'async',
  ): Promise<{ principalResult: string }>;
}

let saxon: SaxonJS | undefined;
const stylesheets = new Map<ERechnungSyntax, Promise<unknown>>();

const saxonLaden = (): SaxonJS => (saxon ??= createRequire(import.meta.url)('saxon-js') as SaxonJS);

const stylesheetLaden = (syntax: ERechnungSyntax): Promise<unknown> => {
  let s = stylesheets.get(syntax);
  if (!s) {
    s = readFile(new URL(`./schematron/${syntax}.sef.json`, import.meta.url), 'utf8').then(
      (text) => JSON.parse(text) as unknown,
    );
    // A failed load is not cached.
    s.catch(() => stylesheets.delete(syntax));
    stylesheets.set(syntax, s);
  }
  return s;
};

const entitaeten: Record<string, string> = {
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
};
const entschluesseln = (t: string): string =>
  t
    .replace(/&(?:lt|gt|amp|quot|apos);/g, (m) => entitaeten[m]!)
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));

const attribut = (attribute: string, name: string): string | undefined =>
  new RegExp(`\\b${name}="([^"]*)"`).exec(attribute)?.[1];

/**
 * The failed assertions of an SVRL report as findings: rule id as `code`, every finding is a `warnung`, also `fatal`
 * ones (BMF letter of 15.10.2025: rule violations do not void an E-Rechnung). */
export function svrlMeldungen(svrl: string): ERechnungMeldung[] {
  const meldungen: ERechnungMeldung[] = [];
  for (const m of svrl.matchAll(/<svrl:failed-assert\b([^>]*)>([\s\S]*?)<\/svrl:failed-assert>/g)) {
    const code = attribut(m[1]!, 'id');
    const roh = /<svrl:text>([\s\S]*?)<\/svrl:text>/.exec(m[2]!)?.[1];
    const text = entschluesseln(roh ?? '')
      .replace(/^\s*\[[^\]]*\]-?\s*/, '')
      .trim();
    meldungen.push({
      ...(code && { code }),
      stufe: 'warnung',
      text: `Regelverstoß${code ? ` ${code}` : ''}: ${text || 'Die Prüfregel der EN 16931 ist verletzt.'}`,
      quelle: 'schematron',
    });
  }
  return meldungen;
}

/**
 * Runs the EN 16931 Schematron of `syntax` over the XML. Never throws: when the run itself fails (missing SEF,
 * `saxon-js`, out of memory) the result is one warning, so an upload is not broken by it.
 */
export async function schematronPruefen(
  xml: string,
  syntax: ERechnungSyntax,
): Promise<ERechnungMeldung[]> {
  try {
    const stylesheet = await stylesheetLaden(syntax);
    const ergebnis = await saxonLaden().transform(
      { stylesheetInternal: stylesheet, sourceText: xml, destination: 'serialized' },
      'async',
    );
    return svrlMeldungen(ergebnis.principalResult);
  } catch (err) {
    console.error('Schematron check failed', err);
    return [
      {
        code: 'C4-SCHEMATRON',
        stufe: 'warnung',
        text: 'Schematron-Prüfung nicht möglich.',
        quelle: 'c4',
      },
    ];
  }
}
