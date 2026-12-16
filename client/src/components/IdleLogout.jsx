import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

// Default 5 minutes. For demos, run localStorage.ztIdleMs = 30000 in the console (30 s).
function idleMs() {
  try { const v = Number(localStorage.getItem('ztIdleMs')); if (v >= 5000) return v } catch { /* ignore */ }
  return 5 * 60 * 1000
}

// Continuous verification: after inactivity the user is logged out. The session is revoked on the
// server and the keys are wiped from memory; the master password is needed again.
export default function IdleLogout() {
  const { loggedIn, logout } = useAuth()
  const nav = useNavigate()

  useEffect(() => {
    if (!loggedIn) return undefined
    let last = Date.now()
    const bump = () => { last = Date.now() }
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart']
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const timer = setInterval(async () => {
      if (Date.now() - last > idleMs()) {
        clearInterval(timer)
        await logout('idle').catch(() => {})
        nav('/login')
      }
    }, 2000)
    return () => { clearInterval(timer); events.forEach((e) => window.removeEventListener(e, bump)) }
  }, [loggedIn, logout, nav])

  return null
}
