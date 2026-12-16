import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import AuthLayout from '../components/AuthLayout'
import Icon from '../components/Icon'
import { Field, Msg, PasswordInput } from '../components/ui'

const NOTICES = {
  idle: ['warn', 'You were logged out after inactivity. Enter your master password to log in again.'],
  changed: ['ok', 'Master password changed. Log in with the new one.'],
  revoked: ['warn', 'Your session ended (signed out or revoked). Please log in again.'],
  deleted: ['ok', 'Account deleted.'],
}

export default function Login() {
  const { login, verifyMfa, pollApproval, cancelPending, notice } = useAuth()
  const nav = useNavigate()
  const { state } = useLocation()
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
  const [needMfa, setNeedMfa] = useState(false)
  const [waiting, setWaiting] = useState(null) // { label } while the primary device must approve this one
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  // After a correct password from an unknown device, wait for the primary device's decision.
  useEffect(() => {
    if (!waiting) return undefined
    let stop = false
    const tick = async () => {
      try {
        const s = await pollApproval()
        if (stop) return
        if (s === 'approved') nav('/dashboard')
        else if (s === 'denied' || s === 'expired') {
          setWaiting(null); setNeedMfa(false); setPw(''); setCode('')
          setErr(s === 'denied' ? 'The primary device denied this login.' : 'The approval request expired. Log in again.')
        }
      } catch { /* keep waiting; transient error */ }
    }
    const t = setInterval(tick, 3000)
    tick()
    return () => { stop = true; clearInterval(t) }
  }, [waiting, pollApproval, nav])

  function route(r) {
    if (r.pending) { setWaiting({ label: r.label }); setNeedMfa(false) } else if (r.mfaRequired) setNeedMfa(true)
    else nav('/dashboard')
  }

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      route(needMfa ? await verifyMfa(code) : await login(email, pw))
    } catch (e2) {
      if (needMfa) setErr('Invalid or expired code.')
      else setErr(e2.response?.status === 429 ? 'Too many attempts. Try again later.' : 'Invalid credentials or account temporarily locked.')
    } finally { setBusy(false) }
  }

  if (waiting) {
    return (
      <AuthLayout title="Waiting for approval" subtitle="This looks like a new device.">
        <div className="stack">
          <Msg kind="info">This looks like a <b>new device</b> ({waiting.label}). For your security, your <b>primary device</b> must approve it before the vault opens.</Msg>
          <p className="small muted">Open the vault on your primary device and approve the request. It expires in 10 minutes.</p>
          <div><button className="btn btn-outline" onClick={() => { cancelPending(); setWaiting(null); setNeedMfa(false); setPw(''); setCode('') }}>Cancel</button></div>
        </div>
      </AuthLayout>
    )
  }

  const n = NOTICES[notice]
  return (
    <AuthLayout
      title={needMfa ? 'Two-factor verification' : 'Log in'}
      subtitle={needMfa ? 'Enter the code from your authenticator app, or a recovery code.' : 'Enter your master password to open your vault.'}
      footer={!needMfa && <>No account? <Link to="/register">Create one</Link></>}>
      <div className="stack" style={{ gap: 12, marginBottom: n || state?.registered ? 16 : 0 }}>
        {state?.registered && <Msg kind="ok">Account created. Log in with your master password.</Msg>}
        {n && <Msg kind={n[0]}>{n[1]}</Msg>}
      </div>
      <form onSubmit={submit}>
        {needMfa ? (
          <Field label="Authenticator code, or a recovery code if you lost your device">
            <input className="input" value={code} onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9-]/g, '').slice(0, 11))}
              autoComplete="one-time-code" autoFocus required />
          </Field>
        ) : (
          <>
            <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" placeholder="you@example.com" /></Field>
            <Field label="Master password"><PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="current-password" /></Field>
          </>
        )}
        {err && <Msg kind="err">{err}</Msg>}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? 'Working...' : needMfa ? 'Verify' : <><Icon name="key" size={16} />Log in</>}
        </button>
      </form>
    </AuthLayout>
  )
}
