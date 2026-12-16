const router = require('express').Router();
const { body, param } = require('express-validator');
const validate = require('../middleware/validate');
const { verifyJWT, requireScope } = require('../middleware/verifyJWT');
const c = require('../controllers/vaultController');

// Export needs a fresh re-authentication ("elevated" token); it is registered before the
// router-wide "full scope" gate below.
router.get('/export', verifyJWT, requireScope('elevated'), c.export);

// Zero Trust: every other vault route needs a valid token with the full scope.
router.use(verifyJWT, requireScope('full'));

const id = param('id').isMongoId();
const ciphertext = (f) => f.isString().isLength({ min: 1, max: 20000 }).matches(/^[A-Za-z0-9+/]+={0,2}$/);
const iv = (f) => f.isString().matches(/^[A-Za-z0-9+/]{16}$/); // 12 bytes
const blob = [ciphertext(body('ciphertext')), iv(body('iv'))];

router.get('/', c.list);
router.post('/', blob, validate, c.create);
router.post('/bulk', body('items').isArray({ min: 1, max: 50 }), ciphertext(body('items.*.ciphertext')), iv(body('items.*.iv')), validate, c.bulk);
router.put('/:id', id, blob, validate, c.update);
router.delete('/:id', id, validate, c.remove);

module.exports = router;
