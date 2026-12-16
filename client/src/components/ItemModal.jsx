import { useEffect, useState } from 'react'
import zxcvbn from 'zxcvbn'
import { generatePassword } from '../crypto/generator'
import { pwnedCount } from '../crypto/pwned'
import { Field, Msg, PasswordInput, Strength, IconButton } from './ui'
import Icon from './Icon'

const EMPTY = { name: '', url: '', username: '', password: '', notes: '', favorite: false }

export default function ItemModal({ initial, onSave, onClose }) {
  const [form, setForm] = useState({ ...EMPTY, ...initial })
  const [gen, setGen] = useState({ length: 20, lower: true, upper: true, digits: true, symbols: true })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [breach, setBreach] = useState(null) // null | { state: checking | clean | found | unknown, count? }
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const score = form.password ? zxcvbn(form.password).score : 0

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Debounced Have I Been Pwned lookup (k-anonymity: only a 5-char hash prefix is sent).
  useEffect(() => {
    if (form.password.length < 4) { setBreach(null); return undefined }
    setBreach({ state: 'checking' })
    const ac = new AbortController()
    const t = setTimeout(async () => {
      try {
        const n = await pwnedCount(form.password, ac.signal)
        setBreach(n > 0 ? { state: 'found', count: n } : { state: 'clean' })
      } catch (e) { if (e.name !== 'AbortError') setBreach({ state: 'unknown' }) }
    }, 700)
    return () => { clearTimeout(t); ac.abort() }
  }, [form.password])

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await onSave(form) } catch { setErr('Could not save. Please try again.'); setBusy(false) }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" role="dialog" aria-modal="true" aria-label={initial ? 'Edit item' : 'Add item'} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-head">
          <h3>{initial ? 'Edit item' : 'Add item'}</h3>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </div>
        <div className="modal-body">
          <Field label="Name"><input className="input" value={form.name} onChange={set('name')} required maxLength={100} autoFocus /></Field>
          <Field label="URL"><input className="input" value={form.url} onChange={set('url')} maxLength={300} placeholder="https://" /></Field>
          <Field label="Username"><input className="input" value={form.username} onChange={set('username')} maxLength={200} autoComplete="off" /></Field>
          <Field label="Password">
            <PasswordInput value={form.password} onChange={set('password')} required maxLength={500} autoComplete="new-password" show={show} onToggle={() => setShow((s) => !s)} />
          </Field>
          {form.password && <Strength score={score} />}
          {breach?.state === 'found' && <Msg kind="err">Found in {breach.count.toLocaleString()} known data breaches. Choose a different password.</Msg>}
          {breach?.state === 'clean' && <Msg kind="ok">Not found in known data breaches.</Msg>}
          {breach?.state === 'unknown' && <p className="small muted">Breach check unavailable right now.</p>}

          <fieldset className="gen">
            <legend>Password generator</legend>
            <Field label={`Length: ${gen.length}`}>
              <input type="range" min="8" max="64" value={gen.length} onChange={(e) => setGen({ ...gen, length: +e.target.value })} />
            </Field>
            <div className="row wrap" style={{ gap: 16 }}>
              {['lower', 'upper', 'digits', 'symbols'].map((k) => (
                <label key={k} className="check"><input type="checkbox" checked={gen[k]} onChange={(e) => setGen({ ...gen, [k]: e.target.checked })} />{k}</label>
              ))}
            </div>
            <div><button type="button" className="btn btn-outline btn-sm" onClick={() => { setForm((f) => ({ ...f, password: generatePassword(gen) })); setShow(true) }}>
              <Icon name="refresh" size={15} />Generate</button></div>
          </fieldset>

          <Field label="Notes"><textarea className="textarea" value={form.notes} onChange={set('notes')} rows={3} maxLength={2000} /></Field>
          <label className="check"><input type="checkbox" checked={!!form.favorite} onChange={(e) => setForm((f) => ({ ...f, favorite: e.target.checked }))} />Pin as favourite</label>
          {err && <Msg kind="err">{err}</Msg>}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Encrypting...' : 'Save'}</button>
        </div>
      </form>
    </div>
  )
}
