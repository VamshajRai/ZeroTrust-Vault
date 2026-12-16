const User = require('../models/User');
const { audit } = require('./audit');

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

exports.isLocked = (u) => !!(u.lockUntil && u.lockUntil > new Date());

// Shared by login, MFA and re-auth: every failed proof counts toward the same lockout.
exports.registerFailure = async (req, user, action, meta = {}) => {
  const u = await User.findByIdAndUpdate(user._id, { $inc: { failedAttempts: 1 } }, { returnDocument: 'after' });
  audit(req, action, { userId: user._id, success: false, meta });
  if (u.failedAttempts >= MAX_ATTEMPTS) {
    await User.findByIdAndUpdate(user._id, { failedAttempts: 0, lockUntil: new Date(Date.now() + LOCK_MS) });
    audit(req, 'ACCOUNT_LOCKED', { userId: user._id, success: false });
  }
};

exports.clearFailures = (id) => User.findByIdAndUpdate(id, { failedAttempts: 0, $unset: { lockUntil: 1 } });
