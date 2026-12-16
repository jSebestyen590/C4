import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = path.join(import.meta.dirname, 'migrations');
/**
 * 0001-0009 predate the one-statement rule and down files (0009 has two statements, none has a down file) and were
 * merged before the first release; 0010 and higher all satisfy the checks, so they are guarded here.
 */
const ERSTE_GEPRUEFTE = 10;
/**
 * Numbers reserved for the branch e-rechnung-postfach (0366-0373, plus buffer up to 0379) while it is not merged;
 * the Angebote migrations start at 0380. Remove this and renumber the Angebote migrations once it is in main.
 */
const RESERVIERT = (n: number): boolean => n >= 366 && n <= 379;
const ups = readdirSync(dir)
  .filter((f) => f.endsWith('.sql') && Number(f.slice(0, 4)) >= ERSTE_GEPRUEFTE)
  .sort();
const downs = new Set(readdirSync(path.join(dir, 'down')));

/** SQL without `--` comments and string literals, split at semicolons into non-empty statements. */
const statements = (sql: string): string[] =>
  sql
    .replace(/--.*$/gm, '')
    .replace(/'(?:[^']|'')*'/g, "''")
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

describe('migration files', () => {
  it('contain exactly one statement each (Aurora DSQL)', () => {
    for (const f of ups) {
      expect(statements(readFileSync(path.join(dir, f), 'utf8')), f).toHaveLength(1);
    }
  });

  it('have a down file each', () => {
    for (const f of ups) {
      const name = f.replace(/\.sql$/, '');
      const hat = downs.has(`${name}.down.sql`) || downs.has(`${name}.down.1.sql`);
      expect(hat, `missing down file for ${f}`).toBe(true);
    }
  });

  it('are numbered without gaps or duplicates', () => {
    const nummern = ups.map((f) => Number(f.slice(0, 4)));
    const erwartet: number[] = [];
    for (let n = ERSTE_GEPRUEFTE; erwartet.length < nummern.length; n++) {
      if (!RESERVIERT(n) || nummern.includes(n)) erwartet.push(n);
    }
    expect(nummern).toEqual(erwartet);
  });
});
