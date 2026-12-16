const router = require('express').Router();
const { param } = require('express-validator');
const validate = require('../middleware/validate');
const { verifyJWT, requireScope } = require('../middleware/verifyJWT');
const c = require('../controllers/sessionController');

router.use(verifyJWT, requireScope('full'));
router.get('/', c.list);
router.delete('/', c.revokeAll);
router.delete('/:id', param('id').isMongoId(), validate, c.revoke);

module.exports = router;
