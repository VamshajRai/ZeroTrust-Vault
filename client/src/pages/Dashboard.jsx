import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useVault } from '../context/VaultContext'
import useHealth, { AGES } from '../hooks/useHealth'
import Icon from '../components/Icon'
import { Card, IconButton, PageHead } from '../components/ui'

const OLD_MS = AGES[2].ms // 180 days

export default function Dashboard() {
  const { user } = useAuth()
  const { items, loading, copy } = useVault()
  const nav = useNavigate()
  const { live, weak, reused, old } = useHealth(items, OLD_MS)
  const favs = live.filter((i) => i.data.favorite).length
  const recent = [...live].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 5)

  const attention = []
  if (weak.length) attention.push(`${weak.length} weak password${weak.length === 1 ? '' : 's'}`)
  if (reused.length) attention.push(`${reused.length} reused`)
  if (old.length) attention.push(`${old.length} not changed in 180 days`)

  return (
    <>
      <PageHead title="Dashboard" subtitle={loading ? 'Decrypting…' : `${live.length} item${live.length === 1 ? '' : 's'}, ${favs} pinned`}>
        <button className="btn btn-primary" onClick={() => nav('/vault?new=1')}><Icon name="plus" size={15} />Add item</button>
      </PageHead>

      <div className="sections">
        <Card title="Needs attention" subtitle="What to fix first.">
          <ul className="lines">
            {!user.mfaEnabled && (
              <li><span className="grow">Two-factor authentication is off.</span><Link to="/security">Set it up</Link></li>
            )}
            {attention.length > 0 && (
              <li><span className="grow">{attention.join(', ')}.</span><Link to="/security">Review</Link></li>
            )}
            {user.mfaEnabled && attention.length === 0 && <li className="muted">Nothing to review.</li>}
          </ul>
        </Card>

        <Card title="Recently updated" subtitle="Your latest items."
          action={<Link to="/vault">All items</Link>}>
          {loading ? <p className="muted">Decrypting…</p> : recent.length === 0 ? (
            <p className="text-2">No items yet. <Link to="/vault?new=1">Add the first one.</Link></p>
          ) : (
            <ul className="lines">
              {recent.map((i) => (
                <li key={i.id}>
                  <div className="grow"><div className="name">{i.data.name}</div><div className="sub">{i.data.username || i.data.url || 'no username'}</div></div>
                  <IconButton icon="copy" label={`Copy password for ${i.data.name}`} onClick={() => copy(i.data.password, 'Password')} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  )
}
