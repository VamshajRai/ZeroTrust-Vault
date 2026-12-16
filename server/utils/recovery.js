const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const { checkTotp } = require('./totp');

// 32 symbols (no 0/O/1/I): 10 chars = 50 bits per code.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COUNT = 8;

const normalise = (c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
// Keyed hash: a leaked database alone cannot be used to brute-force the codes.
const hashCode = (c) => crypto.createHmac('sha256', Buffer.from(process.env.MFA_ENC_KEY, 'hex')).update(normalise(c)).digest('hex');

const makeCode = () => {
  let s = '';
  for (let i = 0; i < 10; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
};

// Replaces any previous set. Plaintext codes are returned ONCE and never stored.
exports.regenerateCodes = async (userId) => {
  const codes = Array.from({ length: COUNT }, makeCode);
  await User.findByIdAndUpdate(userId, { recoveryCodes: codes.map((c) => ({ hash: hashCode(c), used: false })) });
  return codes;
};

// Atomically marks one unused code as used (single-use even under concurrent requests).
exports.consumeRecovery = async (user, input) => {
  const hit = await User.findOneAndUpdate(
    { _id: user._id, recoveryCodes: mongoose.trusted({ $elemMatch: { hash: hashCode(input), used: false } }) },
    { $set: { 'recoveryCodes.$.used': true } },
  );
  return !!hit;
};

exports.remaining = (user) => (user.recoveryCodes || []).filter((c) => !c.used).length;

// Returns 'totp' | 'recovery' | null.
exports.checkSecondFactor = async (user, { code, recoveryCode } = {}) => {
  if (recoveryCode) return (await exports.consumeRecovery(user, recoveryCode)) ? 'recovery' : null;
  if (code) return (await checkTotp(user, code)) ? 'totp' : null;
  return null;
};
