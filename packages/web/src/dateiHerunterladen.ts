/** Saves a blob under `name` through a temporary object URL (the `download` attribute works same-origin). */
export function dateiHerunterladen(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Saves a file under `name`. On touch devices it opens the system share sheet with the file
 * ("In Dateien sichern", mail, ...): iOS shows a downloaded PDF in its viewer and then names it after
 * the URL, which for archive objects is a hash. Elsewhere it downloads directly.
 * Must be called right in the click handler (the share sheet needs the user gesture).
 */
export async function dateiSichern(blob: Blob, name: string): Promise<void> {
  const datei = new File([blob], name, { type: blob.type });
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [datei] })) {
    try {
      await navigator.share({ files: [datei] });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  dateiHerunterladen(blob, name);
}
