import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { csvAlsDatensaetze, type Datensatz } from './csv';
import { ACCESS_TABELLEN, type AccessDaten } from './typen';

const ausfuehren = promisify(execFile);

/** One Access table via mdbtools; dates as `YYYY-MM-DD`. */
export async function accessTabelle(accdb: string, tabelle: string): Promise<Datensatz[]> {
  const { stdout } = await ausfuehren(
    'mdb-export',
    ['-D', '%Y-%m-%d', '-T', '%Y-%m-%d', accdb, tabelle],
    {
      maxBuffer: 512 * 1024 * 1024,
      encoding: 'utf8',
    },
  );
  return csvAlsDatensaetze(stdout, ',');
}

export async function accessLesen(accdb: string): Promise<AccessDaten> {
  const eintraege = await Promise.all(
    (Object.entries(ACCESS_TABELLEN) as [keyof AccessDaten, string][]).map(
      async ([schluessel, tabelle]) => [schluessel, await accessTabelle(accdb, tabelle)] as const,
    ),
  );
  return Object.fromEntries(eintraege) as unknown as AccessDaten;
}
