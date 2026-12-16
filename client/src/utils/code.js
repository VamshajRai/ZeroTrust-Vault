// A second-factor input accepts either a 6-digit authenticator code or a recovery code.
export const splitCode = (input) => {
  const t = String(input || '').trim()
  return /^\d{6}$/.test(t) ? { code: t } : { recoveryCode: t.toUpperCase() }
}
