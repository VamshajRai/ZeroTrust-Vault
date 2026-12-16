import { useCallback, useEffect, useState } from 'react'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'

// Loads this account's devices and keeps them fresh; also keeps the primary flag in sync.
export default function useDevices(intervalMs = 8000) {
  const { setPrimary } = useAuth()
  const [data, setData] = useState(null)
  const reload = useCallback(async () => {
    try {
      const { data: d } = await api.get('/devices')
      setData(d)
      setPrimary(!!d.me.isPrimary)
    } catch { /* ignore: the interceptor handles revoked sessions */ }
  }, [setPrimary])
  useEffect(() => {
    reload()
    const t = setInterval(reload, intervalMs)
    return () => clearInterval(t)
  }, [reload, intervalMs])
  return { data, reload }
}
