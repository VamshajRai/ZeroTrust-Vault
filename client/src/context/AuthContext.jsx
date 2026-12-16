import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import api, { setAccessToken, setAuthFailHandler } from '../api/axios'
import {
  KDF_DEFAULTS, createProtectedVaultKey, deriveKeys, randomBytes, rewrapVaultKey, toB64, unlockVaultKey,
} from '../crypto/vaultCrypto'
import { splitCode } from '../utils/code'

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export const bearer = (t) => ({ headers: { Authorization: `Bearer ${t}` } })

// Session state is held in React memory only: user + non-extractable vault CryptoKey.
// A page reload or logout therefore needs the master password again.
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null) // { user, vaultKey }
  const [notice, setNotice] = useState(null)   // why the user was sent to login: idle | changed | revoked | deleted
  const pending = useRef(null)                 // { encKey, token } between login steps (MFA code / device approval)

  // Wipes every secret held in memory: access token, vault key, any half-finished login.
  const endSession = useCallback((reason = null) => {
    setAccessToken(null); setSession(null); pending.current = null; setNotice(reason)
  }, [])
  useEffect(() => setAuthFailHandler(() => endSession('revoked')), [endSession])

  const register = useCallback(async (email, password) => {
    const kdfSalt = toB64(randomBytes(16))
    const { authKey, encKey } = await deriveKeys(password, kdfSalt, KDF_DEFAULTS)
    const protectedVaultKey = await createProtectedVaultKey(encKey)
    await api.post('/auth/register', { email, authKey, kdfSalt, kdfParams: KDF_DEFAULTS, protectedVaultKey })
  }, [])

  const finish = useCallback(async (encKey, data) => {
    const vaultKey = await unlockVaultKey(encKey, data.protectedVaultKey)
    setAccessToken(data.accessToken)
    setNotice(null)
    setSession({ user: data.user, vaultKey })
  }, [])

  // The server answers a correct password with one of: a session, an MFA challenge, or
  // "pending approval" (unknown device). Returns { mfaRequired } | { pending, label } | {}.
  const handle = useCallback(async (encKey, data) => {
    if (data.mfaRequired) { pending.current = { encKey, token: data.mfaToken }; return { mfaRequired: true } }
    if (data.pendingApproval) { pending.current = { encKey, token: data.pendingToken }; return { pending: true, label: data.deviceLabel } }
    pending.current = null
    await finish(encKey, data)
    return {}
  }, [finish])

  const login = useCallback(async (email, password) => {
    const { data: pre } = await api.post('/auth/prelogin', { email })
    const { authKey, encKey } = await deriveKeys(password, pre.kdfSalt, pre.kdfParams)
    const { data } = await api.post('/auth/login', { email, authKey })
    return handle(encKey, data)
  }, [handle])

  // Accepts a 6-digit authenticator code or a recovery code.
  const verifyMfa = useCallback(async (input) => {
    const p = pending.current
    if (!p) throw new Error('No pending login')
    const { data } = await api.post('/auth/mfa/verify', splitCode(input), bearer(p.token))
    return handle(p.encKey, data)
  }, [handle])

  // New device: wait until the primary device approves, then receive the session.
  const pollApproval = useCallback(async () => {
    const p = pending.current
    if (!p) return 'expired'
    const { data } = await api.get('/auth/device/poll', bearer(p.token))
    if (data.status === 'approved') { pending.current = null; await finish(p.encKey, data) }
    return data.status
  }, [finish])
  const cancelPending = useCallback(() => { pending.current = null }, [])

  const logout = useCallback(async (reason = null) => {
    try { await api.post('/auth/logout') } finally { endSession(reason) }
  }, [endSession])

  const setMfaEnabled = useCallback((on = true) => setSession((s) => ({ ...s, user: { ...s.user, mfaEnabled: on } })), [])
  const setPrimary = useCallback((v) => setSession((s) => (s && s.user.isPrimary !== v ? { ...s, user: { ...s.user, isPrimary: v } } : s)), [])

  // Fresh proof (password + second factor) for sensitive actions -> short-lived "elevated" token.
  const reauth = useCallback(async (password, codeInput) => {
    const { data: pre } = await api.post('/auth/prelogin', { email: session.user.email })
    const { authKey, encKey } = await deriveKeys(password, pre.kdfSalt, pre.kdfParams)
    const { data } = await api.post('/auth/reauth', { authKey, ...(codeInput ? splitCode(codeInput) : {}) })
    return { elevatedToken: data.elevatedToken, protectedVaultKey: data.protectedVaultKey, encKey }
  }, [session])

  const changePassword = useCallback(async (currentPw, code, newPw) => {
    const { elevatedToken, protectedVaultKey, encKey } = await reauth(currentPw, code)
    const kdfSalt = toB64(randomBytes(16))
    const nk = await deriveKeys(newPw, kdfSalt, KDF_DEFAULTS)
    const newWrapped = await rewrapVaultKey(encKey, protectedVaultKey, nk.encKey)
    await api.put('/auth/password',
      { authKey: nk.authKey, kdfSalt, kdfParams: KDF_DEFAULTS, protectedVaultKey: newWrapped }, bearer(elevatedToken))
    endSession('changed') // server revoked every session; log in again with the new password
  }, [reauth, endSession])

  const deleteAccount = useCallback(async (password, code) => {
    const { elevatedToken } = await reauth(password, code)
    await api.delete('/auth/account', bearer(elevatedToken))
    endSession('deleted')
  }, [reauth, endSession])

  const value = useMemo(() => ({
    ...session, loggedIn: !!session, notice,
    register, login, verifyMfa, pollApproval, cancelPending, logout, endSession,
    setMfaEnabled, setPrimary, reauth, changePassword, deleteAccount,
  }), [session, notice, register, login, verifyMfa, pollApproval, cancelPending, logout, endSession, setMfaEnabled, setPrimary, reauth, changePassword, deleteAccount])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
