import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import api from '../api/axios'
import { useAuth } from './AuthContext'
import { decryptItem, encryptItem } from '../crypto/vaultCrypto'

const CLIPBOARD_CLEAR_MS = 30_000
const VaultContext = createContext(null)
export const useVault = () => useContext(VaultContext)

// Loads and decrypts the vault once and shares it with every page. All encryption and decryption
// still happens here in the browser using the in-memory vault key; the server only sees ciphertext.
export function VaultProvider({ children }) {
  const { user, vaultKey } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const clipTimer = useRef(null)
  const toastTimer = useRef(null)

  const decryptRow = useCallback(async (row) => {
    try { return { id: row._id, createdAt: row.createdAt, updatedAt: row.updatedAt, data: await decryptItem(vaultKey, row, user.id) } }
    catch { return { id: row._id, corrupted: true } } // tampered or wrong key: don't crash the page
  }, [vaultKey, user.id])

  const reload = useCallback(async () => {
    try {
      const { data } = await api.get('/vault')
      setItems(await Promise.all(data.map(decryptRow)))
      setError('')
    } catch { setError('Could not load your vault.') }
    finally { setLoading(false) }
  }, [decryptRow])

  // Initial load. (reload is also called after a backup restore so new items appear without logging in again.)
  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const { data } = await api.get('/vault')
        const dec = await Promise.all(data.map(decryptRow))
        if (live) setItems(dec)
      } catch { if (live) setError('Could not load your vault.') }
      finally { if (live) setLoading(false) }
    })()
    return () => { live = false }
  }, [decryptRow])

  const flash = useCallback((msg) => {
    setToast(msg)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 2500)
  }, [])

  // The encrypted payload also records when the password last changed (used by the health dashboard).
  const save = useCallback(async (form, editing) => {
    const prev = editing?.data
    const pwChangedAt = !prev || prev.password !== form.password ? Date.now() : (prev.pwChangedAt ?? Date.parse(editing.createdAt))
    const payload = { ...form, pwChangedAt }
    const blob = await encryptItem(vaultKey, payload, user.id) // encrypted in the browser
    const { data } = editing ? await api.put(`/vault/${editing.id}`, blob) : await api.post('/vault', blob)
    const next = { id: data._id, createdAt: data.createdAt, updatedAt: data.updatedAt, data: payload }
    setItems((list) => (editing ? list.map((i) => (i.id === next.id ? next : i)) : [next, ...list]))
  }, [vaultKey, user.id])

  const toggleFavorite = useCallback(async (item) => {
    const payload = { ...item.data, favorite: !item.data.favorite }
    const { data } = await api.put(`/vault/${item.id}`, await encryptItem(vaultKey, payload, user.id))
    setItems((list) => list.map((i) => (i.id === item.id ? { ...i, updatedAt: data.updatedAt, data: payload } : i)))
  }, [vaultKey, user.id])

  const remove = useCallback(async (id) => {
    await api.delete(`/vault/${id}`)
    setItems((list) => list.filter((i) => i.id !== id))
  }, [])

  const copy = useCallback(async (text, label) => {
    try {
      await navigator.clipboard.writeText(text)
      clearTimeout(clipTimer.current)
      clipTimer.current = setTimeout(() => { clipTimer.current = null; navigator.clipboard.writeText('').catch(() => {}) }, CLIPBOARD_CLEAR_MS)
      flash(`${label} copied. Clipboard clears in 30s.`)
    } catch { flash('Copy failed') }
  }, [flash])

  // Leaving the app (logout) also clears anything still on the clipboard.
  useEffect(() => () => {
    clearTimeout(toastTimer.current)
    if (clipTimer.current) { clearTimeout(clipTimer.current); navigator.clipboard.writeText('').catch(() => {}) }
  }, [])

  const value = useMemo(() => ({ items, loading, error, toast, save, toggleFavorite, remove, copy, reload }),
    [items, loading, error, toast, save, toggleFavorite, remove, copy, reload])
  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
}
