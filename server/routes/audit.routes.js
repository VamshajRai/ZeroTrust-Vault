const router = require('express').Router();
const { verifyJWT, requireScope } = require('../middleware/verifyJWT');
const c = require('../controllers/auditController');

router.get('/', verifyJWT, requireScope('full'), c.list);

module.exports = router;
