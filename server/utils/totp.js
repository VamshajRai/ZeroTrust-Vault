const mongoose = require('mongoose');
const speakeasy = require('speakeasy');
const User = require('../models/User');
const { decryptSecret } = require('./serverCrypto');

// Verifies a 6-digit TOTP (±1 step of clock drift). When `consume` is true the time-step is
// recorded atomically so the same code can never be used twice (replay protection).
exports.checkTotp = async (user, code, consume = true) => {
  if (!user.mfaSecretEnc) return false;
  const secret = decryptSecret(user.mfaSecretEnc);
  const hit = speakeasy.totp.verifyDelta({ secret, encoding: 'base32', token: code, window: 1 });
  if (!hit) return false;
  if (!consume) return true;
  const step = Math.floor(Date.now() / 30000) + hit.delta;
  const claimed = await User.findOneAndUpdate(
    { _id: user._id, mfaLastStep: mongoose.trusted({ $lt: step }) },
    { mfaLastStep: step },
  );
  return !!claimed;
};

exports.newSecret = (email) => speakeasy.generateSecret({ name: `ZeroTrustVault (${email})`, length: 20 });
