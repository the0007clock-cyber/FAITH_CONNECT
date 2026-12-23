const crypto = require('node:crypto');

function getCloudinaryConfig() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || 'nutsk0gs').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  const uploadPreset = (process.env.CLOUDINARY_UPLOAD_PRESET || 'FAITH_CONNECT_MEDIA').trim();
  const folder = (process.env.CLOUDINARY_FOLDER || 'faithconnect').trim().replace(/^\/+|\/+$/g, '');

  const canSigned = Boolean(cloudName && apiKey && apiSecret);
  const canUnsigned = Boolean(cloudName && uploadPreset);
  const enabled = canSigned || canUnsigned;

  return { cloudName, apiKey, apiSecret, uploadPreset, folder, canSigned, canUnsigned, enabled };
}

function signParams(params, apiSecret) {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');
}

async function uploadToCloudinary({ buffer, originalname, mimetype }) {
  const cfg = getCloudinaryConfig();
  if (!cfg.enabled) return null;

  const form = new FormData();
  const blob = new Blob([buffer], { type: mimetype || 'image/png' });
  form.append('file', blob, originalname || 'upload.png');
  if (cfg.folder) form.append('folder', cfg.folder);

  if (cfg.canSigned) {
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = { timestamp };
    if (cfg.folder) paramsToSign.folder = cfg.folder;
    form.append('api_key', cfg.apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signParams(paramsToSign, cfg.apiSecret));
  } else {
    form.append('upload_preset', cfg.uploadPreset);
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudName)}/image/upload`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) {
    throw new Error(data.error?.message || `Cloudinary upload failed (${res.status})`);
  }

  return {
    url: data.secure_url,
    public_id: data.public_id,
    folder: cfg.folder,
    storage: 'cloudinary',
  };
}

module.exports = {
  getCloudinaryConfig,
  uploadToCloudinary,
};
