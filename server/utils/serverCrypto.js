const crypto = require('crypto');

// Encrypts server-held secrets at rest (TOTP seeds) with MFA_ENC_KEY (AES-256-GCM).
// Unlike vault data this CAN be read by the server: it needs the seed to verify codes.
const key = () => Buffer.from(process.env.MFA_ENC_KEY, 'hex');

exports.encryptSecret = (text) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString('base64')).join('.');
};

exports.decryptSecret = (blob) => {
  const [iv, tag, ct] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
};
