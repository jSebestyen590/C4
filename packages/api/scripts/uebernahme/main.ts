import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { accessLesen } from './access';
import { appDatenLaden, verbinden } from './appdaten';
import { csvAlsDatensaetze, csvSchreiben, type Datensatz } from './csv';
import { importiereLauf1, importiereLauf2 } from './importieren';
import { pruefen, saldenlisteVerifizieren } from './pruefen';
import { saldenlisteBauen } from './salden';
import {
  BEREICHE,
  DATEINAMEN,
  SALDENLISTE_SPALTEN,
  SPALTEN,
  type CsvDaten,
  type Zuordnung,
} from './typen';
import { umgebungLaden, type Umgebung } from './umgebung';
import { vorschlagBauen } from './vorschlag';

const HILFE = `Nutzung: pnpm uebernahme <befehl> --accdb <pfad> --env dev|prod [--out <ordner>] [--lauf 1|2] [--von <sub>]

Befehle:
  vorschlagen   Access + Ziel-DB lesen, CSVs mit Vorschlag schreiben (--ueberschreiben: vorhandene ersetzen)
  pruefen       CSVs prüfen, schreibt nichts (--lauf 1|2)
  importieren   --lauf 1|2 --von <sub>: prüft erst, legt dann an (idempotent)
  salden        Saldenliste für Lauf 2 schreiben (saldenliste.csv)

Der Arbeitsordner ist standardmäßig ~/C4-Uebernahme/<env>/.`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    accdb: { type: 'string' },
    env: { type: 'string' },
    out: { type: 'string' },
    lauf: { type: 'string', default: '1' },
    von: { type: 'string' },
    ueberschreiben: { type: 'boolean', default: false },
  },
});

const abbruch = (text: string): never => {
  console.error(text);
  process.exit(1);
};

async function csvLesen(ordner: string): Promise<CsvDaten> {
  const daten = {} as CsvDaten;
  for (const b of BEREICHE) {
    const pfad = join(ordner, DATEINAMEN[b]);
    if (!existsSync(pfad)) abbruch(`${pfad} fehlt: erst „vorschlagen“ ausführen.`);
    daten[b] = csvAlsDatensaetze(await readFile(pfad, 'utf8'), ';');
  }
  return daten;
}

async function zuordnungLesen(ordner: string): Promise<Zuordnung> {
  const pfad = join(ordner, 'zuordnung.json');
  return existsSync(pfad) ? (JSON.parse(await readFile(pfad, 'utf8')) as Zuordnung) : {};
}

const zuordnungSchreiben = (ordner: string) => (z: Zuordnung) =>
  writeFile(join(ordner, 'zuordnung.json'), JSON.stringify(z, null, 2) + '\n');

function zusammenfassungAusgeben(r: ReturnType<typeof pruefen>): void {
  for (const b of BEREICHE) {
    const z = r.zusammenfassung[b];
    console.log(`${b.padEnd(20)} neu ${z.neu}, zusammen ${z.zusammen}, nicht ${z.nicht}`);
  }
}

async function main(): Promise<void> {
  const befehl = positionals[0];
  if (!befehl || !['vorschlagen', 'pruefen', 'importieren', 'salden'].includes(befehl)) {
    console.log(HILFE);
    process.exit(befehl ? 1 : 0);
  }
  const env = values.env as Umgebung | undefined;
  if (env !== 'dev' && env !== 'prod') return abbruch('--env dev|prod ist Pflicht.');
  const lauf =
    values.lauf === '2' ? 2 : values.lauf === '1' ? 1 : abbruch('--lauf muss 1 oder 2 sein.');
  const ordner = resolve(values.out ?? join(homedir(), 'C4-Uebernahme', env));
  await mkdir(ordner, { recursive: true });
  const accdb = values.accdb ? resolve(values.accdb) : undefined;
  if ((befehl === 'vorschlagen' || befehl === 'salden') && !accdb)
    return abbruch('--accdb ist Pflicht.');
  if (befehl === 'importieren' && !values.von) return abbruch('--von <sub> ist Pflicht.');

  if (befehl === 'importieren' && env === 'prod') {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const antwort = await rl.question(
      `Auf PROD importieren (Lauf ${lauf})? Zum Bestätigen „prod“ tippen: `,
    );
    rl.close();
    if (antwort.trim() !== 'prod') return abbruch('Abgebrochen.');
  }

  await umgebungLaden(env);
  const v = verbinden();
  try {
    if (befehl === 'vorschlagen') {
      const [access, app] = await Promise.all([accessLesen(accdb!), appDatenLaden(v)]);
      const csv = vorschlagBauen(access, app);
      for (const b of BEREICHE) {
        const pfad = join(ordner, DATEINAMEN[b]);
        if (existsSync(pfad) && !values.ueberschreiben) {
          console.log(`${DATEINAMEN[b]}: existiert schon, nicht überschrieben (--ueberschreiben)`);
          continue;
        }
        await writeFile(pfad, csvSchreiben(SPALTEN[b], csv[b]));
        console.log(`${DATEINAMEN[b]}: ${csv[b].length} Zeilen`);
      }
      console.log(`Ordner: ${ordner}`);
    } else if (befehl === 'salden') {
      const access = await accessLesen(accdb!);
      const zeilen = saldenlisteBauen(access, await zuordnungLesen(ordner));
      await writeFile(join(ordner, 'saldenliste.csv'), csvSchreiben(SALDENLISTE_SPALTEN, zeilen));
      console.log(`saldenliste.csv: ${zeilen.length} Zeilen in ${ordner}`);
    } else if (lauf === 1) {
      const csv = await csvLesen(ordner);
      const zuordnung = await zuordnungLesen(ordner);
      const ergebnis = pruefen(csv, await appDatenLaden(v), zuordnung);
      zusammenfassungAusgeben(ergebnis);
      if (ergebnis.warnungen.length) {
        console.log(`\n${ergebnis.warnungen.length} Warnungen:`);
        for (const w of ergebnis.warnungen) console.log(`- ${w}`);
      }
      if (ergebnis.fehler.length) {
        console.error(`\n${ergebnis.fehler.length} Fehler:`);
        for (const f of ergebnis.fehler) console.error(`- ${f}`);
        process.exit(1);
      }
      console.log('Keine Fehler.');
      if (befehl === 'importieren') {
        await prueffreiSub(v, values.von!);
        const r = await importiereLauf1({
          csv,
          stores: v.stores,
          von: values.von!,
          zuordnung,
          speichern: zuordnungSchreiben(ordner),
        });
        console.log('\nImport Lauf 1:');
        for (const b of BEREICHE)
          console.log(
            `${b.padEnd(20)} angelegt ${r.bereiche[b].angelegt}, schon vorhanden ${r.bereiche[b].vorhanden}`,
          );
        if (r.fehler.length) {
          console.error(`\n${r.fehler.length} Fehler beim Anlegen:`);
          for (const f of r.fehler) console.error(`- ${f}`);
          process.exit(1);
        }
      }
    } else {
      const pfad = join(ordner, 'saldenliste.csv');
      if (!existsSync(pfad)) return abbruch(`${pfad} fehlt: erst „salden“ ausführen.`);
      const zeilen: Datensatz[] = csvAlsDatensaetze(await readFile(pfad, 'utf8'), ';');
      const seiten = new Set((await appDatenLaden(v)).seiten.map((s) => s.id));
      const p = saldenlisteVerifizieren(zeilen, seiten);
      console.log(`Saldenliste: ${p.uebernehmen} übernehmen, ${p.nicht} nicht`);
      if (p.fehler.length) {
        console.error(`\n${p.fehler.length} Fehler:`);
        for (const f of p.fehler) console.error(`- ${f}`);
        process.exit(1);
      }
      if (befehl === 'importieren') {
        await prueffreiSub(v, values.von!);
        const r = await importiereLauf2({ zeilen, buch: v.stores.buch, von: values.von! });
        console.log(
          `Import Lauf 2: ${r.angelegt} Überträge angelegt, ${r.vorhanden} schon vorhanden, ${r.uebersprungen.length} übersprungen`,
        );
        if (r.uebersprungen.length) {
          console.log(`\nÜbersprungen (bitte Salden vergleichen):`);
          for (const u of r.uebersprungen) console.log(`- ${u}`);
        }
        if (r.fehler.length) {
          for (const f of r.fehler) console.error(`- ${f}`);
          process.exit(1);
        }
      }
    }
  } finally {
    await v.schliessen();
  }
}

async function prueffreiSub(v: ReturnType<typeof verbinden>, sub: string): Promise<void> {
  if (!(await v.konten()).has(sub)) abbruch(`--von ${sub} ist kein bekannter Cognito-sub.`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
