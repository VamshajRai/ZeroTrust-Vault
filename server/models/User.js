const mongoose = require('mongoose');

const encBlob = { ciphertext: String, iv: String };

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  authVerifier: { type: String, required: true },        // argon2id(authKey), never the password
  kdfSalt: { type: String, required: true },             // base64, public
  kdfParams: {                                           // Argon2id params used by the browser
    memoryKiB: { type: Number, default: 65536 },
    iterations: { type: Number, default: 3 },
    parallelism: { type: Number, default: 1 },
  },
  protectedVaultKey: { type: encBlob, required: true },  // vault key wrapped by browser enc key
  mfaEnabled: { type: Boolean, default: false },
  mfaSecretEnc: { type: String },                        // TOTP secret encrypted with MFA_ENC_KEY
  mfaLastStep: { type: Number, default: 0 },             // blocks TOTP replay
  recoveryCodes: [{ _id: false, hash: String, used: { type: Boolean, default: false } }], // HMAC of single-use codes
  failedAttempts: { type: Number, default: 0 },
  lockUntil: { type: Date },
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
