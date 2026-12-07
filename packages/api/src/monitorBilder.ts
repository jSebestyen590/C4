import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { MONITOR_BILD_PREFIX, type MonitorBildUpload } from '@c4/shared';

const UPLOAD_GUELTIG_S = 300;
const ANZEIGE_GUELTIG_S = 3600;

const ENDUNG: Record<MonitorBildUpload['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Images of the Monitor resources (pictures, side images, own code logos): same bucket as the
 * profile pictures, key `monitorbilder/{uuid}.{ext}`. The upload happens before the resource exists.
 */
export interface Monitorbilder {
  /** Presigned PUT (fixed size and type) for a new image. */
  uploadVorbereiten(
    contentType: MonitorBildUpload['contentType'],
    groesse: number,
  ): Promise<{ uploadUrl: string; key: string }>;
  /** Presigned GET, valid for one hour. */
  anzeigeUrl(key: string): Promise<string>;
  /** Deletes one image. */
  loeschen(key: string): Promise<void>;
}

export function createMonitorbilder(bucket: string, region: string): Monitorbilder {
  const s3 = new S3Client({ region });
  return {
    async uploadVorbereiten(contentType, groesse) {
      const key = `${MONITOR_BILD_PREFIX}${randomUUID()}.${ENDUNG[contentType]}`;
      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: groesse,
        }),
        { expiresIn: UPLOAD_GUELTIG_S },
      );
      return { uploadUrl, key };
    },
    anzeigeUrl: (key) =>
      getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: ANZEIGE_GUELTIG_S,
      }),
    async loeschen(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}
