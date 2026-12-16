import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { VaultProvider, useVault } from '../context/VaultContext'
import DeviceAlerts from './DeviceAlerts'
import Icon from './Icon'
import Logo from './Logo'
import ThemeToggle from './ThemeToggle'
import { IconButton } from './ui'

export default function AppLayout() {
  return (
    <VaultProvider>
      <Shell />
    </VaultProvider>
  )
}

function Shell() {
  const { user, logout } = useAuth()
  const { items, toast } = useVault()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])

  const live = items.filter((i) => !i.corrupted)
  const favCount = live.filter((i) => i.data.favorite).length

  // Log out: revoke the session on the server, wipe keys + decrypted data from memory.
  const signOut = async () => { await logout().catch(() => {}); nav('/login') }

  const link = (to, icon, label, count) => (
    <NavLink to={to} end>
      <Icon name={icon} size={16} /><span>{label}</span>
      {count !== undefined && <span className="count">{count}</span>}
    </NavLink>
  )

  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Sidebar">
        <Logo to="/dashboard" />
        <nav className="nav" aria-label="Main navigation">
          <div className="label nav-label">Vault</div>
          {link('/dashboard', 'grid', 'Dashboard')}
          {link('/vault', 'vault', 'Vault', live.length)}
          {link('/favourites', 'star', 'Favourites', favCount)}
          <div className="label nav-label">Account</div>
          {link('/security', 'shieldCheck', 'Security')}
          {link('/devices', 'devices', 'Devices & Sessions')}
          {link('/activity', 'activity', 'Activity Logs')}
          {link('/settings', 'sliders', 'Settings')}
        </nav>
        <div className="side-foot">
          <div className="who">
            <div>
              <b title={user.email}>{user.email}</b>
              <span>{user.isPrimary ? 'primary device' : 'secondary device'}</span>
            </div>
            <ThemeToggle />
          </div>
          <div className="foot-actions">
            <button className="btn btn-outline btn-sm" onClick={signOut} title="End the session and clear keys and decrypted data from memory"><Icon name="logout" size={14} />Log out</button>
          </div>
        </div>
      </aside>

      <div className="main">
        <div className="mobile-bar">
          <IconButton icon="menu" label="Open menu" onClick={() => setOpen(true)} />
          <Logo to="/dashboard" />
        </div>
        <DeviceAlerts />
        <div className="main-inner"><Outlet /></div>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  )
}
