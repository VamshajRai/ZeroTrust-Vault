const router = require('express').Router();
const { param } = require('express-validator');
const validate = require('../middleware/validate');
const { verifyJWT, requireScope, requirePrimary } = require('../middleware/verifyJWT');
const c = require('../controllers/deviceController');

const id = param('id').isMongoId();

router.use(verifyJWT);
router.get('/', requireScope('full'), c.list);

// Only the primary device may approve, deny, revoke or hand over the primary role.
router.post('/:id/approve', requireScope('full'), requirePrimary, id, validate, c.approve);
router.post('/:id/deny', requireScope('full'), requirePrimary, id, validate, c.deny);
router.delete('/:id', requireScope('full'), requirePrimary, id, validate, c.revoke);
router.post('/:id/transfer', requireScope('elevated'), requirePrimary, id, validate, c.transfer);

module.exports = router;
