// Account sections used by the Security, Devices & Sessions, Activity and Settings pages.
// Behaviour is unchanged from the previous single-page Security view; only the presentation differs.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import zxcvbn from 'zxcvbn'
import api from '../api/axios'
import { bearer, useAuth } from '../context/AuthContext'
import { createBackup, decryptItem, encryptItem, openBackup } from '../crypto/vaultCrypto'
import { useTheme } from '../context/ThemeContext'
import { useVault } from '../context/VaultContext'
import { ACTION_LABELS, download, errMsg, fmt } from '../utils/format'
import { Card, Field, Msg, PasswordInput, Strength } from './ui'
import Icon from './Icon'
import useDevices from './useDevices'

// Re-authentication fields shared by the sensitive actions (password + authenticator/recovery code).
export function ReauthFields({ pw, setPw, code, setCode, label = 'Current master password' }) {
  const { user } = useAuth()
  return (
    <>
      <Field label={label}><PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="current-password" /></Field>
      {user.mfaEnabled && (
        <Field label="Authenticator or recovery code">
          <input className="input" value={code} onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9-]/g, '').slice(0, 11))} required autoComplete="off" />
        </Field>
      )}
    </>
  )
}

function RecoveryCodes({ codes, onDone }) {
  const [saved, setSaved] = useState(false)
  const text = `Zero Trust Vault recovery codes\nKeep these somewhere safe. Each code works once.\n\n${codes.join('\n')}\n`
  return (
    <div className="codes stack">
      <Msg kind="warn"><b>Save these recovery codes now.</b> They are shown only once. Each can be used once if you lose your authenticator device.</Msg>
      <pre data-testid="recovery-codes">{codes.join('\n')}</pre>
      <div className="row">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigator.clipboard.writeText(codes.join('\n')).catch(() => {})}><Icon name="copy" size={15} />Copy</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => download(text, 'zt-vault-recovery-codes.txt', 'text/plain')}><Icon name="download" size={15} />Download .txt</button>
      </div>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I have saved my recovery codes</label>
      <div><button className="btn btn-primary" disabled={!saved} onClick={onDone}>Done</button></div>
    </div>
  )
}

export function MfaSection() {
  const { user, setMfaEnabled, reauth } = useAuth()
  const [setup, setSetup] = useState(null)
  const [code, setCode] = useState('')
  const [codes, setCodes] = useState(null)
  const [remaining, setRemaining] = useState(null)
  const [regen, setRegen] = useState(false)
  const [disabling, setDisabling] = useState(false)
  const [pw, setPw] = useState(''); const [rc, setRc] = useState('')
  const [err, setErr] = useState('')

  const loadRemaining = useCallback(() => api.get('/auth/mfa/recovery').then((r) => setRemaining(r.data.remaining)).catch(() => {}), [])
  useEffect(() => { if (user.mfaEnabled) loadRemaining() }, [user.mfaEnabled, loadRemaining])

  if (codes) {
    return (
      <Card title="Recovery codes" subtitle="Backup access if you lose your authenticator device.">
        <RecoveryCodes codes={codes} onDone={() => { setCodes(null); setRegen(false); loadRemaining() }} />
      </Card>
    )
  }

  if (user.mfaEnabled) {
    return (
      <Card title="Two-factor authentication" subtitle="A one-time code is required at every sign-in."
        action={<span className="badge ok"><Icon name="check" size={12} />Enabled</span>}>
        <div className="stack">
          <Msg kind="ok">Enabled. A code is required at every login.</Msg>
          <p>Recovery codes remaining: <b data-testid="recovery-remaining">{remaining ?? '…'}</b></p>
          {!regen && !disabling && (
            <div className="row wrap">
              <button className="btn btn-outline btn-sm" onClick={() => setRegen(true)}>Generate new recovery codes…</button>
              {user.isPrimary
                ? <button className="btn btn-danger-ghost btn-sm" onClick={() => { setDisabling(true); setErr('') }}>Disable two-factor authentication…</button>
                : <span className="small muted">Only the primary device can disable MFA.</span>}
            </div>
          )}
          {disabling && (
            <form className="stack" onSubmit={async (e) => {
              e.preventDefault(); setErr('')
              try {
                const { elevatedToken } = await reauth(pw, rc)
                await api.delete('/auth/mfa', bearer(elevatedToken))
                setMfaEnabled(false); setDisabling(false); setPw(''); setRc(''); setSetup(null); setCode(''); setRemaining(null) // drop the stale QR/secret
              } catch (e2) { setErr(errMsg(e2, 'Could not disable MFA')) }
            }}>
              <Msg kind="warn">Disabling MFA removes the second factor and deletes your recovery codes. Re-verify to confirm.</Msg>
              <ReauthFields pw={pw} setPw={setPw} code={rc} setCode={setRc} />
              {err && <Msg kind="err">{err}</Msg>}
              <div className="row"><button className="btn btn-danger">Disable MFA</button><button type="button" className="btn btn-ghost" onClick={() => setDisabling(false)}>Cancel</button></div>
            </form>
          )}
          {regen && (
            <form className="stack" onSubmit={async (e) => {
              e.preventDefault(); setErr('')
              try {
                const { elevatedToken } = await reauth(pw, rc)
                setCodes((await api.post('/auth/mfa/recovery', null, bearer(elevatedToken))).data.recoveryCodes)
                setPw(''); setRc('')
              } catch (e2) { setErr(errMsg(e2, 'Could not generate codes')) }
            }}>
              <p className="small text-2">This invalidates your old codes.</p>
              <ReauthFields pw={pw} setPw={setPw} code={rc} setCode={setRc} />
              {err && <Msg kind="err">{err}</Msg>}
              <div className="row"><button className="btn btn-primary">Generate</button><button type="button" className="btn btn-ghost" onClick={() => setRegen(false)}>Cancel</button></div>
            </form>
          )}
        </div>
      </Card>
    )
  }

  return (
    <Card title="Two-factor authentication" subtitle="Add an authenticator app for a second layer of protection."
      action={<span className="badge warn">Not enabled</span>}>
      {!setup ? (
        <div className="stack">
          <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }}
            onClick={async () => { try { setSetup((await api.post('/auth/mfa/setup')).data) } catch (e) { setErr(errMsg(e, 'Setup failed')) } }}>Set up authenticator app</button>
          {err && <Msg kind="err">{err}</Msg>}
        </div>
      ) : (
        <form className="stack" onSubmit={async (e) => {
          e.preventDefault(); setErr('')
          try { const { data } = await api.post('/auth/mfa/enable', { code }); setCodes(data.recoveryCodes); setMfaEnabled() } catch (e2) { setErr(errMsg(e2, 'Invalid code')) }
        }}>
          <p>Scan with Google Authenticator, Microsoft Authenticator or Authy, then enter the 6-digit code.</p>
          <img src={setup.qr} alt="TOTP QR code" width="180" height="180" style={{ borderRadius: 8, background: '#fff', padding: 6, border: '1px solid var(--border)' }} />
          <p className="small muted">Manual key: <code>{setup.secret}</code></p>
          <input className="input" style={{ maxWidth: 200 }} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="123456" required />
          {err && <Msg kind="err">{err}</Msg>}
          <div><button className="btn btn-primary">Enable MFA</button></div>
        </form>
      )}
    </Card>
  )
}

export function PasswordSection() {
  const { changePassword } = useAuth()
  const nav = useNavigate()
  const [pw, setPw] = useState(''); const [code, setCode] = useState('')
  const [np, setNp] = useState(''); const [np2, setNp2] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const score = np ? zxcvbn(np).score : 0

  async function submit(e) {
    e.preventDefault(); setErr('')
    if (zxcvbn(np).score < 3) return setErr('New master password is too weak.')
    if (np !== np2) return setErr('New passwords do not match.')
    setBusy(true)
    try { await changePassword(pw, code, np); nav('/login') }
    catch (e2) { setErr(errMsg(e2, 'Could not change password')); setBusy(false) }
  }
  return (
    <Card title="Change master password" subtitle="Requires re-verification. All sessions are signed out afterwards.">
      <form className="stack" style={{ maxWidth: 420 }} onSubmit={submit}>
        <ReauthFields pw={pw} setPw={setPw} code={code} setCode={setCode} />
        <Field label="New master password"><PasswordInput value={np} onChange={(e) => setNp(e.target.value)} required autoComplete="new-password" /></Field>
        {np && <Strength score={score} />}
        <Field label="Confirm new password"><PasswordInput value={np2} onChange={(e) => setNp2(e.target.value)} required autoComplete="new-password" /></Field>
        {err && <Msg kind="err">{err}</Msg>}
        <div><button className="btn btn-primary" disabled={busy}>{busy ? 'Re-encrypting key...' : 'Change password'}</button></div>
      </form>
    </Card>
  )
}

// Primary device: approve / deny / revoke / transfer. Other devices: read-only.
export function DevicesSection() {
  const { reauth, setPrimary } = useAuth()
  const { data, reload } = useDevices(8000)
  const [target, setTarget] = useState(null)
  const [pw, setPw] = useState(''); const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  if (!data) return <Card title="Devices"><p className="muted">Loading…</p></Card>
  const { me, devices } = data
  const act = async (fn) => { setErr(''); try { await fn() } catch (e) { setErr(errMsg(e, 'Action failed')) } finally { reload() } }

  return (
    <Card title="Devices"
      subtitle={me.isPrimary
        ? 'This is your primary device. Only it can approve new devices, revoke others, terminate sessions and hand over the primary role.'
        : 'Only the primary device can approve, revoke or manage devices.'}>
      <div>
        {devices.map((d) => (
          <div key={d.id} data-device-status={d.status}>
            <div className="device">
              <div className="device-info">
                <Icon name="devices" size={17} />
                <div style={{ minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <b style={{ fontWeight: 500 }}>{d.label}</b>
                    {d.current && <span className="badge ok">this device</span>}
                    <span className={`badge ${d.status === 'primary' ? 'accent' : d.status === 'pending' ? 'warn' : ''}`}>{d.status}</span>
                  </div>
                  <div className="small muted">{d.ip} · last seen {fmt(d.lastSeenAt)}</div>
                </div>
              </div>
              {me.isPrimary && !d.current && (
                <div className="row wrap">
                  {d.status === 'pending' && <>
                    <button className="btn btn-primary btn-sm" onClick={() => act(() => api.post(`/devices/${d.id}/approve`))}>Approve</button>
                    <button className="btn btn-danger-ghost btn-sm" onClick={() => act(() => api.post(`/devices/${d.id}/deny`))}>Deny</button>
                  </>}
                  {d.status === 'trusted' && <>
                    <button className="btn btn-outline btn-sm" onClick={() => { setTarget(d.id); setErr('') }}>Make primary</button>
                    <button className="btn btn-danger-ghost btn-sm" onClick={() => act(() => api.delete(`/devices/${d.id}`))}>Revoke</button>
                  </>}
                </div>
              )}
            </div>
            {target === d.id && (
              <form className="stack" style={{ padding: '4px 0 16px', maxWidth: 420 }} onSubmit={(e) => {
                e.preventDefault()
                act(async () => {
                  const { elevatedToken } = await reauth(pw, code)
                  await api.post(`/devices/${d.id}/transfer`, null, bearer(elevatedToken))
                  setPrimary(false); setTarget(null); setPw(''); setCode('')
                })
              }}>
                <Msg kind="warn">Transfer the primary role to <b>{d.label}</b>? This device will lose its privileges. Re-verify to confirm.</Msg>
                <ReauthFields pw={pw} setPw={setPw} code={code} setCode={setCode} label="Master password" />
                <div className="row"><button className="btn btn-primary">Transfer primary</button><button type="button" className="btn btn-ghost" onClick={() => setTarget(null)}>Cancel</button></div>
              </form>
            )}
          </div>
        ))}
      </div>
      {err && <div style={{ marginTop: 12 }}><Msg kind="err">{err}</Msg></div>}
    </Card>
  )
}

export function SessionsSection() {
  const { endSession } = useAuth()
  const nav = useNavigate()
  const [data, setData] = useState({ isPrimary: false, sessions: [] })
  const load = useCallback(() => api.get('/sessions').then((r) => setData(r.data)).catch(() => {}), [])
  useEffect(() => { load() }, [load])
  return (
    <Card title="Active sessions"
      subtitle={data.isPrimary ? 'Terminate any session, or sign out everywhere.' : 'Only the primary device can terminate other sessions.'}
      action={data.isPrimary && <button className="btn btn-danger-ghost btn-sm" onClick={async () => { await api.delete('/sessions'); endSession('revoked'); nav('/login') }}>Log out everywhere</button>}>
      <div>
        {data.sessions.map((s) => (
          <div className="device" key={s.id}>
            <div className="device-info">
              <Icon name="globe" size={17} />
              <div>
                <div><b style={{ fontWeight: 500 }}>{s.deviceLabel}</b> {s.current && <span className="badge ok">(this session)</span>}</div>
                <div className="small muted">{s.ip} · {fmt(s.lastActive)}</div>
              </div>
            </div>
            {data.isPrimary && !s.current && <button className="btn btn-danger-ghost btn-sm" onClick={async () => { await api.delete(`/sessions/${s.id}`); load() }}>Terminate</button>}
          </div>
        ))}
      </div>
    </Card>
  )
}

export function BackupSection() {
  const { user, vaultKey, reauth } = useAuth()
  const { reload } = useVault()
  const [pw, setPw] = useState(''); const [code, setCode] = useState('')
  const [bp, setBp] = useState(''); const [bp2, setBp2] = useState('')
  const [exportMsg, setExportMsg] = useState(''); const [exportErr, setExportErr] = useState('')
  const [file, setFile] = useState(null); const [rp, setRp] = useState('')
  const [fileKey, setFileKey] = useState(0) // remounts the file input so it never shows a stale file
  const [restoreMsg, setRestoreMsg] = useState(''); const [restoreErr, setRestoreErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function doExport(e) {
    e.preventDefault(); setExportErr(''); setExportMsg('')
    if (zxcvbn(bp).score < 3) return setExportErr('Backup passphrase is too weak.')
    if (bp !== bp2) return setExportErr('Backup passphrases do not match.')
    setBusy(true)
    try {
      const { elevatedToken } = await reauth(pw, code) // fresh proof required (server enforces it)
      const { data } = await api.get('/vault/export', bearer(elevatedToken))
      const items = []
      let skipped = 0
      for (const row of data) { try { items.push(await decryptItem(vaultKey, row, user.id)) } catch { skipped += 1 } }
      download(JSON.stringify(await createBackup(bp, items), null, 2), `zt-vault-backup-${new Date().toISOString().slice(0, 10)}.json`)
      setExportMsg(`Exported ${items.length} item(s)${skipped ? `, skipped ${skipped} damaged` : ''}. Keep the file and passphrase safe: it can restore your vault.`)
      setPw(''); setCode(''); setBp(''); setBp2('')
    } catch (e2) { setExportErr(errMsg(e2, 'Export failed')) } finally { setBusy(false) }
  }

  async function doRestore(e) {
    e.preventDefault(); setRestoreErr(''); setRestoreMsg('')
    if (!file) return setRestoreErr('Choose a backup file first.')
    setBusy(true)
    try {
      let json
      try { json = JSON.parse(await file.text()) } catch { throw new Error('This is not a vault backup file') }
      const incoming = await openBackup(rp, json)
      const { data: rows } = await api.get('/vault')
      const key = (d) => [d.name, d.url, d.username, d.password].join('\u0000')
      const have = new Set()
      for (const row of rows) { try { have.add(key(await decryptItem(vaultKey, row, user.id))) } catch { /* ignore damaged */ } }
      const fresh = incoming.filter((it) => !have.has(key(it)))
      const blobs = []
      for (const it of fresh) blobs.push(await encryptItem(vaultKey, it, user.id))
      for (let i = 0; i < blobs.length; i += 25) await api.post('/vault/bulk', { items: blobs.slice(i, i + 25) })
      await reload() // show the restored items everywhere in the app
      setRestoreMsg(`Restored ${fresh.length} item(s)${incoming.length - fresh.length ? `, skipped ${incoming.length - fresh.length} already in your vault` : ''}.`)
      setRp(''); setFile(null); setFileKey((k) => k + 1)
    } catch (e2) { setRestoreErr(errMsg(e2, 'Restore failed')) } finally { setBusy(false) }
  }

  return (
    <Card title="Encrypted backup" subtitle="Encrypted in your browser with a separate passphrase (Argon2id + AES-256-GCM). The server never sees the contents.">
      <div className="two-col">
        <form className="stack" onSubmit={doExport} aria-label="export backup">
          <h4>Export</h4>
          <ReauthFields pw={pw} setPw={setPw} code={code} setCode={setCode} label="Master password (re-verify)" />
          <Field label="Backup passphrase"><PasswordInput value={bp} onChange={(e) => setBp(e.target.value)} required autoComplete="new-password" /></Field>
          <Field label="Confirm backup passphrase"><PasswordInput value={bp2} onChange={(e) => setBp2(e.target.value)} required autoComplete="new-password" /></Field>
          {exportErr && <Msg kind="err">{exportErr}</Msg>}
          {exportMsg && <Msg kind="ok">{exportMsg}</Msg>}
          <div><button className="btn btn-primary" disabled={busy}><Icon name="download" size={16} />{busy ? 'Working…' : 'Export encrypted backup'}</button></div>
        </form>
        <form className="stack" onSubmit={doRestore} aria-label="restore backup">
          <h4>Restore</h4>
          <Field label="Backup file"><input className="input" style={{ height: 'auto', padding: 7 }} key={fileKey} type="file" accept=".json,application/json" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
          <Field label="Backup passphrase"><PasswordInput value={rp} onChange={(e) => setRp(e.target.value)} required autoComplete="off" /></Field>
          {restoreErr && <Msg kind="err">{restoreErr}</Msg>}
          {restoreMsg && <Msg kind="ok">{restoreMsg}</Msg>}
          <div><button className="btn btn-outline" disabled={busy}><Icon name="upload" size={16} />{busy ? 'Working…' : 'Restore from backup'}</button></div>
        </form>
      </div>
    </Card>
  )
}

export function ActivitySection() {
  const [items, setItems] = useState(null)
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  useEffect(() => {
    api.get('/audit', { params: { page } }).then((r) => { setItems((p) => (page === 1 ? r.data.items : [...(p || []), ...r.data.items])); setMore(r.data.hasMore) }).catch(() => setItems((p) => p || []))
  }, [page])
  return (
    <Card title="Recent activity" subtitle="Every security-relevant event on your account, newest first.">
      {items === null ? <p className="muted">Loading…</p> : items.length === 0 ? <p className="muted">No activity yet.</p> : (
        <div className="scroll-x">
          <table className="log">
            <thead><tr><th /><th>Event</th><th>IP address</th><th>Time</th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className={i.success ? '' : 'fail'} title={i.action}>
                  <td><span className={i.success ? 'ok-dot' : 'fail-dot'} aria-label={i.success ? 'success' : 'failure'} /></td>
                  <td>{ACTION_LABELS[i.action] || i.action}<span className="sr-only"> {i.action}</span></td>
                  <td>{i.ip}</td><td>{fmt(i.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && <div style={{ marginTop: 12 }}><button className="btn btn-outline btn-sm" onClick={() => setPage((p) => p + 1)}>Load more</button></div>}
    </Card>
  )
}

export function AppearanceSection() {
  const { mode, setMode } = useTheme()
  return (
    <Card title="Appearance" subtitle="Choose how the app looks.">
      <div className="tabs" role="radiogroup" aria-label="Theme">
        {[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']].map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={mode === v} className={mode === v ? 'tab on' : 'tab'} onClick={() => setMode(v)}>{label}</button>
        ))}
      </div>
    </Card>
  )
}

const IDLE_OPTIONS = [['30000', '30 seconds (demo)'], ['60000', '1 minute'], ['300000', '5 minutes (default)'], ['900000', '15 minutes'], ['1800000', '30 minutes']]
const readIdle = () => { try { const v = localStorage.getItem('ztIdleMs'); return IDLE_OPTIONS.some(([o]) => o === v) ? v : '300000' } catch { return '300000' } }

export function AutoLogoutSection() {
  const [v, setV] = useState(readIdle)
  const change = (e) => {
    setV(e.target.value)
    try {
      if (e.target.value === '300000') localStorage.removeItem('ztIdleMs')
      else localStorage.setItem('ztIdleMs', e.target.value)
    } catch { /* ignore */ }
  }
  return (
    <Card title="Auto logout" subtitle="After inactivity you are logged out and your keys are wiped from memory.">
      <div className="setting-row">
        <span>Log out after</span>
        <select className="select" aria-label="Auto logout timeout" value={v} onChange={change}>
          {IDLE_OPTIONS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
        </select>
      </div>
    </Card>
  )
}

export function DeleteSection() {
  const { deleteAccount } = useAuth() // on success the app logs out and shows the login page with "Account deleted."
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState(''); const [code, setCode] = useState(''); const [typed, setTyped] = useState('')
  const [err, setErr] = useState('')
  return (
    <Card title="Danger zone" subtitle="Permanently delete your account and every vault item. This cannot be undone.">
      {!open ? <button className="btn btn-danger-outline" onClick={() => setOpen(true)}>Delete account…</button> : (
        <form className="stack" style={{ maxWidth: 420 }} onSubmit={async (e) => {
          e.preventDefault(); setErr('')
          try { await deleteAccount(pw, code) } catch (e2) { setErr(errMsg(e2, 'Could not delete account')) }
        }}>
          <Msg kind="warn">This permanently deletes your account and every vault item. It cannot be undone.</Msg>
          <ReauthFields pw={pw} setPw={setPw} code={code} setCode={setCode} label="Master password" />
          <Field label="Type DELETE to confirm"><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
          {err && <Msg kind="err">{err}</Msg>}
          <div className="row"><button className="btn btn-danger" disabled={typed !== 'DELETE'}>Permanently delete</button><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      )}
    </Card>
  )
}
