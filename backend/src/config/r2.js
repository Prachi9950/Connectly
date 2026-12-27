import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from './env.js';

const PRESIGN_EXPIRY_SECONDS = 5 * 60; // Strictly 5 minutes

export function isR2Configured() {
  const { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl } = env.r2;
  return Boolean(
    accountId &&
      accessKeyId &&
      secretAccessKey &&
      bucketName &&
      publicUrl &&
      !accountId.startsWith('your_')
  );
}

let cachedClient = null;

function getR2Client() {
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: `https://${env.r2.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.r2.accessKeyId,
        secretAccessKey: env.r2.secretAccessKey,
      },
    });
  }
  return cachedClient;
}

export async function createPresignedPutUrl({ key, contentType }) {
  const client = getR2Client();
  const command = new PutObjectCommand({
    Bucket: env.r2.bucketName,
    Key: key,
    ContentType: contentType,
    CacheControl: 'public, max-age=31536000, immutable',
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: PRESIGN_EXPIRY_SECONDS,
  });

  const publicUrl = `${env.r2.publicUrl}/${key}`;

  return {
    uploadUrl,
    publicUrl,
    key,
    expiresIn: PRESIGN_EXPIRY_SECONDS,
  };
}
