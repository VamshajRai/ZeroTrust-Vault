const rateLimit = require('express-rate-limit');

const make = (windowMs, limit, message, extra = {}) =>
  rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, message: { error: message }, ...extra });

exports.globalLimiter = make(15 * 60 * 1000, 600, 'Too many requests, slow down.');
// Counts only failed logins (status >= 400), so normal use is never throttled.
exports.loginLimiter = make(15 * 60 * 1000, 10, 'Too many login attempts, try again later.', { skipSuccessfulRequests: true });
exports.registerLimiter = make(60 * 60 * 1000, 10, 'Too many registrations, try again later.');
