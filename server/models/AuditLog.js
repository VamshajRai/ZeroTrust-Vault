const mongoose = require('mongoose');

const ACTIONS = [
  'REGISTER', 'ACCOUNT_DELETED', 'LOGIN_SUCCESS', 'LOGIN_FAIL', 'ACCOUNT_LOCKED', 'LOGOUT',
  'MFA_ENABLED', 'MFA_DISABLED', 'MFA_FAIL', 'MFA_RECOVERY_USED', 'MFA_RECOVERY_REGEN', 'REAUTH', 'PASSWORD_CHANGED',
  'VAULT_CREATE', 'VAULT_UPDATE', 'VAULT_DELETE', 'VAULT_EXPORT', 'VAULT_IMPORT',
  'SESSION_REVOKED', 'TOKEN_REUSE',
  'NEW_DEVICE_LOGIN', 'DEVICE_PRIMARY_SET', 'DEVICE_APPROVED', 'DEVICE_DENIED', 'DEVICE_REVOKED',
  'DEVICE_PRIMARY_TRANSFERRED', 'PRIMARY_RECOVERED',
];

const auditSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true, default: null },
  action: { type: String, enum: ACTIONS, required: true },
  success: { type: Boolean, default: true },
  ip: String,
  userAgent: String,
  meta: { type: Object, default: {} }, // non-sensitive only (e.g. item id)
  createdAt: { type: Date, default: Date.now, index: { expires: 60 * 60 * 24 * 90 } },
});

module.exports = mongoose.model('AuditLog', auditSchema);
module.exports.ACTIONS = ACTIONS;
