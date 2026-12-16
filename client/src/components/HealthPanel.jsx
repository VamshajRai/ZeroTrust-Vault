import { useState } from 'react'
import { pwnedCount } from '../crypto/pwned'
import useHealth, { AGES, DAY } from '../hooks/useHealth'
import { Msg } from './ui'

function Section({ title, list, why, tone = 'warn', extra, onEdit }) {
  return (
    <div className="hp-section">
      <h4>{title} <span className={`badge ${list.length ? tone : 'ok'}`}>{list.length}</span>{extra}</h4>
      {list.length === 0 ? <p className="small muted">None found.</p> : list.map((i) => (
        <div className="hp-row" key={i.id}>
          <span><b style={{ fontWeight: 500 }}>{i.data.name}</b> <span className="muted small">{why(i)}</span></span>
          <button className="btn btn-outline btn-sm" onClick={() => onEdit(i)}>Edit</button>
        </div>
      ))}
    </div>
  )
}

// Everything here runs locally on already-decrypted data. Only the breach check talks to the
// network, and it sends just a 5-character hash prefix (k-anonymity).
export default function HealthPanel({ items, onEdit }) {
  const [ageIdx, setAgeIdx] = useState(2)
  const [breach, setBreach] = useState({ state: 'idle', done: 0, total: 0, byId: {} })
  const { live, weak, reused, old, breached, healthy, ageOf, scoreOf } = useHealth(items, AGES[ageIdx].ms, breach.byId)

  async function runBreachCheck() {
    const unique = [...new Set(live.map((i) => i.data.password))]
    setBreach({ state: 'running', done: 0, total: unique.length, byId: {} })
    const counts = new Map()
    let done = 0
    let failed = false
    const queue = [...unique]
    const worker = async () => {
      while (queue.length) {
        const pw = queue.shift()
        try { counts.set(pw, await pwnedCount(pw)) } catch { failed = true }
        done += 1
        setBreach((b) => ({ ...b, done }))
      }
    }
    await Promise.all([worker(), worker(), worker()])
    const byId = {}
    for (const i of live) if (counts.has(i.data.password)) byId[i.id] = counts.get(i.data.password)
    setBreach({ state: failed ? 'partial' : 'done', done, total: unique.length, byId })
  }

  if (!live.length) return <p className="muted">Add some items to see your password health.</p>

  return (
    <div className="health">
      <div className="tiles">
        <div className="tile"><b>{healthy}%</b><span>healthy</span></div>
        <div className="tile"><b>{weak.length}</b><span>weak</span></div>
        <div className="tile"><b>{reused.length}</b><span>reused</span></div>
        <div className="tile"><b>{old.length}</b><span>old</span></div>
        <div className="tile"><b>{breach.state === 'idle' ? '?' : breached.length}</b><span>breached</span></div>
      </div>

      <Section onEdit={onEdit} title="Weak passwords" list={weak} why={(i) => `strength: ${['very weak', 'weak', 'fair'][scoreOf(i.id)]}`} />
      <Section onEdit={onEdit} title="Reused passwords" list={reused} why={() => 'same password used on another item'} />
      <Section onEdit={onEdit} title="Old passwords" list={old} why={(i) => `changed ${Math.max(1, Math.floor(ageOf(i) / DAY))} day(s) ago`}
        extra={(
          <label className="row small muted" style={{ marginLeft: 'auto', fontWeight: 400 }}>older than
            <select className="select" aria-label="Old password threshold" value={ageIdx} onChange={(e) => setAgeIdx(+e.target.value)}>
              {AGES.map((a, k) => <option key={a.label} value={k}>{a.label}</option>)}
            </select>
          </label>
        )} />

      <div className="hp-section">
        <h4>Known breaches (Have I Been Pwned)</h4>
        <p className="small muted" style={{ marginBottom: 10 }}>Only the first 5 characters of each password's SHA-1 hash are sent. Your passwords never leave this device.</p>
        <button className="btn btn-outline btn-sm" disabled={breach.state === 'running'} onClick={runBreachCheck}>
          {breach.state === 'running' ? `Checking ${breach.done}/${breach.total}...` : breach.state === 'idle' ? 'Check for breaches' : 'Check again'}
        </button>
        {breach.state === 'partial' && <div style={{ marginTop: 10 }}><Msg kind="warn">Some passwords could not be checked (network error).</Msg></div>}
        {breach.state !== 'idle' && breach.state !== 'running' && (
          breached.length === 0 ? <div style={{ marginTop: 10 }}><Msg kind="ok">No breached passwords found.</Msg></div>
            : breached.map((i) => (
              <div className="hp-row" key={i.id}>
                <span><b style={{ fontWeight: 500 }}>{i.data.name}</b> <span className="muted small">seen {breach.byId[i.id].toLocaleString()} times in breaches</span></span>
                <button className="btn btn-outline btn-sm" onClick={() => onEdit(i)}>Edit</button>
              </div>
            ))
        )}
      </div>
    </div>
  )
}
