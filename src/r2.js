const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const crypto = require('node:crypto');
const path = require('node:path');

function getR2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.R2_BUCKET_NAME || '').trim();
  const publicBaseUrl = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const enabled = Boolean(accountId && accessKeyId && secretAccessKey && bucket && publicBaseUrl);
  return { accountId, accessKeyId, secretAccessKey, bucket, publicBaseUrl, enabled };
}

let cachedClient = null;
let cachedKey = '';

function getClient(cfg) {
  const sig = `${cfg.accountId}:${cfg.accessKeyId}`;
  if (cachedClient && cachedKey === sig) return cachedClient;
  cachedClient = new S3Client({
    region: 'auto',
    endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  cachedKey = sig;
  return cachedClient;
}

async function uploadToR2({ buffer, originalname, mimetype }) {
  const cfg = getR2Config();
  if (!cfg.enabled) return null;

  const ext = path.extname(originalname || '').toLowerCase();
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.png';
  const key = `faithconnect/${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;

  const client = getClient(cfg);
  await client.send(new PutObjectCommand({
    Bucket: cfg.bucket,
    Key: key,
    Body: buffer,
    ContentType: mimetype || 'image/png',
    CacheControl: 'public, max-age=31536000, immutable',
  }));

  return {
    url: `${cfg.publicBaseUrl}/${key}`,
    key,
    storage: 'cloudflare_r2',
  };
}

module.exports = {
  getR2Config,
  uploadToR2,
};
