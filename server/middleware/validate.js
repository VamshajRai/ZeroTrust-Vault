const { validationResult } = require('express-validator');

module.exports = (req, res, next) => {
  if (!validationResult(req).isEmpty()) return res.status(400).json({ error: 'Invalid input' });
  next();
};
