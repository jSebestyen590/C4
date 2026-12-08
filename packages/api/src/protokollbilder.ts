import {
  CopyObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { protokollBildPrefix } from '@c4/shared';

const UPLOAD_GUELTIG_S = 300;
const ANZEIGE_GUELTIG_S = 3600;

/** Images of protocols: same bucket as the profile pictures, prefix `protokollbilder/{protocol id}/`. */
export interface Protokollbilder {
  /** Presigned PUT (fixed size, JPEG) for a new image of the protocol. */
  uploadVorbereiten(
    protokollId: string,
    groesse: number,
  ): Promise<{ uploadUrl: string; schluessel: string }>;
  anzeigeUrl(schluessel: string): Promise<string>;
  /** Copies the given images (keys of `vonId`) into the prefix of `nachId`; same file names. */
  kopieren(vonId: string, nachId: string, schluessel: readonly string[]): Promise<void>;
  /** Deletes every image of the protocol. */
  loeschen(protokollId: string): Promise<void>;
}

export function createProtokollbilder(bucket: string, region: string): Protokollbilder {
  return createPrefixBilder(bucket, region, protokollBildPrefix);
}

/**
 * Image store under `prefix(id)` in the shared bucket; used for the protocols and, with another
 * prefix, for the Anleitungen (`anleitungsbilder.ts`). Besides the protocol interface it can delete single keys.
 */
export function createPrefixBilder(
  bucket: string,
  region: string,
  prefix: (id: string) => string,
): Protokollbilder & { schluesselLoeschen(schluessel: readonly string[]): Promise<void> } {
  const s3 = new S3Client({ region });
  return {
    async uploadVorbereiten(protokollId, groesse) {
      const schluessel = `${prefix(protokollId)}${randomUUID()}.jpg`;
      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: bucket,
          Key: schluessel,
          ContentType: 'image/jpeg',
          ContentLength: groesse,
        }),
        { expiresIn: UPLOAD_GUELTIG_S },
      );
      return { uploadUrl, schluessel };
    },
    anzeigeUrl: (schluessel) =>
      getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: schluessel }), {
        expiresIn: ANZEIGE_GUELTIG_S,
      }),
    async kopieren(vonId, nachId, schluessel) {
      const von = prefix(vonId);
      await Promise.all(
        schluessel.map((k) => {
          if (!k.startsWith(von)) throw new Error('Bild gehört nicht zum Quell-Protokoll');
          return s3.send(
            new CopyObjectCommand({
              Bucket: bucket,
              CopySource: `${bucket}/${k}`,
              Key: `${prefix(nachId)}${k.slice(von.length)}`,
            }),
          );
        }),
      );
    },
    async schluesselLoeschen(schluessel) {
      for (let i = 0; i < schluessel.length; i += 1000) {
        await s3.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: {
              Objects: schluessel.slice(i, i + 1000).map((Key) => ({ Key })),
              Quiet: true,
            },
          }),
        );
      }
    },
    async loeschen(protokollId) {
      let token: string | undefined;
      do {
        const liste = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix(protokollId),
            ContinuationToken: token,
          }),
        );
        const keys = (liste.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
        if (keys.length > 0) {
          await s3.send(
            new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys, Quiet: true } }),
          );
        }
        token = liste.IsTruncated ? liste.NextContinuationToken : undefined;
      } while (token);
    },
  };
}
