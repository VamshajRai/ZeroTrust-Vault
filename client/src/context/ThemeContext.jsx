import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const KEY = 'ztTheme' // 'light' | 'dark' | 'system'. A display preference only, never a secret.
const ThemeContext = createContext(null)
export const useTheme = () => useContext(ThemeContext)

const readMode = () => { try { return localStorage.getItem(KEY) || 'system' } catch { return 'system' } }
const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
const resolve = (mode) => (mode === 'system' ? (systemDark() ? 'dark' : 'light') : mode)

export const applyTheme = (mode) => { document.documentElement.dataset.theme = resolve(mode) }
// Called once before first render so the correct theme paints immediately.
export const initTheme = () => applyTheme(readMode())

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(readMode)
  const [resolved, setResolved] = useState(() => resolve(readMode()))

  useEffect(() => {
    applyTheme(mode)
    setResolved(resolve(mode))
    if (mode !== 'system' || typeof matchMedia !== 'function') return undefined
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => { applyTheme('system'); setResolved(resolve('system')) }
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [mode])

  const setMode = useCallback((m) => { try { localStorage.setItem(KEY, m) } catch { /* ignore */ } setModeState(m) }, [])
  const toggle = useCallback(() => setMode(resolved === 'dark' ? 'light' : 'dark'), [resolved, setMode])

  const value = useMemo(() => ({ mode, resolved, setMode, toggle }), [mode, resolved, setMode, toggle])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
