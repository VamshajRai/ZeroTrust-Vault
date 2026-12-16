<div align="center">

# Zero Trust Password Vault

**A password manager whose server cannot read your passwords.**

Everything is encrypted in the browser before it is sent. The server stores ciphertext, a login proof it cannot reverse into your master password, and an audit trail. Nothing else.

`MongoDB` · `Express 5` · `React 19` · `Node.js` · `Argon2id` · `AES-256-GCM` · `TOTP MFA`

</div>

---

## Contents

1. [Overview](#1-overview)
2. [Feature summary](#2-feature-summary)
3. [Architecture](#3-architecture)
4. [Cryptographic design](#4-cryptographic-design)
5. [User flows](#5-user-flows)
6. [Zero Trust controls on the server](#6-zero-trust-controls-on-the-server)
7. [Threat model](#7-threat-model)
8. [Data model](#8-data-model)
9. [API reference](#9-api-reference)
10. [Frontend](#10-frontend)
11. [Project structure](#11-project-structure)
12. [Getting started](#12-getting-started)
13. [Configuration](#13-configuration)
14. [Verification and testing](#14-verification-and-testing)
15. [Known limitations](#15-known-limitations)
16. [Tech stack](#16-tech-stack)

---

## 1. Overview

Most password managers ask you to trust their backend. This project removes that requirement. The design rule is simple: **the server is treated as untrusted storage.**

| Question | Answer |
|---|---|
| Does the server ever see the master password? | No. It is stretched with Argon2id in the browser and never transmitted. |
| What does the server receive at login? | `authKey`, a 256-bit value derived from the master password. It is a different key from the one that encrypts the vault. |
| Can the server decrypt vault items? | No. It never holds the vault key or the encryption key. |
| What if the database leaks? | An attacker gets ciphertext, AES-GCM nonces, and an Argon2id hash of `authKey`. None of these opens the vault without the master password. |
| Can the user reset a forgotten master password? | No. Nobody can read the vault without it, so there is no reset. Recovery codes only restore *MFA* access. |

The project covers two things that are often treated separately:

- **Zero-knowledge storage**: client-side encryption and key separation, so the server holds nothing readable.
- **Zero Trust access control**: every request is authenticated and authorised on its own, sessions are bound to devices, sensitive actions need a fresh proof, and a new device must be approved by an existing one.

---

## 2. Feature summary

**Vault**
- Add, edit, delete, search and favourite credentials (title, URL, username, password, notes).
- Built-in password generator and strength meter (zxcvbn).
- Copy to clipboard with automatic clear after 30 seconds.
- Password Health dashboard: weak, reused, old and breached passwords, computed locally.
- Breach detection against Have I Been Pwned using k-anonymity (only a 5-character hash prefix leaves the browser).
- Encrypted backup: export to a passphrase-protected file, restore from one.

**Authentication**
- Zero-knowledge login (the master password never leaves the browser).
- TOTP two-factor authentication (works with Microsoft Authenticator, Google Authenticator and others).
- Eight single-use recovery codes.
- Disable MFA (requires re-authentication and the primary device).
- Account lockout and rate limiting.

**Zero Trust device and session control**
- Device registry with one **primary** device per account.
- A login from an unknown device waits for approval from the primary device.
- Approve, deny, revoke, terminate and transfer the primary role.
- Session list with per-session revoke and "revoke all" (primary device only).
- Rotating refresh tokens with reuse detection.
- Re-authentication ("elevation") for sensitive actions.
- Activity log of security events, kept for 90 days.

**Interface**
- Sidebar app with Dashboard, Vault, Favourites, Security, Devices, Activity and Settings pages.
- Light and dark themes, responsive down to phone width.
- Automatic logout after inactivity (default 5 minutes).

---

## 3. Architecture

### 3.1 System overview

```mermaid
flowchart LR
    subgraph Browser["Browser (trusted zone)"]
        UI["React UI"]
        CR["Crypto module<br/>Argon2id · HKDF · AES-GCM"]
        MEM["In-memory keys<br/>(non-extractable)"]
        UI --> CR --> MEM
    end

    subgraph Server["Server (untrusted storage)"]
        API["Express API<br/>helmet · CORS · rate limits<br/>validation · sanitize"]
        AUTHZ["verifyJWT<br/>scope + session + device checks"]
        API --> AUTHZ
    end

    DB[("MongoDB<br/>users · vault items<br/>sessions · devices · audit")]
    HIBP["HIBP range API<br/>(k-anonymity)"]

    UI <-- "HTTPS · ciphertext only" --> API
    AUTHZ --> DB
    UI -. "5-char hash prefix" .-> HIBP
```

### 3.2 Trust boundaries

| Zone | Trusted with | Never holds |
|---|---|---|
| **Browser memory** | Master password (briefly), `encKey`, vault key, decrypted items | n/a |
| **Network** | Nothing | Plaintext secrets |
| **API server** | `authKey` (briefly, to verify), JWT and MFA secrets, request context | Master password, `encKey`, vault key, plaintext items |
| **MongoDB** | Ciphertext, hashes, metadata | Anything decryptable without the master password |

### 3.3 Request pipeline

Every API request passes through the same chain, in this order:

```
helmet (security headers)
  → CORS allow-list (single origin, credentials on)
  → JSON body parser (100 kb limit)
  → cookie parser
  → sanitize (strips $ and . operator keys, NoSQL-injection defence)
  → global rate limiter (600 requests / 15 min / IP)
  → route-specific limiter (login, register)
  → verifyJWT (signature, issuer, algorithm, session not revoked, device allowed)
  → requireScope(full | mfa | pending | elevated)
  → requirePrimary (where the action is primary-only)
  → express-validator (strict formats and length caps)
  → controller (every query scoped by userId)
```

---

## 4. Cryptographic design

All cryptography happens in the browser, in [`client/src/crypto/vaultCrypto.js`](client/src/crypto/vaultCrypto.js). It uses the Web Crypto API plus `hash-wasm` for Argon2id.

### 4.1 Key hierarchy

```mermaid
flowchart TD
    MP["Master password"] -->|"Argon2id<br/>64 MiB · 3 passes · p=1 · per-user salt"| MS["Master secret (32 bytes)"]
    MS -->|"HKDF-SHA256<br/>info = zt-vault:auth:v1"| AK["authKey<br/>sent to server as login proof"]
    MS -->|"HKDF-SHA256<br/>info = zt-vault:enc:v1"| EK["encKey<br/>never leaves the browser"]
    EK -->|"AES-256-GCM wrap"| PVK["protectedVaultKey<br/>stored on server"]
    VK["Vault key<br/>random 256-bit, generated at signup"] --- PVK
    VK -->|"AES-256-GCM<br/>fresh 12-byte IV<br/>AAD = zt-vault:item:v1:userId"| ITEMS["Encrypted vault items<br/>stored on server"]
```

| Element | Choice | Why |
|---|---|---|
| Password hashing | **Argon2id**, 64 MiB, 3 iterations, parallelism 1 | Memory-hard, so offline guessing is expensive. Run in the browser so the password is never sent. |
| Key separation | **HKDF-SHA256** with distinct `info` labels | The login proof (`authKey`) and the encryption key (`encKey`) are independent. Leaking the proof does not help decrypt anything. |
| Two-layer keys | Random **vault key** wrapped by `encKey` | Changing the master password re-wraps one small key instead of re-encrypting every item. |
| Item encryption | **AES-256-GCM**, random 96-bit IV per encryption | Authenticated encryption. Tampering is detected on decrypt. |
| Context binding | **AAD** `zt-vault:item:v1:<userId>` | A ciphertext copied into another account fails to decrypt. |
| Key handling | `CryptoKey` objects with `extractable: false`, held only in React memory | Script code cannot read the raw key bytes. Keys are dropped on logout. |
| Salts | 16 random bytes per user, returned by `/auth/prelogin` | Unique salt per account. Unknown emails receive a deterministic HMAC fake salt, so account existence is not leaked. |
| Server-side proof storage | `authKey` is **re-hashed with Argon2id** before storage | A database leak does not give the attacker a usable login credential. |

### 4.2 Domain separation labels

Every cryptographic use has its own label, so a value produced for one purpose cannot be replayed for another.

| Label | Used for |
|---|---|
| `zt-vault:auth:v1` | HKDF info for `authKey` |
| `zt-vault:enc:v1` | HKDF info for `encKey` |
| `zt-vault:vault-key-wrap:v1` | AAD when wrapping the vault key |
| `zt-vault:item:v1:<userId>` | AAD for vault items |
| `zt-vault:backup:v1` | AAD for backup files |

### 4.3 Encrypted backup format

Backups use their own passphrase and their own Argon2id salt, independent of the account keys.

```json
{
  "format": "zt-vault-backup",
  "version": 1,
  "kdf": { "salt": "…", "memoryKiB": 65536, "iterations": 3, "parallelism": 1 },
  "iv": "…",
  "ciphertext": "…"
}
```

On restore, the client validates the KDF parameters against sane limits before running Argon2id, so a hostile file cannot force a huge memory allocation. Items are re-encrypted with the current vault key and uploaded through `POST /api/vault/bulk` (at most 50 per request).

### 4.4 Other secrets on the server

| Secret | Protection |
|---|---|
| TOTP secret | AES-256-GCM, encrypted with `MFA_ENC_KEY` |
| Recovery codes | HMAC-SHA256 with `MFA_ENC_KEY`. Only hashes are stored. |
| Refresh tokens | 512-bit random. Only the SHA-256 hash is stored. |
| Device identifier | 256-bit random in an httpOnly cookie. Only the SHA-256 hash is stored. |
| Access tokens | HS256 JWT, algorithm pinned, issuer checked |

---

## 5. User flows

### 5.1 Registration

```mermaid
sequenceDiagram
    actor U as User
    participant B as Browser
    participant S as Server
    participant D as MongoDB

    U->>B: email + master password
    B->>B: check strength, check HIBP (k-anonymity)
    B->>B: generate kdfSalt, Argon2id → master secret
    B->>B: HKDF → authKey, encKey
    B->>B: generate vault key, wrap with encKey
    B->>S: email, authKey, kdfSalt, kdfParams, protectedVaultKey
    S->>S: validate formats, enforce KDF cost floor
    S->>S: Argon2id re-hash authKey
    S->>D: store user record
    S-->>B: success
    Note over S: The server never saw the master password or encKey
```

### 5.2 Login

```mermaid
sequenceDiagram
    actor U as User
    participant B as Browser
    participant S as Server

    U->>B: email + master password
    B->>S: POST /auth/prelogin (email)
    S-->>B: kdfSalt + kdfParams (HMAC fake salt if unknown)
    B->>B: Argon2id + HKDF → authKey, encKey
    B->>S: POST /auth/login (email, authKey)
    S->>S: lockout check, verify authKey, same cost for unknown users
    alt Unknown device
        S-->>B: pending token (device waits for approval)
    else MFA enabled
        S-->>B: mfa token (scope = mfa, 5 min)
        B->>S: POST /auth/mfa/verify (TOTP or recovery code)
    end
    S-->>B: access token (15 min) + httpOnly refresh cookie + protectedVaultKey
    B->>B: unwrap vault key with encKey (kept non-extractable in memory)
    B->>S: GET /vault
    S-->>B: ciphertext items
    B->>B: decrypt in the browser
```

### 5.3 New device approval

A login from a browser the account has not seen before does not get a session. It waits for the **primary** device.

```mermaid
sequenceDiagram
    participant N as New device
    participant S as Server
    participant P as Primary device

    N->>S: login (correct password, correct MFA)
    S->>S: unknown device hash → create pending device (10 min TTL)
    S-->>N: pending token only (scope = pending)
    loop poll
        N->>S: GET /auth/device/poll
        S-->>N: pending
    end
    P->>S: GET /devices (sees the request, with IP and browser)
    P->>S: POST /devices/:id/approve
    N->>S: GET /auth/device/poll
    S-->>N: approved, session issued once
    Note over N,S: The session is handed out a single time, then the device is "trusted"
```

The first device an account ever uses becomes its primary device. The primary can approve, deny, revoke, terminate sessions, and transfer the primary role to another trusted device (this needs a fresh re-authentication).

### 5.4 Lost-device recovery

If the primary device is lost, entering a **recovery code** at the MFA step is treated as a lost-device takeover:

1. The recovery code is consumed atomically (single use).
2. The current device becomes the new primary.
3. All other devices are removed and every session is revoked.
4. A `PRIMARY_RECOVERED` event is written to the audit log.

### 5.5 Session lifecycle

```mermaid
stateDiagram-v2
    [*] --> Active: login (access 15 min + refresh 7 days)
    Active --> Active: refresh (rotates token, same family)
    Active --> Revoked: logout / revoke / password change
    Active --> FamilyRevoked: old refresh token reused
    FamilyRevoked --> [*]: all sessions in the family die
    Revoked --> [*]
```

The refresh token is a rotating httpOnly, `SameSite=Strict` cookie scoped to `/api/auth`. Each refresh consumes the old token with an atomic claim. If a consumed token is presented again, that means it was stolen or replayed, so **the whole token family is revoked**.

### 5.6 Sensitive actions (re-authentication)

Changing the master password, deleting the account, exporting the vault, regenerating recovery codes, disabling MFA and transferring the primary role all require an **elevated** token. It is obtained from `POST /auth/reauth` by proving the master password again (plus a TOTP code if MFA is on) and lasts 5 minutes.

### 5.7 Logout and automatic logout

Logging out, manually or after inactivity (default 5 minutes), does three things:

1. Revokes the session on the server.
2. Wipes the in-memory keys and decrypted data.
3. Clears the clipboard and returns to the login screen.

Reloading the page also wipes the keys (they live only in memory). The refresh cookie can restore a *session* but not the keys, so the user is asked for the master password again.

### 5.8 Changing the master password

1. Re-authenticate (elevated token).
2. The browser unwraps the vault key with the old `encKey`.
3. It derives new `authKey` and `encKey` from the new password and a new salt, then re-wraps the vault key.
4. The server stores the new verifier and wrapped key and revokes every session, so all devices must log in again.

Only the wrapped vault key changes. Vault items are not re-encrypted.

---

## 6. Zero Trust controls on the server

| Control | Implementation |
|---|---|
| **No implicit trust in a token** | `verifyJWT` runs on every request. It checks the signature, issuer, pinned algorithm and expiry, then looks up the session and rejects it if revoked. |
| **Scoped tokens** | `full`, `mfa`, `pending` and `elevated` scopes. A pre-MFA token cannot call vault routes. |
| **Per-user data isolation** | Every query includes `userId` from the token, never from the request body. Foreign IDs return 404, which prevents IDOR. |
| **Device binding** | Sessions belong to a device. An unapproved device has no vault access. |
| **Primary-only actions** | `requirePrimary` guards approval, revocation, transfer and MFA disable. |
| **Lockout** | 5 failed proofs (password, MFA or re-auth) lock the account for 15 minutes. The response is a generic 401, so lock state does not leak. |
| **User-enumeration defence** | `/prelogin` returns a deterministic fake salt for unknown emails. Login always does equivalent work. |
| **Rate limiting** | Failed logins: 10 per 15 min. Registration: 10 per hour. Global: 600 per 15 min. |
| **TOTP replay protection** | The last accepted time step is stored (`mfaLastStep`), so a code cannot be used twice. |
| **Input validation** | Strict regexes for every cryptographic field. Server-enforced KDF cost floor (at least 19 MiB, 2 iterations). Body limit of 100 kb. |
| **NoSQL injection** | A custom `sanitize` middleware removes operator keys. Mongoose `sanitizeFilter` is on, so server-side operators must be wrapped in `mongoose.trusted()`. |
| **Secure headers** | `helmet`, a single-origin CORS allow-list, httpOnly and `SameSite=Strict` cookies (`Secure` in production). |
| **Error hygiene** | Fixed error messages. Stack traces and parser errors are never echoed. |
| **Audit trail** | Logins, failures, MFA events, device decisions, exports, imports, password changes and token reuse are logged with IP and user agent. Entries expire after 90 days via a TTL index. |

---

## 7. Threat model

| # | Scenario | Outcome |
|---|---|---|
| 1 | **Database leak** | Attacker has ciphertext, IVs, Argon2id hashes of `authKey`, hashed refresh tokens and encrypted TOTP secrets. Vault contents stay protected. Offline guessing must beat Argon2id (64 MiB per guess) on the master password. |
| 2 | **Server code compromise with passive snooping** | The server never receives the master password or `encKey`. Logs and memory dumps contain only `authKey` and ciphertext. |
| 3 | **Network attacker** | TLS in deployment. Even without it, payloads are ciphertext, but the access token would be exposed, so HTTPS is required. |
| 4 | **Stolen access token** | Valid for at most 15 minutes. Revoking the session ends it immediately. It cannot decrypt anything, since the server holds no keys. |
| 5 | **Stolen refresh cookie** | Rotation plus reuse detection revokes the whole family. The cookie is httpOnly and `SameSite=Strict`. |
| 6 | **XSS in the page** | Mitigated by React escaping, a strict production CSP and non-extractable keys. Script running inside the page can still *use* keys while the user is logged in. See the limitations. |
| 7 | **Credential stuffing or brute force** | Rate limits, lockout and a memory-hard KDF. |
| 8 | **Account enumeration** | Fake salts and generic errors. |
| 9 | **NoSQL injection or IDOR** | Operator stripping, `sanitizeFilter`, validation, and `userId` scoping on every query. |
| 10 | **Ciphertext tampering or swapping** | AES-GCM authentication fails. AAD binds each item to its owner. |
| 11 | **Stolen password plus no second factor** | A new device needs MFA and approval from the primary device. |

### Backend compromise versus malicious client delivery

These are different threats and the design treats them differently:

- **A compromised backend that stores and serves data** cannot read the vault. This is the core guarantee.
- **A compromised backend that also serves modified JavaScript** can capture the master password before it is hashed. No browser-delivered zero-knowledge app can fully prevent this. Mitigations here are a strict CSP, self-hosted fonts and scripts (no third-party code), and pinned dependencies. A stronger answer would be Subresource Integrity, a browser extension or a native client, which are out of scope.

---

## 8. Data model

```mermaid
erDiagram
    USER ||--o{ VAULTITEM : owns
    USER ||--o{ SESSION : has
    USER ||--o{ DEVICE : registers
    USER ||--o{ AUDITLOG : generates
    DEVICE ||--o{ SESSION : binds

    USER {
        string email UK
        string authVerifier "Argon2id of authKey"
        string kdfSalt
        object kdfParams
        object protectedVaultKey "wrapped, ciphertext + iv"
        bool mfaEnabled
        string mfaSecretEnc "AES-GCM"
        number mfaLastStep
        array recoveryCodes "HMAC hash + used"
        number failedAttempts
        date lockUntil
    }
    VAULTITEM {
        objectId userId
        string ciphertext
        string iv
        date createdAt
        date updatedAt
    }
    SESSION {
        objectId userId
        objectId deviceId
        string tokenHash "SHA-256"
        string familyId
        bool revoked
        date expiresAt "TTL"
    }
    DEVICE {
        objectId userId
        string deviceHash "SHA-256"
        string status "primary / trusted / pending"
        string label
        string ip
        date expiresAt "TTL while pending"
    }
    AUDITLOG {
        objectId userId
        string action
        bool success
        string ip
        string userAgent
        date createdAt "TTL 90 days"
    }
```

Notes:
- A vault item has **no plaintext fields**. Title, URL, username, password, notes, favourite flag and `pwChangedAt` all live inside the encrypted payload.
- A partial unique index (`one_primary_per_user`) guarantees at most one primary device per account at the database level.
- Sessions, pending devices and audit entries use MongoDB TTL indexes, so stale records clean themselves up.

---

## 9. API reference

Base path: `/api`. All bodies are JSON. "Scope" is the token scope required (`—` means public).

### Auth

| Method | Endpoint | Scope | Purpose |
|---|---|---|---|
| POST | `/auth/prelogin` | — | Get salt and KDF parameters (fake for unknown emails) |
| POST | `/auth/register` | — | Create an account from `authKey` and key material |
| POST | `/auth/login` | — | Verify `authKey`, return session, MFA step or pending-device state |
| POST | `/auth/mfa/verify` | `mfa` | Complete login with a TOTP code or recovery code |
| GET | `/auth/device/poll` | `pending` | New device polls for approval |
| POST | `/auth/refresh` | cookie | Rotate refresh token, issue a new access token |
| POST | `/auth/logout` | cookie | Revoke the current session |
| POST | `/auth/reauth` | `full` | Prove the password (and TOTP) to get an elevated token |
| PUT | `/auth/password` | `elevated` | Change master password (re-wrapped vault key) |
| DELETE | `/auth/account` | `elevated` | Delete the account and all its data |

### MFA

| Method | Endpoint | Scope | Purpose |
|---|---|---|---|
| POST | `/auth/mfa/setup` | `full` | Generate a TOTP secret and QR code |
| POST | `/auth/mfa/enable` | `full` | Confirm a code, enable MFA, return recovery codes |
| GET | `/auth/mfa/recovery` | `full` | Count of remaining recovery codes |
| POST | `/auth/mfa/recovery` | `elevated` | Regenerate recovery codes |
| DELETE | `/auth/mfa` | `elevated`, primary | Disable MFA |

### Vault

| Method | Endpoint | Scope | Purpose |
|---|---|---|---|
| GET | `/vault` | `full` | List the caller's encrypted items |
| POST | `/vault` | `full` | Create an item (`ciphertext`, `iv`) |
| POST | `/vault/bulk` | `full` | Restore up to 50 items |
| PUT | `/vault/:id` | `full` | Replace an item |
| DELETE | `/vault/:id` | `full` | Delete an item |
| GET | `/vault/export` | `elevated` | Download all ciphertext for backup |

### Devices and sessions

| Method | Endpoint | Scope | Purpose |
|---|---|---|---|
| GET | `/devices` | `full` | List devices and pending requests |
| POST | `/devices/:id/approve` | `full`, primary | Approve a pending device |
| POST | `/devices/:id/deny` | `full`, primary | Deny a pending device |
| DELETE | `/devices/:id` | `full`, primary | Revoke a device and its sessions |
| POST | `/devices/:id/transfer` | `elevated`, primary | Make another device the primary |
| GET | `/sessions` | `full` | List active sessions |
| DELETE | `/sessions/:id` | `full` | Revoke one session |
| DELETE | `/sessions` | `full`, primary | Revoke all sessions |

### Other

| Method | Endpoint | Scope | Purpose |
|---|---|---|---|
| GET | `/audit` | `full` | Recent security events for the caller |
| GET | `/health` | — | API and database status |

---

## 10. Frontend

**Stack:** React 19, Vite, React Router 7, Axios, `hash-wasm` (Argon2id), zxcvbn.

**Routing**

| Route | Page |
|---|---|
| `/` | Landing |
| `/login`, `/register` | Authentication |
| `/dashboard` | Items needing attention and recent updates |
| `/vault`, `/favourites` | Searchable item lists with add, edit, delete, copy |
| `/security` | MFA, recovery codes, password health and breach check |
| `/devices` | Devices, pending approvals, sessions |
| `/activity` | Audit log |
| `/settings` | Master password, backup, appearance, auto logout, delete account |

All app routes sit behind `ProtectedRoute`. Unauthenticated users are redirected to `/login`.

**State**
- `AuthContext`: login, register, MFA, device-approval polling, logout, re-auth. Holds the in-memory keys.
- `VaultContext`: loads and decrypts the vault once, then serves every page. It also owns save, favourite, delete and the clipboard timer.
- `ThemeContext`: light and dark, remembered in `localStorage`.
- Axios interceptor: on a 401 it refreshes the access token once and retries the request.

**Client-side hardening**
- Production builds inject a strict **Content-Security-Policy**: `default-src 'self'`, scripts from self plus `wasm-unsafe-eval` (needed only for the Argon2id WebAssembly), no objects, and `connect-src` limited to self and the HIBP API.
- Fonts are self-hosted through `@fontsource`, so no third-party requests are made.
- Clipboard contents are cleared 30 seconds after copying, and on logout.
- Users are logged out after inactivity (default 5 minutes, configurable in Settings).
- Decryption failures show a "corrupted item" placeholder instead of crashing the page.

**Design**
- Fonts: Bricolage Grotesque (display), Instrument Sans (interface), JetBrains Mono (data).
- Palette: a green-tinted paper tone with a brass accent in light mode, and a deep green-black in dark mode.

---

## 11. Project structure

```
astaroth/
├── README.md
├── Zero_Trust_Password_Vault_Plan.pdf     one-page objective, method and phases
├── server/
│   ├── server.js                          entry point
│   ├── app.js                             middleware chain and route mounting
│   ├── config/                            MongoDB connection (sanitizeFilter on)
│   ├── models/                            User · VaultItem · Session · Device · AuditLog
│   ├── controllers/                       auth · mfa · account · vault · session · device · audit
│   ├── middleware/                        verifyJWT · rateLimiters · sanitize · validate · errorHandler
│   ├── routes/                            one router per resource
│   └── utils/                             tokens · device · recovery · totp · lockout · audit · serverCrypto
└── client/
    ├── vite.config.js                     dev proxy and production CSP
    └── src/
        ├── main.jsx · App.jsx · index.css
        ├── api/axios.js                   token refresh interceptor
        ├── context/                       Auth · Vault · Theme
        ├── crypto/                        vaultCrypto · pwned (HIBP) · generator
        ├── hooks/useHealth.js             weak / reused / old / breached analysis
        ├── components/                    layout, modal, rows, sections, idle logout
        ├── pages/                         Landing · Login · Register · Dashboard · Vault
        │                                  Security · Devices · Activity · Settings
        └── utils/                         formatting, downloads, recovery-code helpers
```

---

## 12. Getting started

### Prerequisites

- Node.js 20 or newer
- MongoDB running locally (default `mongodb://127.0.0.1:27017`) or a MongoDB Atlas URI

### Install and run

```bash
# 1. API
cd server
cp .env.example .env        # then fill in the three secrets (see below)
npm install
npm run dev                 # http://localhost:5000

# 2. Web app (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173, proxies /api to :5000
```

Generate the secrets:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"   # JWT_ACCESS_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # MFA_ENC_KEY, FAKE_SALT_SECRET
```

### Production build

```bash
cd client && npm run build      # outputs client/dist with the CSP injected
cd ../server && NODE_ENV=production npm start
```

Serve `client/dist` over **HTTPS** and set `CLIENT_URL` to that origin. `Secure` cookies are enabled automatically when `NODE_ENV=production`.

### Quick try-out

1. Open `http://localhost:5173` and register. Use a long, unique master password. It cannot be recovered.
2. Add a few items and check the Dashboard and Security pages.
3. Enable MFA under Security and save the recovery codes.
4. Log in from a second browser or private window. The new device will wait. Approve it from the first one under Devices.

For a short demo of automatic logout, run `localStorage.ztIdleMs = 30000` in the browser console and reload.

---

## 13. Configuration

Environment variables in `server/.env`:

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | API port. Default `5000`. |
| `NODE_ENV` | No | `development` or `production`. Production enables `Secure` cookies. |
| `MONGO_URI` | Yes | MongoDB connection string. |
| `CLIENT_URL` | Yes | Exact browser origin allowed by CORS. |
| `JWT_ACCESS_SECRET` | Yes | 64 random bytes, hex. Signs access tokens. |
| `MFA_ENC_KEY` | Yes | 32 random bytes, hex. Encrypts TOTP secrets and keys the recovery-code HMAC. |
| `FAKE_SALT_SECRET` | Yes | 32 random bytes, hex. Derives fake salts for unknown emails. |

`.env` is git-ignored. Changing `MFA_ENC_KEY` invalidates every stored TOTP secret and recovery code.

Fixed policy values (in code):

| Setting | Value |
|---|---|
| Access token | 15 minutes |
| Elevated, MFA step token | 5 minutes |
| Pending-device token and request | 10 minutes |
| Refresh token and session | 7 days |
| Device cookie | 365 days |
| Lockout | 5 failures, 15 minutes |
| Audit retention | 90 days |
| Clipboard clear | 30 seconds |
| Auto logout default | 5 minutes |

---

## 14. Verification and testing

The project was verified with scripted API tests and a headless-browser (Puppeteer on Edge) end-to-end suite against a local MongoDB while it was built. These scripts were run as development checks and are **not committed to this repository**, so the numbers below are a record of those runs, not something `npm test` reproduces.

| Area | Checks | Result |
|---|---|---|
| Zero-knowledge auth (register, login, lockout, refresh) | 20 | Pass |
| Encrypted vault (CRUD, isolation, tamper) | 21 | Pass |
| Zero Trust hardening (scopes, rotation, reuse detection, MFA) | 29 | Pass |
| Attack tests (injection, IDOR, JWT `alg:none`, enumeration, oversized bodies) | 30 | Pass |
| Devices, recovery codes, encrypted backup | 65 | Pass |
| Disable MFA | 16 | Pass |
| Browser end-to-end (original UI) | 42 | Pass |
| Browser end-to-end (new features) | 54 | Pass |
| Browser end-to-end (redesigned UI, dark theme) | 90 of 90 | Pass |
| Browser end-to-end (redesigned UI, light theme) | 89 of 90 | One timing race in the test script, since patched. Not re-run. |

Dependency audit: client reports 0 vulnerabilities. Server reports 2 moderate findings in `nodemon`, a development-only tool that is not part of the production runtime.

---

## 15. Known limitations

Stated plainly, because a security project should be clear about what it does not do.

- **Malicious JavaScript delivery.** If the server is compromised *and* serves altered client code, the master password can be captured. No browser-delivered app fully solves this (see [section 7](#7-threat-model)).
- **XSS while logged in.** Non-extractable keys stop key export, but script running in the page can still call decrypt while the user is logged in. The CSP and React escaping reduce the chance of XSS.
- **Replay window.** An intercepted `authKey` from a past login could be replayed against `/auth/login` if TLS is not used. Always deploy behind HTTPS. A challenge-response protocol (for example OPAQUE) would remove this and is a natural next step.
- **No master-password reset.** By design. Losing the password and all backups means losing the vault.
- **Email is not verified.** Registration does not check that the address belongs to the user. It is only an identifier here, so there is no email-based reset to abuse.
- **In-memory rate limiting.** Limits reset when the API restarts and are per process. A shared store such as Redis would be needed for multiple instances.
- **Device identity is a cookie.** Clearing cookies makes the browser a "new device" that needs approval again. That is intended, but it is not hardware attestation.
- **Metadata is visible to the server.** Item count, sizes and timestamps are not hidden.
- **Single-user vaults.** There is no sharing or organisation feature.
- **No automated test suite in the repo.** See [section 14](#14-verification-and-testing).

---

## 16. Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router 7, Axios |
| Browser crypto | Web Crypto API (AES-GCM, HKDF), `hash-wasm` (Argon2id), zxcvbn |
| Backend | Node.js, Express 5, Mongoose 9 |
| Server security | `argon2`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `express-validator`, `cookie-parser` |
| MFA | `speakeasy` (TOTP), `qrcode` |
| Database | MongoDB |
| Typography | Bricolage Grotesque, Instrument Sans, JetBrains Mono (self-hosted via Fontsource) |
