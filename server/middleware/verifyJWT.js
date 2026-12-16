const { verifyAccess } = require('../utils/tokens');
const Session = require('../models/Session');
const Device = require('../models/Device');

// Scopes whose "sid" is not a session id (mfa: none, pending: the waiting device's id).
const NO_SESSION = new Set(['mfa', 'pending']);

// Authentication: every protected request must carry a valid, unexpired access token AND
// belong to a session that has not been revoked (so revoking a device takes effect immediately,
// not 15 minutes later).
exports.verifyJWT = async (req, res, next) => {
  const h = req.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const p = verifyAccess(token);
    let deviceId = '';
    if (!NO_SESSION.has(p.scope)) {
      const s = await Session.findOne({ _id: p.sid, revoked: false }).select('deviceId');
      if (!s) throw new Error('revoked');
      deviceId = s.deviceId ? String(s.deviceId) : '';
    }
    req.user = { id: p.sub, sid: p.sid, scope: p.scope, deviceId };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// Least privilege: limits a token to the scope an endpoint expects (full / mfa / elevated / pending).
exports.requireScope = (...scopes) => (req, res, next) =>
  scopes.includes(req.user?.scope) ? next() : res.status(403).json({ error: 'Insufficient scope' });

exports.isPrimary = async (req) =>
  !!req.user.deviceId && !!(await Device.exists({ _id: req.user.deviceId, userId: req.user.id, status: 'primary' }));

// Device management is reserved for the primary device (checked against the DB on every call).
exports.requirePrimary = async (req, res, next) =>
  (await exports.isPrimary(req)) ? next() : res.status(403).json({ error: 'Only the primary device can do this' });
