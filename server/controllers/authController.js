const crypto = require('crypto');
const mongoose = require('mongoose');
const argon2 = require('argon2');
const User = require('../models/User');
const Session = require('../models/Session');
const { audit } = require('../utils/audit');
const { isLocked, registerFailure, clearFailures } = require('../utils/lockout');
const { issueSession, revokeCookieSession, signAccess, hashToken, clearRefreshCookie, REFRESH_COOKIE } = require('../utils/tokens');
const { finishLogin } = require('../utils/device');

const GENERIC = 'Invalid credentials or account temporarily locked';
const DEFAULT_KDF = { memoryKiB: 65536, iterations: 3, parallelism: 1 };

// Server-side hash of the client's auth key. Stolen DB values can't be replayed to log in.
const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
exports.hashAuthKey = (authKey) => argon2.hash(authKey, ARGON_OPTS);

// Used for unknown emails so response time doesn't reveal whether an account exists.
let dummyHash;
const getDummyHash = async () => (dummyHash ||= await argon2.hash('dummy-auth-key', ARGON_OPTS));

// Deterministic fake salt so /prelogin looks identical for real and non-existent emails.
const fakeSalt = (email) =>
  crypto.createHmac('sha256', process.env.FAKE_SALT_SECRET).update(email).digest().subarray(0, 16).toString('base64');

exports.prelogin = async (req, res) => {
  const email = req.body.email.toLowerCase();
  const user = await User.findOne({ email }).select('kdfSalt kdfParams');
  res.json({
    kdfSalt: user ? user.kdfSalt : fakeSalt(email),
    kdfParams: user ? user.kdfParams : DEFAULT_KDF,
  });
};

exports.register = async (req, res) => {
  const { email, authKey, kdfSalt, kdfParams, protectedVaultKey } = req.body;
  if (await User.exists({ email: email.toLowerCase() }))
    return res.status(409).json({ error: 'Could not register with that email' });

  const user = await User.create({ email, kdfSalt, kdfParams, protectedVaultKey, authVerifier: await exports.hashAuthKey(authKey) });
  audit(req, 'REGISTER', { userId: user._id });
  res.status(201).json({ ok: true });
};

exports.login = async (req, res) => {
  const { email, authKey } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });

  if (!user) {
    await argon2.verify(await getDummyHash(), authKey).catch(() => {});
    audit(req, 'LOGIN_FAIL', { success: false, meta: { reason: 'unknown_email' } });
    return res.status(401).json({ error: GENERIC });
  }
  if (isLocked(user)) {
    audit(req, 'LOGIN_FAIL', { userId: user._id, success: false, meta: { reason: 'locked' } });
    return res.status(401).json({ error: GENERIC });
  }

  const ok = await argon2.verify(user.authVerifier, authKey).catch(() => false);
  if (!ok) {
    await registerFailure(req, user, 'LOGIN_FAIL', { reason: 'bad_credentials' });
    return res.status(401).json({ error: GENERIC });
  }

  // Zero Trust: with MFA on, the password alone yields no session and no wrapped vault key.
  if (user.mfaEnabled) {
    return res.json({ mfaRequired: true, mfaToken: signAccess(user._id, 'none', 'mfa', '5m') });
  }

  await clearFailures(user._id);
  await revokeCookieSession(req, user._id);
  await finishLogin(req, res, user); // primary / trusted -> session, unknown device -> pending approval
};

// Refresh-token rotation with reuse detection.
exports.refresh = async (req, res) => {
  const raw = req.cookies?.[REFRESH_COOKIE];
  if (!raw) return res.status(401).json({ error: 'No session' });
  const tokenHash = hashToken(raw);

  // Atomic claim: only one request can consume a given token.
  const session = await Session.findOneAndUpdate(
    { tokenHash, used: false, revoked: false, expiresAt: mongoose.trusted({ $gt: new Date() }) },
    { used: true },
  );

  if (!session) {
    const old = await Session.findOne({ tokenHash });
    if (old && old.used) { // an already-rotated token came back: assume it was stolen
      await Session.updateMany({ familyId: old.familyId }, { revoked: true });
      audit(req, 'TOKEN_REUSE', { userId: old.userId, success: false });
    }
    clearRefreshCookie(res);
    return res.status(401).json({ error: 'Session expired' });
  }

  const accessToken = await issueSession(req, res, session.userId, session.familyId, session.deviceId);
  res.json({ accessToken });
};

exports.logout = async (req, res) => {
  const raw = req.cookies?.[REFRESH_COOKIE];
  if (raw) {
    const s = await Session.findOneAndUpdate({ tokenHash: hashToken(raw) }, { revoked: true });
    if (s) {
      await Session.updateMany({ familyId: s.familyId }, { revoked: true }); // kills the live access token too
      audit(req, 'LOGOUT', { userId: s.userId });
    }
  }
  clearRefreshCookie(res);
  res.json({ ok: true });
};
