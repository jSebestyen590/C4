import { anleitungBildPrefix } from '@c4/shared';
import { createPrefixBilder } from './protokollbilder';

/** Images of Anleitungen: same bucket as the profile pictures, prefix `anleitungsbilder/{Anleitung id}/`. */
export interface Anleitungsbilder {
  /** Presigned PUT (fixed size, JPEG) for a new image of the Anleitung. */
  uploadVorbereiten(
    anleitungId: string,
    groesse: number,
  ): Promise<{ uploadUrl: string; schluessel: string }>;
  anzeigeUrl(schluessel: string): Promise<string>;
  /** Deletes the given image keys. */
  schluesselLoeschen(schluessel: readonly string[]): Promise<void>;
  /** Deletes every image of the Anleitung (prefix delete). */
  loeschen(anleitungId: string): Promise<void>;
}

export function createAnleitungsbilder(bucket: string, region: string): Anleitungsbilder {
  return createPrefixBilder(bucket, region, anleitungBildPrefix);
}
