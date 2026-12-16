const mongoose = require('mongoose');

// A "device" is a browser holding a long-lived device cookie (only its SHA-256 is stored).
//   primary : the first fully authenticated device; the only one that can manage the others
//   trusted : approved secondary device
//   pending : logged in with valid credentials but waiting for the primary device to approve
const deviceSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  deviceHash: { type: String, required: true },
  label: String,
  ip: String,
  status: { type: String, enum: ['primary', 'trusted', 'pending'], required: true },
  pendingActive: { type: Boolean, default: false }, // lets a pending device collect its session exactly once
  firstSeenAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now },
  approvedAt: Date,
  expiresAt: { type: Date, index: { expires: 0 } }, // set only while pending; TTL removes stale requests
});

deviceSchema.index({ userId: 1, deviceHash: 1 }, { unique: true });
// At most one primary device per user, enforced by the database.
deviceSchema.index({ userId: 1 }, { name: 'one_primary_per_user', unique: true, partialFilterExpression: { status: 'primary' } });

module.exports = mongoose.model('Device', deviceSchema);
