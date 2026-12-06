/** Stable key of a presigned URL: without the changing signature query. */
export const bildSchluessel = (url: string): string => {
  try {
    const u = new URL(url, window.location.href);
    return u.origin + u.pathname;
  } catch {
    return url;
  }
};

/** Unused entries are only revoked after this time: the screen may still show them. */
const FREIGABE_NACH_MS = 2 * 60_000;

/**
 * Keeps downloaded images as object URLs in memory, so the kiosk keeps playing without network.
 * Keyed by URL without signature, so a fresh playlist reuses what is already loaded.
 */
export class BildSpeicher {
  private readonly urls = new Map<string, string>();
  private readonly unbenutztSeit = new Map<string, number>();

  /** The object URL if loaded, else the original URL (the browser loads it itself). */
  aufloesen = (url: string): string => this.urls.get(bildSchluessel(url)) ?? url;

  /** Downloads the missing images; a failed download is skipped (the original URL stays the fallback). */
  async laden(urls: readonly string[]): Promise<void> {
    await Promise.all(
      urls.map(async (url) => {
        const schluessel = bildSchluessel(url);
        if (this.urls.has(schluessel)) return;
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
          if (!res.ok) return;
          this.urls.set(schluessel, URL.createObjectURL(await res.blob()));
        } catch {
          // Offline or CORS problem: fall back to the plain URL.
        }
      }),
    );
  }

  /** Revokes images that no playlist has used for a while. */
  aufraeumen(benutzt: readonly string[], jetzt = Date.now()): void {
    const behalten = new Set(benutzt.map(bildSchluessel));
    for (const [schluessel, objektUrl] of this.urls) {
      if (behalten.has(schluessel)) {
        this.unbenutztSeit.delete(schluessel);
        continue;
      }
      const seit = this.unbenutztSeit.get(schluessel) ?? jetzt;
      this.unbenutztSeit.set(schluessel, seit);
      if (jetzt - seit >= FREIGABE_NACH_MS) {
        URL.revokeObjectURL(objektUrl);
        this.urls.delete(schluessel);
        this.unbenutztSeit.delete(schluessel);
      }
    }
  }

  alleFreigeben(): void {
    for (const objektUrl of this.urls.values()) URL.revokeObjectURL(objektUrl);
    this.urls.clear();
    this.unbenutztSeit.clear();
  }
}
