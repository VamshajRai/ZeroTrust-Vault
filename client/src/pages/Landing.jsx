import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import Logo from '../components/Logo'
import ThemeToggle from '../components/ThemeToggle'

const FACTS = [
  ['Encryption', 'AES-256-GCM, with a new random nonce for every item.'],
  ['Key derivation', 'Argon2id (64 MiB, 3 passes), run in your browser.'],
  ['Sign-in', 'Authenticator codes. A new device waits for your primary device to approve it.'],
  ['Recovery', 'Eight single-use codes. There is no password reset, because we cannot read your vault.'],
]

export default function Landing() {
  const { loggedIn } = useAuth()
  const [status, setStatus] = useState(null)
  useEffect(() => {
    api.get('/health').then((r) => setStatus(r.data)).catch(() => setStatus({ status: 'down' }))
  }, [])
  const up = status?.status === 'ok'

  return (
    <div className="land">
      <header className="wrap land-nav">
        <Logo />
        <span className="spacer" />
        <ThemeToggle />
        {loggedIn ? (
          <Link to="/dashboard" className="btn btn-primary btn-sm">Open vault</Link>
        ) : (
          <>
            <Link to="/login" className="btn btn-ghost btn-sm">Log in</Link>
            <Link to="/register" className="btn btn-primary btn-sm">Get started</Link>
          </>
        )}
      </header>

      <main className="wrap">
        <section className="hero">
          <h1>A password vault that can't read your passwords.</h1>
          <p className="lede">
            Your master password never leaves your browser. Everything you save is encrypted there first,
            so the server only ever stores ciphertext it has no way to open.
          </p>
          <div className="cta">
            {loggedIn
              ? <Link to="/dashboard" className="btn btn-primary btn-lg">Open your vault</Link>
              : <>
                <Link to="/register" className="btn btn-primary btn-lg">Get started</Link>
                <Link to="/login" className="btn btn-ghost btn-lg">Log in</Link>
              </>}
          </div>

          <dl className="stored" aria-label="Example of what the server stores">
            <div><dt>You save</dt><dd>github.com · octocat · hunter2</dd></div>
            <div><dt>Server keeps</dt><dd>nB4kq0W9z1Hc7Yx2tLd8Pv3RmE5uJa6oSf1GwXi0cVg=</dd></div>
            <div><dt>Nonce</dt><dd>7Qm2LkR9xT1uYw4B</dd></div>
          </dl>
          <p className="small muted" style={{ marginTop: 10 }}>Example. Real items are encrypted the same way before they leave your browser.</p>
        </section>

        <dl className="facts">
          {FACTS.map(([term, text]) => (<div key={term}><dt>{term}</dt><dd>{text}</dd></div>))}
        </dl>
      </main>

      <footer className="wrap land-foot">
        <span>Zero Trust Vault</span>
        <span className={`status${up ? ' up' : ''}`} role="status">
          {status === null ? 'Checking service' : up ? `API ok · database ${status.db}` : 'API unreachable'}
        </span>
      </footer>
    </div>
  )
}
