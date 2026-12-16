const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const sanitize = require('./middleware/sanitize');
const { globalLimiter } = require('./middleware/rateLimiters');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: { // API responses only; the SPA's CSP is set where the client is hosted
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  },
  referrerPolicy: { policy: 'no-referrer' },
}));
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true })); // strict allow-list
app.use(express.json({ limit: '100kb' })); // bulk backup restore sends up to 50 ciphertexts
app.use(cookieParser());
app.use(sanitize);
app.use(globalLimiter);

app.use('/api/health', require('./routes/health.routes'));
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/vault', require('./routes/vault.routes'));
app.use('/api/sessions', require('./routes/session.routes'));
app.use('/api/devices', require('./routes/device.routes'));
app.use('/api/audit', require('./routes/audit.routes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
