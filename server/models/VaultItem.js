const mongoose = require('mongoose');

// Everything (name, url, username, password, notes) lives inside `ciphertext`.
const vaultItemSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  ciphertext: { type: String, required: true, maxlength: 20000 },
  iv: { type: String, required: true, maxlength: 32 },
}, { timestamps: true });

module.exports = mongoose.model('VaultItem', vaultItemSchema);
