const router = require('express').Router();
const { body } = require('express-validator');
const validate = require('../middleware/validate');
const { verifyJWT, requireScope, requirePrimary } = require('../middleware/verifyJWT');
const { loginLimiter, registerLimiter } = require('../middleware/rateLimiters');
const auth = require('../controllers/authController');
const mfa = require('../controllers/mfaController');
const account = require('../controllers/accountController');
const devices = require('../controllers/deviceController');

const email = body('email').isString().isLength({ max: 254 }).isEmail();
const b64 = (field, re) => body(field).isString().matches(re);
const authKey = b64('authKey', /^[A-Za-z0-9+/]{43}=$/);            // 32 bytes
const salt = b64('kdfSalt', /^[A-Za-z0-9+/]{22}==$/);               // 16 bytes
const code = body('code').isString().matches(/^\d{6}$/);
// Second factor: either a 6-digit TOTP code or a recovery code (XXXXX-XXXXX), at least one.
const factor = [
  body('code').optional().isString().matches(/^\d{6}$/),
  body('recoveryCode').optional().isString().matches(/^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$/),
  body().custom((b) => !!(b.code || b.recoveryCode)),
];
const keyMaterial = [
  salt,
  body('kdfParams').isObject(),
  body('kdfParams.memoryKiB').isInt({ min: 19456, max: 262144 }),   // server enforces a cost floor
  body('kdfParams.iterations').isInt({ min: 2, max: 10 }),
  body('kdfParams.parallelism').isInt({ min: 1, max: 1 }),
  body('protectedVaultKey').isObject(),
  b64('protectedVaultKey.ciphertext', /^[A-Za-z0-9+/]{20,200}={0,2}$/),
  b64('protectedVaultKey.iv', /^[A-Za-z0-9+/]{16}$/),               // 12 bytes
];

// Public
router.post('/prelogin', email, validate, auth.prelogin);
router.post('/register', registerLimiter, email, authKey, keyMaterial, validate, auth.register);
router.post('/login', loginLimiter, email, authKey, validate, auth.login);
router.post('/refresh', auth.refresh);
router.post('/logout', auth.logout);

// MFA login step: only a token with scope "mfa" is accepted
router.post('/mfa/verify', loginLimiter, verifyJWT, requireScope('mfa'), factor, validate, mfa.verify);

// New-device login: the waiting device polls (scope "pending") until the primary device approves it
router.get('/device/poll', verifyJWT, requireScope('pending'), devices.poll);

// Authenticated (scope "full")
router.post('/mfa/setup', verifyJWT, requireScope('full'), mfa.setup);
router.post('/mfa/enable', loginLimiter, verifyJWT, requireScope('full'), code, validate, mfa.enable);
router.get('/mfa/recovery', verifyJWT, requireScope('full'), mfa.recoveryStatus);
router.post('/reauth', loginLimiter, verifyJWT, requireScope('full'),
  authKey, body('code').optional().isString().matches(/^\d{6}$/),
  body('recoveryCode').optional().isString().matches(/^[A-Za-z0-9]{5}-?[A-Za-z0-9]{5}$/), validate, account.reauth);

// Sensitive actions: only an "elevated" token (fresh re-authentication) is accepted
router.post('/mfa/recovery', verifyJWT, requireScope('elevated'), mfa.recoveryRegenerate);
router.delete('/mfa', verifyJWT, requireScope('elevated'), requirePrimary, mfa.disable);
router.put('/password', verifyJWT, requireScope('elevated'), authKey, keyMaterial, validate, account.changePassword);
router.delete('/account', verifyJWT, requireScope('elevated'), account.deleteAccount);

module.exports = router;
