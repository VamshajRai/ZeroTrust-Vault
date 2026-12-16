const Session = require('../models/Session');
const Device = require('../models/Device');
const mongoose = require('mongoose');
const { audit } = require('../utils/audit');
const { isPrimary } = require('../middleware/verifyJWT');
const { clearRefreshCookie } = require('../utils/tokens');

// One active session per login (rotated tokens in the same family are "used", not active).
// The primary device sees every session; secondary devices only see their own.
exports.list = async (req, res) => {
  const primary = await isPrimary(req);
  const filter = { userId: req.user.id, used: false, revoked: false, expiresAt: mongoose.trusted({ $gt: new Date() }) };
  if (!primary) filter._id = req.user.sid;
  const rows = await Session.find(filter).sort({ createdAt: -1 });
  const devices = await Device.find({ _id: mongoose.trusted({ $in: rows.map((s) => s.deviceId).filter(Boolean) }) });
  const label = new Map(devices.map((d) => [String(d._id), d.label]));
  res.json({
    isPrimary: primary,
    sessions: rows.map((s) => ({
      id: s._id, deviceLabel: label.get(String(s.deviceId)) || 'Unknown device', userAgent: s.userAgent, ip: s.ip,
      lastActive: s.createdAt, current: String(s._id) === req.user.sid,
    })),
  });
};

// Terminating someone else's session is a primary-device privilege.
// Revoking a session kills its whole token family; verifyJWT then rejects its live access token.
exports.revoke = async (req, res) => {
  const s = await Session.findOne({ _id: req.params.id, userId: req.user.id });
  if (!s) return res.status(404).json({ error: 'Not found' });
  if (String(s._id) !== req.user.sid && !(await isPrimary(req)))
    return res.status(403).json({ error: 'Only the primary device can terminate other sessions' });
  await Session.updateMany({ familyId: s.familyId, userId: req.user.id }, { revoked: true });
  audit(req, 'SESSION_REVOKED', { userId: req.user.id, meta: { sessionId: s._id } });
  res.json({ ok: true });
};

exports.revokeAll = async (req, res) => {
  if (!(await isPrimary(req))) return res.status(403).json({ error: 'Only the primary device can do this' });
  await Session.updateMany({ userId: req.user.id }, { revoked: true });
  clearRefreshCookie(res);
  audit(req, 'SESSION_REVOKED', { userId: req.user.id, meta: { all: true } });
  res.json({ ok: true });
};
