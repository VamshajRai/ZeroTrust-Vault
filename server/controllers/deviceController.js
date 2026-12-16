const mongoose = require('mongoose');
const Device = require('../models/Device');
const Session = require('../models/Session');
const User = require('../models/User');
const { audit } = require('../utils/audit');
const { sessionPayload } = require('../utils/device');

const notExpired = () => ({ $or: [{ expiresAt: mongoose.trusted({ $exists: false }) }, { expiresAt: mongoose.trusted({ $gt: new Date() }) }] });

exports.list = async (req, res) => {
  const devices = await Device.find({ userId: req.user.id, ...notExpired() }).sort({ firstSeenAt: 1 });
  const me = devices.find((d) => String(d._id) === req.user.deviceId);
  res.json({
    me: { deviceId: req.user.deviceId, isPrimary: me?.status === 'primary' },
    devices: devices.map((d) => ({
      id: d._id, label: d.label, ip: d.ip, status: d.status, current: String(d._id) === req.user.deviceId,
      firstSeenAt: d.firstSeenAt, lastSeenAt: d.lastSeenAt, expiresAt: d.expiresAt,
    })),
  });
};

// ---- primary-device privileges (routes enforce requirePrimary) ----

exports.approve = async (req, res) => {
  const d = await Device.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id, status: 'pending', ...notExpired() },
    { status: 'trusted', approvedAt: new Date(), $unset: { expiresAt: 1 } },
  );
  if (!d) return res.status(404).json({ error: 'Not found' });
  audit(req, 'DEVICE_APPROVED', { userId: req.user.id, meta: { device: d.label } });
  res.json({ ok: true });
};

exports.deny = async (req, res) => {
  const d = await Device.findOneAndDelete({ _id: req.params.id, userId: req.user.id, status: 'pending' });
  if (!d) return res.status(404).json({ error: 'Not found' });
  audit(req, 'DEVICE_DENIED', { userId: req.user.id, meta: { device: d.label } });
  res.json({ ok: true });
};

// Revoke a secondary device: forget it and kill its sessions. Its next login needs approval again.
exports.revoke = async (req, res) => {
  const d = await Device.findOneAndDelete({ _id: req.params.id, userId: req.user.id, status: 'trusted' });
  if (!d) return res.status(404).json({ error: 'Not found' });
  await Session.updateMany({ deviceId: d._id }, { revoked: true });
  audit(req, 'DEVICE_REVOKED', { userId: req.user.id, meta: { device: d.label } });
  res.json({ ok: true });
};

// Hand the primary role to another approved device (needs an elevated token).
exports.transfer = async (req, res) => {
  const target = await Device.findOne({ _id: req.params.id, userId: req.user.id, status: 'trusted' });
  if (!target) return res.status(404).json({ error: 'Not found' });
  await Device.updateOne({ _id: req.user.deviceId }, { status: 'trusted' }); // demote first (one-primary index)
  await Device.updateOne({ _id: target._id }, { status: 'primary' });
  audit(req, 'DEVICE_PRIMARY_TRANSFERRED', { userId: req.user.id, meta: { to: target.label } });
  res.json({ ok: true });
};

// ---- the waiting (pending) device collects its session once the primary approves it ----

exports.poll = async (req, res) => {
  const d = await Device.findOne({ _id: req.user.sid, userId: req.user.id });
  if (!d) return res.json({ status: 'denied' });
  if (d.status === 'pending') return res.json({ status: d.expiresAt && d.expiresAt < new Date() ? 'expired' : 'pending' });

  // Approved: hand over the session exactly once.
  const claimed = await Device.findOneAndUpdate(
    { _id: d._id, pendingActive: true }, { pendingActive: false, lastSeenAt: new Date(), ip: req.ip }, { returnDocument: 'after' });
  if (!claimed) return res.json({ status: 'expired' });
  const user = await User.findById(req.user.id);
  res.json({ status: 'approved', ...(await sessionPayload(req, res, user, claimed)) });
};
