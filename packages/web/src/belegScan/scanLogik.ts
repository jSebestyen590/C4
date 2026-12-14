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

/** Crop rectangle relative to the base image (all values 0..1). */
export type RelRechteck = Rechteck;

/** Relative crop (0..1) to integer pixels of a base image, clamped inside it, at least 1 px. */
export function zuschnittPixel(rel: RelRechteck, breite: number, hoehe: number): Rechteck {
  const x = Math.min(Math.max(0, Math.round(rel.x * breite)), breite - 1);
  const y = Math.min(Math.max(0, Math.round(rel.y * hoehe)), hoehe - 1);
  return {
    x,
    y,
    breite: Math.max(1, Math.min(Math.round(rel.breite * breite), breite - x)),
    hoehe: Math.max(1, Math.min(Math.round(rel.hoehe * hoehe), hoehe - y)),
  };
}

/** Pixel rectangle inside a base image back to relative values (0..1), clamped. */
export function zuschnittRelativ(px: Rechteck, breite: number, hoehe: number): RelRechteck {
  const x = Math.min(Math.max(0, px.x), breite);
  const y = Math.min(Math.max(0, px.y), hoehe);
  return {
    x: x / breite,
    y: y / hoehe,
    breite: Math.min(px.breite, breite - x) / breite,
    hoehe: Math.min(px.hoehe, hoehe - y) / hoehe,
  };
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

export function jpeg(canvas: HTMLCanvasElement, qualitaet: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Das Bild konnte nicht gespeichert werden.'))),
      'image/jpeg',
      qualitaet,
    ),
  );
}

/**
 * The unedited base of a section: frame crop (or whole image), scaled to max 1400 px width, still
 * in colour and without contrast change (JPEG 0.95). Cropping and the scan look are applied later.
 */
export async function basisAusQuelle(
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
  const ctx = canvas.getContext('2d');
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
  return { blob: await jpeg(canvas, 0.95), breite, hoehe };
}

/**
 * Scan look on a base image: optional crop (relative), grey scale and contrast spread over the
 * cropped area only (no hard threshold), JPEG 0.85.
 */
export async function scanOptik(
  basis: Abschnittsbild,
  zuschnitt: RelRechteck | null,
): Promise<Abschnittsbild> {
  const bitmap = await createImageBitmap(basis.blob);
  try {
    const a = zuschnitt
      ? zuschnittPixel(zuschnitt, basis.breite, basis.hoehe)
      : { x: 0, y: 0, breite: basis.breite, hoehe: basis.hoehe };
    const canvas = document.createElement('canvas');
    canvas.width = a.breite;
    canvas.height = a.hoehe;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Das Bild konnte nicht verarbeitet werden.');
    ctx.drawImage(bitmap, a.x, a.y, a.breite, a.hoehe, 0, 0, a.breite, a.hoehe);
    const bild = ctx.getImageData(0, 0, a.breite, a.hoehe);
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
    return { blob: await jpeg(canvas, 0.85), breite: a.breite, hoehe: a.hoehe };
  } finally {
    bitmap.close();
  }
}

/** Largest canvas area that works on iOS Safari (about 16.7 MP). */
export const CANVAS_MAX_PIXEL = 16_000_000;

/** Output size for a crop of `breite` x `hoehe`: unchanged unless it exceeds the canvas limit. */
export function begrenzteGroesse(
  breite: number,
  hoehe: number,
  maxPixel = CANVAS_MAX_PIXEL,
): { breite: number; hoehe: number } {
  if (breite * hoehe <= maxPixel) return { breite, hoehe };
  const f = Math.sqrt(maxPixel / (breite * hoehe));
  return {
    breite: Math.max(1, Math.floor(breite * f)),
    hoehe: Math.max(1, Math.floor(hoehe * f)),
  };
}

/** Whether the browser can decode the image file (EXIF orientation applied). */
export async function bildDekodierbar(datei: File): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(datei, { imageOrientation: 'from-image' });
    bitmap.close();
    return true;
  } catch {
    return false;
  }
}

/**
 * Crops a single photo at full resolution (only scaled down if the canvas limit requires it),
 * stays in colour, no scan look; JPEG 0.92, name `<old name>_zugeschnitten.jpg`.
 */
export async function fotoZuschneiden(datei: File, zuschnitt: RelRechteck): Promise<File> {
  const bitmap = await createImageBitmap(datei, { imageOrientation: 'from-image' });
  try {
    const a = zuschnittPixel(zuschnitt, bitmap.width, bitmap.height);
    const ziel = begrenzteGroesse(a.breite, a.hoehe);
    const canvas = document.createElement('canvas');
    canvas.width = ziel.breite;
    canvas.height = ziel.hoehe;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Das Bild konnte nicht verarbeitet werden.');
    ctx.drawImage(bitmap, a.x, a.y, a.breite, a.hoehe, 0, 0, ziel.breite, ziel.hoehe);
    const blob = await jpeg(canvas, 0.92);
    const basisName = datei.name.replace(/\.[^.]+$/, '') || 'foto';
    return new File([blob], `${basisName}_zugeschnitten.jpg`, { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}
