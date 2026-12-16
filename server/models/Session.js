const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  deviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', index: true },
  tokenHash: { type: String, required: true, unique: true }, // SHA-256 of refresh token
  familyId: { type: String, required: true, index: true },   // rotation chain, for reuse detection
  userAgent: String,
  ip: String,
  used: { type: Boolean, default: false },
  revoked: { type: Boolean, default: false },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }, // TTL auto-delete
}, { timestamps: true });

module.exports = mongoose.model('Session', sessionSchema);
