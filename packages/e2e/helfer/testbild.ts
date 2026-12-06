import { deflateSync } from 'node:zlib';

const CRC_TABELLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(daten: Buffer): number {
  let c = 0xffffffff;
  for (const b of daten) c = CRC_TABELLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function block(typ: string, daten: Buffer): Buffer {
  const laenge = Buffer.alloc(4);
  laenge.writeUInt32BE(daten.length);
  const inhalt = Buffer.concat([Buffer.from(typ, 'ascii'), daten]);
  const pruefsumme = Buffer.alloc(4);
  pruefsumme.writeUInt32BE(crc32(inhalt));
  return Buffer.concat([laenge, inhalt, pruefsumme]);
}

/** Erzeugt ein kleines PNG (senkrechte Farbstreifen, damit ein Zuschnitt erkennbar bleibt) ohne Zusatzpakete. */
export function testbild(breite: number, hoehe: number): Buffer {
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(breite, 0);
  kopf.writeUInt32BE(hoehe, 4);
  kopf[8] = 8; // Bittiefe
  kopf[9] = 2; // RGB
  const zeile = Buffer.alloc(1 + breite * 3);
  for (let x = 0; x < breite; x++) {
    const streifen = Math.floor((x * 4) / breite);
    const farbe = [
      [200, 40, 40],
      [40, 160, 60],
      [50, 80, 200],
      [230, 200, 40],
    ][streifen]!;
    zeile.set(farbe, 1 + x * 3);
  }
  const roh = Buffer.concat(Array.from({ length: hoehe }, () => zeile));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    block('IHDR', kopf),
    block('IDAT', deflateSync(roh)),
    block('IEND', Buffer.alloc(0)),
  ]);
}

/** Datei für `setInputFiles`. */
export const testbildDatei = (breite: number, hoehe: number, name = 'e2e-testbild.png') => ({
  name,
  mimeType: 'image/png',
  buffer: testbild(breite, hoehe),
});
