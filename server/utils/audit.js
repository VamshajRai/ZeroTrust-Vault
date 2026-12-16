const AuditLog = require('../models/AuditLog');

// Fire-and-forget: a logging failure must never break the request.
exports.audit = (req, action, { userId = null, success = true, meta = {} } = {}) =>
  AuditLog.create({
    userId, action, success, meta,
    ip: req.ip,
    userAgent: (req.get('user-agent') || '').slice(0, 300),
  }).catch((e) => console.error('audit failed:', e.message));
