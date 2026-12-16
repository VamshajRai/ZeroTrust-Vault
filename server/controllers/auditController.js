const AuditLog = require('../models/AuditLog');

const PAGE = 30;

// A user can only ever read their own events.
exports.list = async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const rows = await AuditLog.find({ userId: req.user.id })
    .sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE + 1);
  res.json({
    page,
    hasMore: rows.length > PAGE,
    items: rows.slice(0, PAGE).map((r) => ({
      id: r._id, action: r.action, success: r.success, ip: r.ip, userAgent: r.userAgent, createdAt: r.createdAt,
    })),
  });
};
