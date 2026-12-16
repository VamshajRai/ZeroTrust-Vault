export const fmt = (d) => new Date(d).toLocaleString()
export const errMsg = (e, fallback) => e.response?.data?.error || e.message || fallback

export function download(text, filename, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Readable names for audit-log actions (the raw code stays available as a tooltip).
export const ACTION_LABELS = {
  REGISTER: 'Account created', ACCOUNT_DELETED: 'Account deleted', LOGIN_SUCCESS: 'Signed in', LOGIN_FAIL: 'Failed sign-in',
  ACCOUNT_LOCKED: 'Account locked', LOGOUT: 'Signed out', MFA_ENABLED: 'Two-factor enabled', MFA_DISABLED: 'Two-factor disabled',
  MFA_FAIL: 'Failed two-factor code', MFA_RECOVERY_USED: 'Recovery code used', MFA_RECOVERY_REGEN: 'Recovery codes regenerated',
  REAUTH: 'Re-verified identity', PASSWORD_CHANGED: 'Master password changed', VAULT_CREATE: 'Item created',
  VAULT_UPDATE: 'Item updated', VAULT_DELETE: 'Item deleted', VAULT_EXPORT: 'Vault exported', VAULT_IMPORT: 'Backup restored',
  SESSION_REVOKED: 'Session terminated', TOKEN_REUSE: 'Refresh token reuse detected', NEW_DEVICE_LOGIN: 'New device login',
  DEVICE_PRIMARY_SET: 'Primary device set', DEVICE_APPROVED: 'Device approved', DEVICE_DENIED: 'Device denied',
  DEVICE_REVOKED: 'Device revoked', DEVICE_PRIMARY_TRANSFERRED: 'Primary device transferred', PRIMARY_RECOVERED: 'Primary recovered with recovery code',
}
