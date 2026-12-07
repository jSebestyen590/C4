import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { feedbackBildPrefix, type FeedbackBildUpload } from '@c4/shared';

const UPLOAD_GUELTIG_S = 300;
const ANZEIGE_GUELTIG_S = 3600;

const ENDUNG: Record<FeedbackBildUpload['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Images of Feedback: same bucket as the profile pictures, key `feedbackbilder/{sub}/{uuid}.{ext}`.
 * The upload happens before the Feedback exists, so the prefix is the uploading member's sub.
 */
export interface Feedbackbilder {
  /** Presigned PUT (fixed size and type) for a new image of the member. */
  uploadVorbereiten(
    sub: string,
    contentType: FeedbackBildUpload['contentType'],
    groesse: number,
  ): Promise<{ uploadUrl: string; key: string }>;
  anzeigeUrl(key: string): Promise<string>;
  /** Deletes one image. */
  loeschen(key: string): Promise<void>;
}

export function createFeedbackbilder(bucket: string, region: string): Feedbackbilder {
  const s3 = new S3Client({ region });
  return {
    async uploadVorbereiten(sub, contentType, groesse) {
      const key = `${feedbackBildPrefix(sub)}${randomUUID()}.${ENDUNG[contentType]}`;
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
