import { MONITOR_BILD_MAX_BYTES } from '@c4/shared';
import { unwrap, type useApi } from '../api';
import { bildPut, zielGroesse } from '../protokoll/bildLogik';
import type { Ausschnitt } from '../profilbild';

// Browser helpers of the Monitor images: cut, scale down to a JPEG, upload.

/** Longest side of a resource image. */
export const MONITOR_BILD_MAX_KANTE = 3840;
/** Longest side of an own QR logo. */
export const MONITOR_LOGO_MAX_KANTE = 512;

const QUALITAETEN = [0.9, 0.8, 0.7, 0.55];

export const MONITOR_BILD_FEHLER = {
  lesen: 'Das Bild konnte nicht gelesen werden. Nimm ein JPEG-, PNG- oder WebP-Bild.',
  zuGross: 'Das Bild ist zu groß (höchstens 10 MB).',
} as const;

const alsJpeg = (canvas: HTMLCanvasElement, qualitaet: number) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(MONITOR_BILD_FEHLER.lesen))),
      'image/jpeg',
      qualitaet,
    );
  });

/**
 * Cuts `ausschnitt` (pixels of the picture, `null` = the whole picture) out of `quelle`, scales it to
 * at most `maxKante` on the long side and returns a JPEG of at most 10 MB.
 */
export async function bildZuschneiden(
  quelle: Blob,
  ausschnitt: Ausschnitt | null,
  maxKante: number,
): Promise<Blob> {
  let bild: ImageBitmap;
  try {
    bild = await createImageBitmap(quelle, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(MONITOR_BILD_FEHLER.lesen);
  }
  try {
    const a = ausschnitt ?? { x: 0, y: 0, width: bild.width, height: bild.height };
    const { breite, hoehe } = zielGroesse(a.width, a.height, maxKante);
    const canvas = document.createElement('canvas');
    canvas.width = breite;
    canvas.height = hoehe;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(MONITOR_BILD_FEHLER.lesen);
    // JPEG has no transparency: transparent areas become white.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, breite, hoehe);
    ctx.drawImage(bild, a.x, a.y, a.width, a.height, 0, 0, breite, hoehe);
    for (const qualitaet of QUALITAETEN) {
      const blob = await alsJpeg(canvas, qualitaet);
      if (blob.size <= MONITOR_BILD_MAX_BYTES) return blob;
    }
    throw new Error(MONITOR_BILD_FEHLER.zuGross);
  } finally {
    bild.close();
  }
}

/** Asks the API for an upload URL, PUTs the JPEG and returns the key to save with the resource. */
export async function monitorBildHochladen(
  api: ReturnType<typeof useApi>,
  blob: Blob,
  fortschritt: (anteil: number) => void = () => undefined,
): Promise<string> {
  const { uploadUrl, key } = (await unwrap(
    await api.monitor.bilder.upload.$post({
      json: { contentType: 'image/jpeg', groesse: blob.size },
    }),
  )) as { uploadUrl: string; key: string };
  await bildPut(uploadUrl, blob, fortschritt);
  return key;
}
