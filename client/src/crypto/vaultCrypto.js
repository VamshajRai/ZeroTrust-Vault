// Zero-knowledge crypto. Runs ONLY in the browser; the master password and enc key never leave it.
//
//   master password --Argon2id(salt)--> master secret
//        master secret --HKDF "auth"--> authKey   (sent to server as login proof)
//        master secret --HKDF "enc" --> encKey    (never sent; wraps the vault key)
//   random vaultKey --AES-256-GCM(encKey)--> protectedVaultKey (stored on server)
//   vault items     --AES-256-GCM(vaultKey, fresh IV, AAD=userId)--> ciphertext
import { argon2id } from 'hash-wasm'

export const KDF_DEFAULTS = { memoryKiB: 65536, iterations: 3, parallelism: 1 }

const enc = new TextEncoder()
const dec = new TextDecoder()
const WRAP_AAD = enc.encode('zt-vault:vault-key-wrap:v1')

export const toB64 = (buf) => {
  const b = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return btoa(s)
}
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n))

async function masterSecret(password, saltB64, p) {
  return argon2id({
    password,
    salt: fromB64(saltB64),
    memorySize: p.memoryKiB,
    iterations: p.iterations,
    parallelism: p.parallelism,
    hashLength: 32,
    outputType: 'binary',
  })
}

const hkdfBase = (secret) => crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits', 'deriveKey'])
const hkdfParams = (label) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode(label) })

// Derives two independent keys from one Argon2id output (key separation).
export async function deriveKeys(password, saltB64, params = KDF_DEFAULTS) {
  const secret = await masterSecret(password, saltB64, params)
  const base = await hkdfBase(secret)
  const authBits = await crypto.subtle.deriveBits(hkdfParams('zt-vault:auth:v1'), base, 256)
  const encKey = await crypto.subtle.deriveKey(
    hkdfParams('zt-vault:enc:v1'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  secret.fill(0) // best-effort wipe
  return { authKey: toB64(authBits), encKey }
}

// AES-GCM with a fresh random 12-byte IV every call (never reused with the same key).
export async function aesEncrypt(key, bytes, aad) {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, bytes)
  return { ciphertext: toB64(ct), iv: toB64(iv) }
}

export const aesDecrypt = (key, { ciphertext, iv }, aad) =>
  crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv), additionalData: aad }, key, fromB64(ciphertext))

const importVaultKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])

// Registration: make a random vault key and wrap it with the enc key.
export async function createProtectedVaultKey(encKey) {
  const raw = randomBytes(32)
  const protectedVaultKey = await aesEncrypt(encKey, raw, WRAP_AAD)
  raw.fill(0)
  return protectedVaultKey
}

// Change master password: re-wrap the SAME vault key under a new enc key (items stay valid).
export async function rewrapVaultKey(oldEncKey, protectedVaultKey, newEncKey) {
  const raw = new Uint8Array(await aesDecrypt(oldEncKey, protectedVaultKey, WRAP_AAD))
  const out = await aesEncrypt(newEncKey, raw, WRAP_AAD)
  raw.fill(0)
  return out
}

// Login: unwrap the vault key into a NON-extractable CryptoKey. Throws if wrong password/tampered.
export async function unlockVaultKey(encKey, protectedVaultKey) {
  const raw = new Uint8Array(await aesDecrypt(encKey, protectedVaultKey, WRAP_AAD))
  const key = await importVaultKey(raw)
  raw.fill(0)
  return key
}

// Vault items (Phase 3): AAD binds each ciphertext to its owner so it can't be moved to another user.
const itemAad = (userId) => enc.encode(`zt-vault:item:v1:${userId}`)
export const encryptItem = (vaultKey, obj, userId) =>
  aesEncrypt(vaultKey, enc.encode(JSON.stringify(obj)), itemAad(userId))
export const decryptItem = async (vaultKey, blob, userId) =>
  JSON.parse(dec.decode(await aesDecrypt(vaultKey, blob, itemAad(userId))))

// ---------------------------------------------------------------------------------------------
// Encrypted vault backup. The file is self-contained and portable: items are decrypted in the
// browser and re-encrypted under a key derived (Argon2id) from a separate backup passphrase,
// so it can be restored into any account without exposing plaintext to the server.
const BACKUP_AAD = enc.encode('zt-vault:backup:v1')
const BACKUP_LIMITS = { memoryKiB: [19456, 262144], iterations: [2, 10] }
const FIELD_CAPS = { name: 100, url: 300, username: 200, password: 500, notes: 2000 }

async function backupKey(passphrase, saltB64, p) {
  const raw = await masterSecret(passphrase, saltB64, p)
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  raw.fill(0)
  return key
}

export async function createBackup(passphrase, items) {
  const salt = toB64(randomBytes(16))
  const kdf = { alg: 'argon2id', salt, ...KDF_DEFAULTS }
  const key = await backupKey(passphrase, salt, KDF_DEFAULTS)
  const { ciphertext, iv } = await aesEncrypt(key, enc.encode(JSON.stringify({ items })), BACKUP_AAD)
  return { format: 'zt-vault-backup', version: 1, createdAt: new Date().toISOString(), kdf, iv, ciphertext }
}

// Untrusted file: validate the shape, refuse absurd KDF costs, then keep only known, size-capped fields.
export async function openBackup(passphrase, file) {
  const k = file?.kdf
  if (file?.format !== 'zt-vault-backup' || file.version !== 1 || k?.alg !== 'argon2id'
    || typeof file.ciphertext !== 'string' || typeof file.iv !== 'string' || typeof k.salt !== 'string') {
    throw new Error('This is not a vault backup file')
  }
  const inRange = (v, [lo, hi]) => Number.isInteger(v) && v >= lo && v <= hi
  if (!inRange(k.memoryKiB, BACKUP_LIMITS.memoryKiB) || !inRange(k.iterations, BACKUP_LIMITS.iterations) || k.parallelism !== 1) {
    throw new Error('Backup file has unsupported key-derivation settings')
  }
  const key = await backupKey(passphrase, k.salt, k)
  let data
  try { data = JSON.parse(dec.decode(await aesDecrypt(key, file, BACKUP_AAD))) } catch { throw new Error('Wrong passphrase or damaged backup file') }
  if (!Array.isArray(data?.items)) throw new Error('Backup file is damaged')
  return data.items.map((it) => {
    const out = {}
    for (const [f, cap] of Object.entries(FIELD_CAPS)) out[f] = typeof it?.[f] === 'string' ? it[f].slice(0, cap) : ''
    out.favorite = it?.favorite === true
    if (Number.isFinite(it?.pwChangedAt)) out.pwChangedAt = it.pwChangedAt
    return out
  })
}
