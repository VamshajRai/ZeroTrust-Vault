const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const Session = require('../models/Session');

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEVICE_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const COOKIE = 'rt';
const DEVICE_COOKIE = 'did';

exports.signAccess = (userId, sid, scope = 'full', expiresIn = '15m') =>
  jwt.sign({ sub: String(userId), sid: String(sid), scope }, process.env.JWT_ACCESS_SECRET,
    { algorithm: 'HS256', expiresIn, issuer: 'zt-vault' });

// Pinning the algorithm blocks alg:none / algorithm-confusion attacks.
exports.verifyAccess = (token) =>
  jwt.verify(token, process.env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'zt-vault' });

exports.hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

const cookieOpts = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production', // browsers also accept Secure on localhost
  sameSite: 'strict',
  path: '/api/auth',
});

exports.clearRefreshCookie = (res) => res.clearCookie(COOKIE, cookieOpts());
exports.REFRESH_COOKIE = COOKIE;

// Long-lived random device identifier (httpOnly). Only its hash is stored server-side.
exports.readDeviceToken = (req) => req.cookies?.[DEVICE_COOKIE];
exports.newDeviceToken = () => crypto.randomBytes(32).toString('base64url');
exports.setDeviceCookie = (res, raw) => res.cookie(DEVICE_COOKIE, raw, { ...cookieOpts(), maxAge: DEVICE_TTL_MS });

// A fresh login from a browser that still holds an old refresh cookie replaces that session,
// so reloads/re-logins don't pile up phantom "devices" in the session list.
exports.revokeCookieSession = async (req, userId) => {
  const raw = req.cookies?.[COOKIE];
  if (!raw) return;
  const s = await Session.findOne({ tokenHash: exports.hashToken(raw) });
  if (s && String(s.userId) === String(userId)) await Session.updateMany({ familyId: s.familyId }, { revoked: true });
};

// Creates a session (stores only the SHA-256 of the refresh token), sets the cookie,
// and returns a fresh access token bound to that session (and to the device it belongs to).
exports.issueSession = async (req, res, userId, familyId, deviceId) => {
  const raw = crypto.randomBytes(64).toString('base64url');
  const session = await Session.create({
    userId,
    deviceId,
    tokenHash: exports.hashToken(raw),
    familyId: familyId || crypto.randomUUID(),
    userAgent: (req.get('user-agent') || '').slice(0, 300),
    ip: req.ip,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  res.cookie(COOKIE, raw, { ...cookieOpts(), maxAge: REFRESH_TTL_MS });
  return exports.signAccess(userId, session._id);
};
