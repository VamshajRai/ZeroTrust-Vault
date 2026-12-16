const QRCode = require('qrcode');
const User = require('../models/User');
const { audit } = require('../utils/audit');
const { encryptSecret } = require('../utils/serverCrypto');
const { checkTotp, newSecret } = require('../utils/totp');
const { regenerateCodes, consumeRecovery, remaining } = require('../utils/recovery');
const { isLocked, registerFailure, clearFailures } = require('../utils/lockout');
const { revokeCookieSession } = require('../utils/tokens');
const { finishLogin } = require('../utils/device');

// Step 1: create a pending TOTP secret and QR code (MFA is not active until confirmed).
exports.setup = async (req, res) => {
  const user = await User.findById(req.user.id);
  if (user.mfaEnabled) return res.status(409).json({ error: 'MFA already enabled' });
  const secret = newSecret(user.email);
  await User.findByIdAndUpdate(user._id, { mfaSecretEnc: encryptSecret(secret.base32) });
  res.json({ qr: await QRCode.toDataURL(secret.otpauth_url), secret: secret.base32 });
};

// Step 2: prove the authenticator works by entering a code, then switch MFA on.
// Single-use recovery codes are issued now (shown once, stored only as keyed hashes).
exports.enable = async (req, res) => {
  const user = await User.findById(req.user.id);
  if (user.mfaEnabled) return res.status(409).json({ error: 'MFA already enabled' });
  if (!(await checkTotp(user, req.body.code, false))) {
    audit(req, 'MFA_FAIL', { userId: user._id, success: false, meta: { stage: 'enable' } });
    return res.status(400).json({ error: 'Invalid code' });
  }
  await User.findByIdAndUpdate(user._id, { mfaEnabled: true });
  const recoveryCodes = await regenerateCodes(user._id);
  audit(req, 'MFA_ENABLED', { userId: user._id });
  res.json({ ok: true, recoveryCodes });
};

exports.recoveryStatus = async (req, res) => {
  const user = await User.findById(req.user.id);
  res.json({ remaining: remaining(user) });
};

// Needs an elevated token (fresh password + second factor). Invalidates the previous set.
exports.recoveryRegenerate = async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user.mfaEnabled) return res.status(409).json({ error: 'Enable MFA first' });
  const recoveryCodes = await regenerateCodes(user._id);
  audit(req, 'MFA_RECOVERY_REGEN', { userId: user._id });
  res.json({ recoveryCodes });
};

// Turning MFA off weakens the account, so the route requires an elevated token (fresh password +
// second factor) AND the primary device. The TOTP seed and all recovery codes are destroyed.
exports.disable = async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user.mfaEnabled) return res.status(409).json({ error: 'MFA is not enabled' });
  await User.findByIdAndUpdate(user._id, {
    mfaEnabled: false, mfaLastStep: 0, recoveryCodes: [], $unset: { mfaSecretEnc: 1 },
  });
  audit(req, 'MFA_DISABLED', { userId: user._id });
  res.json({ ok: true });
};

// Login step 2 (token scope must be "mfa"): a TOTP code OR a single-use recovery code.
// A recovery code means "I lost my device": the logging-in device becomes the primary device.
exports.verify = async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user || !user.mfaEnabled || isLocked(user)) return res.status(401).json({ error: 'Verification failed' });

  const { code, recoveryCode } = req.body;
  const ok = recoveryCode ? await consumeRecovery(user, recoveryCode) : await checkTotp(user, code);
  if (!ok) {
    await registerFailure(req, user, 'MFA_FAIL', { stage: 'login', recovery: !!recoveryCode });
    return res.status(401).json({ error: 'Invalid code' });
  }
  if (recoveryCode) audit(req, 'MFA_RECOVERY_USED', { userId: user._id });
  await clearFailures(user._id);
  await revokeCookieSession(req, user._id);
  await finishLogin(req, res, user, { recovery: !!recoveryCode });
};
