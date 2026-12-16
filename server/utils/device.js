const mongoose = require('mongoose');
const Device = require('../models/Device');
const Session = require('../models/Session');
const { audit } = require('./audit');
const { issueSession, signAccess, hashToken, readDeviceToken, newDeviceToken, setDeviceCookie } = require('./tokens');

const PENDING_MS = 10 * 60 * 1000;

exports.parseUA = (ua = '') => {
  const b = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown OS';
  return `${b} on ${o}`;
};

// Full login payload for a device that is allowed in (primary or approved).
exports.sessionPayload = async (req, res, user, device) => {
  const accessToken = await issueSession(req, res, user._id, undefined, device._id);
  audit(req, 'LOGIN_SUCCESS', { userId: user._id, meta: { device: device.label } });
  return {
    accessToken,
    user: { id: user._id, email: user.email, mfaEnabled: user.mfaEnabled, isPrimary: device.status === 'primary' },
    protectedVaultKey: user.protectedVaultKey,
  };
};

const pendingPayload = (user, device) => ({
  pendingApproval: true,
  pendingToken: signAccess(user._id, device._id, 'pending', '10m'),
  deviceLabel: device.label,
});

// Last step of every login (after password and, if enabled, the second factor). Sends the response.
// Zero Trust: valid credentials alone do not grant access from an unknown device.
//   1. no primary exists yet           -> this device becomes PRIMARY
//   2. known primary/trusted device    -> session issued
//   3. unknown device                  -> PENDING until the primary device approves it
//   4. recovery-code login (lost-device flow) -> this device becomes PRIMARY, all others are removed
exports.finishLogin = async (req, res, user, { recovery = false } = {}) => {
  let raw = readDeviceToken(req);
  if (!raw) { raw = newDeviceToken(); setDeviceCookie(res, raw); }
  const deviceHash = hashToken(raw);
  const label = exports.parseUA(req.get('user-agent'));
  const seen = { lastSeenAt: new Date(), ip: req.ip, label };
  let device = await Device.findOne({ userId: user._id, deviceHash });

  if (recovery) {
    await Session.updateMany({ userId: user._id }, { revoked: true });
    await Device.deleteMany({ userId: user._id, deviceHash: mongoose.trusted({ $ne: deviceHash }) });
    device = await Device.findOneAndUpdate(
      { userId: user._id, deviceHash },
      { ...seen, status: 'primary', pendingActive: false, approvedAt: new Date(), $unset: { expiresAt: 1 } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
    audit(req, 'PRIMARY_RECOVERED', { userId: user._id, meta: { device: label } });
    return res.json(await exports.sessionPayload(req, res, user, device));
  }

  if (!device) {
    if (!(await Device.exists({ userId: user._id, status: 'primary' }))) {
      device = await Device.create({ userId: user._id, deviceHash, ...seen, status: 'primary', approvedAt: new Date() });
      audit(req, 'DEVICE_PRIMARY_SET', { userId: user._id, meta: { device: label } });
    } else {
      device = await Device.create({
        userId: user._id, deviceHash, ...seen, status: 'pending', pendingActive: true, expiresAt: new Date(Date.now() + PENDING_MS),
      });
      audit(req, 'NEW_DEVICE_LOGIN', { userId: user._id, meta: { device: label } });
      return res.json(pendingPayload(user, device));
    }
  } else if (device.status === 'pending') { // same device retrying while still waiting
    device = await Device.findByIdAndUpdate(
      device._id, { ...seen, pendingActive: true, expiresAt: new Date(Date.now() + PENDING_MS) }, { returnDocument: 'after' });
    return res.json(pendingPayload(user, device));
  } else {
    await Device.updateOne({ _id: device._id }, seen);
  }
  return res.json(await exports.sessionPayload(req, res, user, device));
};
