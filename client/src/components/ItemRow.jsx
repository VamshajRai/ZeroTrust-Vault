import { useState } from 'react'
import { IconButton } from './ui'

// One credential in the list. Click the row to expand its details.
export default function ItemRow({ item, onEdit, onDelete, onCopy, onFavorite }) {
  const [open, setOpen] = useState(false)
  const [reveal, setReveal] = useState(false)
  const [confirming, setConfirming] = useState(false)

  if (item.corrupted) {
    return (
      <li className="item-row bad">
        <div className="item-head">
          <div className="grow">Item corrupted or tampered with (decryption failed).</div>
          <button className="btn btn-danger-ghost btn-sm" onClick={() => onDelete(item.id)}>Delete</button>
        </div>
      </li>
    )
  }

  const d = item.data
  const safeUrl = /^https?:\/\//i.test(d.url || '') ? d.url : null // never render javascript: links

  return (
    <li className="item-row" data-item-name={d.name}>
      <div className="item-head">
        <button type="button" className="item-main" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <b>{d.name}</b>
          <span className="sub">{d.username || d.url || 'no username'}</span>
        </button>
        {confirming ? (
          <div className="row">
            <span className="small text-2">Delete this item?</span>
            <button className="btn btn-danger btn-sm" onClick={() => onDelete(item.id)}>Confirm delete</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        ) : (
          <div className="item-actions">
            <IconButton icon="star" className={d.favorite ? 'on' : ''} pressed={!!d.favorite}
              label={d.favorite ? 'Unpin favourite' : 'Pin as favourite'} onClick={() => onFavorite(item)} />
            <IconButton icon="copy" label="Copy password" onClick={() => onCopy(d.password, 'Password')} />
            <IconButton icon="pencil" label="Edit" onClick={() => onEdit(item)} />
            <IconButton icon="trash" label="Delete" className="danger" onClick={() => setConfirming(true)} />
          </div>
        )}
      </div>

      {open && (
        <div className="item-detail">
          {d.username && (
            <div className="kv"><span className="k">Username</span><span className="v mono">{d.username}</span>
              <IconButton icon="copy" label="Copy username" onClick={() => onCopy(d.username, 'Username')} /></div>
          )}
          <div className="kv"><span className="k">Password</span>
            <span className="v"><code>{reveal ? d.password : '••••••••••••'}</code></span>
            <span className="row" style={{ gap: 0 }}>
              <IconButton icon={reveal ? 'eyeOff' : 'eye'} label={reveal ? 'Hide password' : 'Reveal password'} onClick={() => setReveal((r) => !r)} />
              <IconButton icon="copy" label="Copy password" onClick={() => onCopy(d.password, 'Password')} />
            </span>
          </div>
          {d.url && <div className="kv"><span className="k">Website</span><span className="v">{safeUrl
            ? <a href={safeUrl} target="_blank" rel="noopener noreferrer">{d.url}</a> : d.url}</span><span /></div>}
          {d.notes && <div className="kv"><span className="k">Notes</span><span className="v text-2">{d.notes}</span><span /></div>}
        </div>
      )}
    </li>
  )
}
