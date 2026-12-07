/** Pure helpers of the long-receipt scanner; the canvas part is kept apart at the bottom. */

export interface Rechteck {
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

/** Max width of a scanned section in pixels. */
export const SCAN_MAX_BREITE = 1400;

/** Guide frame in source pixels: narrow portrait, ~60 % width, 90 % height, centred. */
export function rahmenRechteck(w: number, h: number): Rechteck {
  const breite = Math.round(w * 0.6);
  const hoehe = Math.round(h * 0.9);
  return { x: Math.round((w - breite) / 2), y: Math.round((h - hoehe) / 2), breite, hoehe };
}

/** Auto-levels lookup table: 1st/99th percentile stretched linearly to 0-255; flat histograms stay as they are. */
export function kontrastTabelle(histogramm: ArrayLike<number>): Uint8Array {
  const tabelle = new Uint8Array(256);
  let summe = 0;
  for (let i = 0; i < 256; i++) summe += histogramm[i] ?? 0;
  let lo = 0;
  let hi = 255;
  if (summe > 0) {
    let acc = 0;
    let loGefunden = false;
    for (let i = 0; i < 256; i++) {
      acc += histogramm[i] ?? 0;
      if (!loGefunden && acc >= summe * 0.01) {
        lo = i;
        loGefunden = true;
      }
      if (acc >= summe * 0.99) {
        hi = i;
        break;
      }
    }
  }
  if (hi - lo < 10) {
    for (let i = 0; i < 256; i++) tabelle[i] = i;
    return tabelle;
  }
  for (let i = 0; i < 256; i++) {
    const v = Math.round(((i - lo) / (hi - lo)) * 255);
    tabelle[i] = Math.min(255, Math.max(0, v));
  }
  return tabelle;
}

export interface Abschnittsbild {
  blob: Blob;
  breite: number;
  hoehe: number;
}

/** Size of an image source in pixels. */
export function quellGroesse(quelle: CanvasImageSource): { w: number; h: number } {
  const q = quelle as {
    videoWidth?: number;
    videoHeight?: number;
    width?: number;
    height?: number;
  };
  return { w: q.videoWidth ?? q.width ?? 0, h: q.videoHeight ?? q.height ?? 0 };
}

/**
 * Crops (frame or whole image), scales to max 1400 px width, converts to grey and spreads the
 * contrast (no hard black/white threshold), encodes as JPEG 0.85.
 */
export async function abschnittAusQuelle(
  quelle: CanvasImageSource,
  w: number,
  h: number,
  mitRahmen: boolean,
): Promise<Abschnittsbild> {
  const ausschnitt = mitRahmen ? rahmenRechteck(w, h) : { x: 0, y: 0, breite: w, hoehe: h };
  const faktor = Math.min(1, SCAN_MAX_BREITE / ausschnitt.breite);
  const breite = Math.max(1, Math.round(ausschnitt.breite * faktor));
  const hoehe = Math.max(1, Math.round(ausschnitt.hoehe * faktor));
  const canvas = document.createElement('canvas');
  canvas.width = breite;
  canvas.height = hoehe;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Das Bild konnte nicht verarbeitet werden.');
  ctx.drawImage(
    quelle,
    ausschnitt.x,
    ausschnitt.y,
    ausschnitt.breite,
    ausschnitt.hoehe,
    0,
    0,
    breite,
    hoehe,
  );
  const bild = ctx.getImageData(0, 0, breite, hoehe);
  const d = bild.data;
  const histogramm = new Array<number>(256).fill(0);
  for (let i = 0; i < d.length; i += 4) {
    const grau = Math.round(0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!);
    d[i] = grau;
    histogramm[grau]!++;
  }
  const tabelle = kontrastTabelle(histogramm);
  for (let i = 0; i < d.length; i += 4) {
    const v = tabelle[d[i]!]!;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(bild, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Das Bild konnte nicht gespeichert werden.'))),
      'image/jpeg',
      0.85,
    ),
  );
  return { blob, breite, hoehe };
}
