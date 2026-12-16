// Generic responses only: never leak stack traces or internals.
exports.notFound = (req, res) => res.status(404).json({ error: 'Not found' });

// eslint-disable-next-line no-unused-vars
exports.errorHandler = (err, req, res, next) => {
  if (process.env.NODE_ENV !== 'production') console.error(err);
  const status = err.status && err.status < 500 ? err.status : 500;
  // Body-parser messages echo the offending input, so use fixed text for those.
  const msg = status === 500 ? 'Internal server error'
    : err.type === 'entity.parse.failed' ? 'Malformed request body'
    : err.type === 'entity.too.large' ? 'Request body too large'
    : err.message;
  res.status(status).json({ error: msg });
};
