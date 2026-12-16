const argon2 = require('argon2');
const User = require('../models/User');
const Session = require('../models/Session');
const Device = require('../models/Device');
const VaultItem = require('../models/VaultItem');
const { audit } = require('../utils/audit');
const { checkSecondFactor } = require('../utils/recovery');
const { isLocked, registerFailure, clearFailures } = require('../utils/lockout');
const { signAccess, clearRefreshCookie } = require('../utils/tokens');
const { hashAuthKey } = require('./authController');

// Continuous verification: sensitive actions need a fresh proof (password + MFA) even though
// the user is already logged in. Success yields a 5-minute "elevated" token.
exports.reauth = async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user || isLocked(user)) return res.status(401).json({ error: 'Verification failed' });

  const ok = await argon2.verify(user.authVerifier, req.body.authKey).catch(() => false);
  const factor = user.mfaEnabled ? await checkSecondFactor(user, req.body) : 'none';
  if (!ok || !factor) {
    await registerFailure(req, user, 'REAUTH', { reason: ok ? 'bad_mfa' : 'bad_password' });
    return res.status(401).json({ error: 'Verification failed' });
  }
  if (factor === 'recovery') audit(req, 'MFA_RECOVERY_USED', { userId: user._id, meta: { stage: 'reauth' } });
  await clearFailures(user._id);
  audit(req, 'REAUTH', { userId: user._id });
  res.json({ elevatedToken: signAccess(user._id, req.user.sid, 'elevated', '5m'), protectedVaultKey: user.protectedVaultKey });
};

// The browser re-wraps the SAME vault key under a new master password, so no item is re-encrypted.
exports.changePassword = async (req, res) => {
  const { authKey, kdfSalt, kdfParams, protectedVaultKey } = req.body;
  await User.findByIdAndUpdate(req.user.id, {
    authVerifier: await hashAuthKey(authKey), kdfSalt, kdfParams, protectedVaultKey,
  });
  await Session.updateMany({ userId: req.user.id }, { revoked: true }); // log out everywhere
  clearRefreshCookie(res);
  audit(req, 'PASSWORD_CHANGED', { userId: req.user.id });
  res.json({ ok: true });
};

exports.deleteAccount = async (req, res) => {
  const id = req.user.id;
  await VaultItem.deleteMany({ userId: id });
  await Session.deleteMany({ userId: id });
  await Device.deleteMany({ userId: id });
  await User.deleteOne({ _id: id });
  clearRefreshCookie(res);
  audit(req, 'ACCOUNT_DELETED', { userId: id });
  res.json({ ok: true });
};
