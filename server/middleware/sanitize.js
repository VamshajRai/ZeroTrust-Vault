// NoSQL-injection defence (express-mongo-sanitize is incompatible with Express 5).
// Strips keys beginning with "$" or containing "." from body/params/query, in place.
function clean(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) delete obj[key];
    else clean(obj[key]);
  }
}

module.exports = function sanitize(req, res, next) {
  clean(req.body);
  clean(req.params);
  clean(req.query);
  next();
};
