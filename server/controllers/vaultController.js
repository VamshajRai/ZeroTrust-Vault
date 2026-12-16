const VaultItem = require('../models/VaultItem');
const { audit } = require('../utils/audit');

// The server only ever handles opaque { ciphertext, iv } blobs.
// Every query includes userId from the verified token, so a user can never touch another user's
// item even if they guess its id (IDOR protection). Misses return 404, not 403, to avoid
// revealing which ids exist.
const pub = (i) => ({ _id: i._id, ciphertext: i.ciphertext, iv: i.iv, createdAt: i.createdAt, updatedAt: i.updatedAt });

exports.list = async (req, res) => {
  const items = await VaultItem.find({ userId: req.user.id }).sort({ updatedAt: -1 });
  res.json(items.map(pub));
};

// Backup export: same ciphertext, but only reachable with an elevated (freshly re-authenticated) token.
exports.export = async (req, res) => {
  const items = await VaultItem.find({ userId: req.user.id }).sort({ createdAt: 1 });
  audit(req, 'VAULT_EXPORT', { userId: req.user.id, meta: { count: items.length } });
  res.json(items.map(pub));
};

exports.create = async (req, res) => {
  const { ciphertext, iv } = req.body;
  const item = await VaultItem.create({ userId: req.user.id, ciphertext, iv });
  audit(req, 'VAULT_CREATE', { userId: req.user.id, meta: { itemId: item._id } });
  res.status(201).json(pub(item));
};

// Backup restore: many items at once (always owned by the token's user, never by a body field).
exports.bulk = async (req, res) => {
  const docs = req.body.items.map(({ ciphertext, iv }) => ({ userId: req.user.id, ciphertext, iv }));
  const created = await VaultItem.insertMany(docs);
  audit(req, 'VAULT_IMPORT', { userId: req.user.id, meta: { count: created.length } });
  res.status(201).json(created.map(pub));
};

exports.update = async (req, res) => {
  const { ciphertext, iv } = req.body;
  const item = await VaultItem.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id },
    { ciphertext, iv },
    { returnDocument: 'after' },
  );
  if (!item) return res.status(404).json({ error: 'Not found' });
  audit(req, 'VAULT_UPDATE', { userId: req.user.id, meta: { itemId: item._id } });
  res.json(pub(item));
};

exports.remove = async (req, res) => {
  const item = await VaultItem.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
  if (!item) return res.status(404).json({ error: 'Not found' });
  audit(req, 'VAULT_DELETE', { userId: req.user.id, meta: { itemId: item._id } });
  res.json({ ok: true });
};
