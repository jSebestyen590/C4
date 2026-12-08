/** Shared helpers of the hash chains (Finanzen journal, Schulungen). */

/** `prev_hash` of the first entry of a chain (and the counter's `letzter_hash` before the first one). */
export const GENESIS_HASH = '0'.repeat(64);

export type Kanonisch = string | number | boolean | null | Kanonisch[] | { [k: string]: Kanonisch };

/**
 * JCS-like serialisation (RFC 8785 in spirit): object keys sorted by UTF-16 code units, no
 * whitespace, strings NFC-normalised and escaped like `JSON.stringify`. Only strings, safe
 * integers, booleans, null, arrays and objects are allowed; anything else throws.
 */
export function kanonischJson(wert: unknown): string {
  if (wert === null) return 'null';
  switch (typeof wert) {
    case 'string':
      return JSON.stringify(wert.normalize('NFC'));
    case 'boolean':
      return wert ? 'true' : 'false';
    case 'number':
      if (!Number.isSafeInteger(wert)) throw new Error(`Nicht kanonisierbare Zahl: ${wert}`);
      return String(wert === 0 ? 0 : wert);
    case 'object': {
      if (Array.isArray(wert)) return `[${wert.map(kanonischJson).join(',')}]`;
      const objekt = wert as Record<string, unknown>;
      const schluessel = Object.keys(objekt).sort();
      return `{${schluessel
        .map((k) => `${JSON.stringify(k.normalize('NFC'))}:${kanonischJson(objekt[k])}`)
        .join(',')}}`;
    }
    default:
      throw new Error(`Nicht kanonisierbarer Wert vom Typ ${typeof wert}`);
  }
}

/** SHA-256 as lower-case hex. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
