import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import zxcvbn from 'zxcvbn'
import { useAuth } from '../context/AuthContext'
import { pwnedCount } from '../crypto/pwned'
import AuthLayout from '../components/AuthLayout'
import Icon from '../components/Icon'
import { Field, Msg, PasswordInput, Strength } from '../components/ui'

export default function Register() {
  const { register } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const score = pw ? zxcvbn(pw).score : 0

  async function submit(e) {
    e.preventDefault()
    setErr('')
    if (score < 3) return setErr('Master password is too weak (need Good or Strong).')
    if (pw !== pw2) return setErr('Passwords do not match.')
    setBusy(true)
    try {
      // Refuse a master password that appears in known breaches (k-anonymity lookup; skipped if offline).
      const seen = await pwnedCount(pw).catch(() => 0)
      if (seen > 0) { setErr(`This password appears in ${seen.toLocaleString()} known data breaches. Choose a different one.`); setBusy(false); return }
      await register(email, pw)
      nav('/login', { state: { registered: true } })
    } catch (e2) {
      setErr(e2.response?.data?.error || 'Registration failed')
    } finally { setBusy(false) }
  }

  const rule = (ok, text) => <span className={ok ? 'done' : ''}><Icon name={ok ? 'check' : 'x'} size={13} />{text}</span>

  return (
    <AuthLayout title="Create your vault" subtitle="Your master password encrypts everything and is never sent to the server."
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}>
      <form onSubmit={submit}>
        <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" placeholder="you@example.com" /></Field>
        <Field label="Master password"><PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" /></Field>
        {pw && <Strength score={score} />}
        <Field label="Confirm master password"><PasswordInput value={pw2} onChange={(e) => setPw2(e.target.value)} required autoComplete="new-password" /></Field>
        {(pw || pw2) && (
          <div className="checklist" aria-live="polite">
            {rule(score >= 3, 'Strength is Good or Strong')}
            {rule(!!pw && pw === pw2, 'Both passwords match')}
          </div>
        )}
        <Msg kind="warn">We cannot recover this password. If you forget it, your vault is lost forever.</Msg>
        {err && <Msg kind="err">{err}</Msg>}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Deriving keys...' : 'Create account'}</button>
      </form>
    </AuthLayout>
  )
}
