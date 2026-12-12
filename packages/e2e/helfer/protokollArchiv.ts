import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Api } from './api';

/**
 * Archiv-Protokolle gibt es nur über das Import-Skript (`pnpm protokolle:archiv`, keine Upload-Route). Die Specs
 * legen ihr PDF damit selbst an (AWS-Profil `C4`, Datenbank und Bucket aus `packages/api/.env.local` = dev) und
 * räumen über `DELETE /api/protokolle/archiv/:id` auf.
 */

/** Minimales einseitiges PDF mit `text`; `kennung` macht die SHA-256 je Lauf eindeutig (bekannte Hashes überspringt der Import). */
export function minimalPdf(text: string, kennung: string): Buffer {
  const strom = `BT /F1 18 Tf 72 700 Td (${text}) Tj ET`;
  const objekte = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = `%PDF-1.4\n%${kennung}\n`;
  const versatz: number[] = [];
  objekte.forEach((o, i) => {
    versatz.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n`;
  pdf += versatz.map((v) => `${String(v).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objekte.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/**
 * Importiert ein PDF mit `text` als Archiv-Eintrag (`datum` als `JJJJ-MM-TT`, Art Sitzung) und baut den Suchindex neu.
 * Der Import-Dialog „Nach <env> importieren?“ wird mit `j` beantwortet.
 */
export function importiereArchivPdf(opts: { titel: string; datum: string; text: string }): void {
  const wurzel = resolve(process.cwd(), '../..');
  const ordner = mkdtempSync(join(tmpdir(), 'e2e-archiv-'));
  try {
    mkdirSync(join(ordner, 'pdf'));
    writeFileSync(
      join(ordner, 'pdf', 'e2e-loeschtest.pdf'),
      minimalPdf(opts.text, `${Date.now()}-${Math.random()}`),
    );
    const manifest = join(ordner, 'archiv.csv');
    const env = { ...process.env, AWS_PROFILE: process.env['AWS_PROFILE'] ?? 'C4' };
    const cli = (args: string[], input?: string) =>
      execFileSync('pnpm', ['protokolle:archiv', ...args], {
        cwd: wurzel,
        env,
        input,
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 120_000,
      });
    cli(['lesen', ordner, '--manifest', manifest]);
    // Zeile 2 = der Eintrag; Spalten: datei;sha256;datum;art;titel;...
    const [kopf, zeile, ...rest] = readFileSync(manifest, 'utf8').split('\r\n');
    const spalten = zeile!.split(';');
    spalten[2] = opts.datum;
    spalten[3] = 'sitzung';
    spalten[4] = opts.titel;
    spalten[8] = '';
    writeFileSync(manifest, [kopf, spalten.join(';'), ...rest].join('\r\n'));
    cli(['importieren', '--manifest', manifest], 'j\n');
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}

/** Löscht alle Archiv-Einträge mit genau diesem Titel (best effort; auch Reste abgebrochener Läufe). */
export async function loescheArchivNachTitel(a: Api, titel: string): Promise<void> {
  const liste = await a.get<{ archiv: { id: string; titel: string }[] }>('/api/protokolle');
  for (const e of liste.archiv.filter((x) => x.titel === titel)) {
    await a.loesche(`/api/protokolle/archiv/${e.id}`);
  }
}
