import axios from 'axios'

// The access token lives in memory only (never localStorage).
let accessToken = null
let onAuthFail = () => {}
export const setAccessToken = (t) => { accessToken = t }
export const setAuthFailHandler = (fn) => { onAuthFail = fn }

const api = axios.create({ baseURL: '/api', withCredentials: true })

api.interceptors.request.use((config) => {
  if (accessToken && !config.headers.Authorization) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

// On 401: rotate the refresh cookie once, then retry the original request.
let refreshing = null
api.interceptors.response.use(
  (r) => r,
  async (err) => {
    const { config, response } = err
    if (response?.status !== 401 || !config || config._retried || config.url.startsWith('/auth/')) throw err
    config._retried = true
    try {
      refreshing ||= api.post('/auth/refresh').finally(() => { refreshing = null })
      const { data } = await refreshing
      setAccessToken(data.accessToken)
      return api(config)
    } catch (e) {
      onAuthFail()
      throw e
    }
  },
)

export default api
